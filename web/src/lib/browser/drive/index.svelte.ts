import {
    FileActionKind,
    DEFAULT_PREFERENCES_DEFAULTS,
    ProcessingMode,
    ThemeSchema,
    type PreferencesDefaults
} from '@madkarmaa/phodrive-core/models';
import { type FileAction, type FileGroup } from '@madkarmaa/phodrive-core/files';
import { useAutomaticRefresh } from '#browser/drive/refresh.svelte';
import { DriveAccount } from '#browser/drive/account.svelte';
import { DriveContextState } from '#browser/drive/context.svelte';
import {
    createBrowserPreferences,
    type BrowserPreferences,
    type DriveContextSelection
} from '#browser/storage';
import type { UploadJob } from '#browser/files';
import { confirmedFile, runFileAction } from '#browser/drive/file-actions';
import { DriveFileLocations } from '#browser/drive/file-locations.svelte';
import { DriveLibrary } from '#browser/drive/library.svelte';
import { DrivePreview } from '#browser/drive/preview.svelte';
import { DriveSettings } from '#browser/drive/settings.svelte';
import { DriveTransfers } from '#browser/drive/transfers.svelte';
import { DriveUploads } from '#browser/drive/uploads.svelte';

/** The signed-in user's drive; their Google account and token stay on the server. */
export class DriveController {
    private preferences = $state.raw<BrowserPreferences | null>(null);

    ready = $state(false);

    feedbackMessage = $state('');
    fileAction = $state<FileAction | null>(null);
    accountMenuOpen = $state(false);
    confirmOpen = $state(false);
    confirmTargets = $state<readonly FileGroup[]>([]);
    confirmPermanent = $state(false);

    readonly context: DriveContextState;
    readonly library: DriveLibrary;
    readonly locations: DriveFileLocations;
    readonly trashSelection: DriveFileLocations;
    readonly transfers: DriveTransfers;
    readonly preview: DrivePreview;
    readonly settings: DriveSettings;
    readonly account: DriveAccount;
    private readonly uploads: DriveUploads;

    constructor(
        readonly email: string,
        private readonly defaults: PreferencesDefaults = DEFAULT_PREFERENCES_DEFAULTS,
        readonly processing: ProcessingMode = ProcessingMode.Browser
    ) {
        const feedback = (message: string) => {
            this.feedbackMessage = message;
        };

        this.settings = new DriveSettings(() => this.preferences, defaults, feedback);
        this.context = new DriveContextState(() => this.preferences, feedback);
        this.library = new DriveLibrary(
            () => this.context.current,
            () => this.working,
            () => this.settings.fileSort,
            feedback
        );

        this.locations = new DriveFileLocations(
            this.library,
            () => this.working || this.context.loading,
            () => this.context.current,
            feedback
        );
        this.trashSelection = new DriveFileLocations(
            this.library,
            () => this.working || this.context.loading,
            () => this.context.current,
            feedback,
            () => this.library.trashVisible
        );
        this.preview = new DrivePreview(() => this.library.visibleFiles, processing);
        this.transfers = new DriveTransfers(
            { library: this.library, processing },
            () => this.working || this.library.loading || this.context.loading
        );
        this.account = new DriveAccount(this.library, () => !this.working, feedback);
        this.uploads = new DriveUploads(
            () => this.context,
            this.library,
            this.settings,
            this.processing,
            () => this.working,
            feedback
        );

        useAutomaticRefresh(
            () => this.settings.refreshIntervalSeconds,
            () => this.ready && !this.working && !this.library.loading && !this.context.loading,
            () => this.library.refresh()
        );
    }

    /** An upload or a file action is running. */
    get working(): boolean {
        return (
            this.uploads.running ||
            this.transfers.running ||
            this.fileAction !== null ||
            this.locations.saving
        );
    }

    get busy(): boolean {
        return this.uploads.running;
    }

    set busy(running: boolean) {
        this.uploads.running = running;
    }

    get uploadPanelOpen(): boolean {
        return this.uploads.panelOpen;
    }

    set uploadPanelOpen(open: boolean) {
        this.uploads.panelOpen = open;
    }

    get uploadJobs() {
        return this.uploads.jobs;
    }

    set uploadJobs(jobs: UploadJob[]) {
        this.uploads.jobs = jobs;
    }

    cancelUploads() {
        this.uploads.cancel();
    }

    upload(files: readonly File[]) {
        if (!this.working) this.transfers.panelOpen = false;

        return this.uploads.upload(files);
    }

    retryUpload(id: number) {
        return this.uploads.retry(id);
    }

    initialize() {
        const parsedTheme = ThemeSchema.safeParse(document.documentElement.getAttribute('theme'));
        if (parsedTheme.success) this.settings.themeMode = parsedTheme.data;

        createBrowserPreferences(this.defaults).match({
            Ok: (preferences) => {
                this.preferences = preferences;
            },
            Err: (error) => {
                this.feedbackMessage = error.message;
            }
        });

        this.ready = true;
    }

    /** Resolve the saved account or group, then load its library. */
    async loadDrive() {
        await this.context.load();
        await this.library.load();
    }

    async selectContext(selection: DriveContextSelection) {
        if (this.working) return;

        if (!this.context.select(selection)) {
            this.feedbackMessage = 'The selected library is no longer available.';

            return;
        }

        this.locations.reset();
        this.trashSelection.reset();
        this.library.reset();
        await this.library.load();
    }

    /** Reload accounts, groups, and the library after Settings changes; skipped during file work. */
    async reloadContext() {
        if (this.working) return;

        await this.context.load();
        this.locations.reset();
        this.trashSelection.reset();
        this.library.reset();
        await this.library.load();
    }

    /** Run one action on every selected file; the transfers panel shows how each one went. */
    actOnFiles(files: readonly FileGroup[], action: FileActionKind) {
        if (this.working || this.library.loading) return;

        this.uploadPanelOpen = false;
        this.locations.clearSelection();
        this.trashSelection.clearSelection();
        void this.transfers.start(files, action);
    }

    requestDelete(...items: FileGroup[]) {
        this.confirmPermanent = false;
        this.confirmTargets = items;
        this.confirmOpen = true;
    }

    requestDeleteForever(...items: FileGroup[]) {
        this.confirmPermanent = true;
        this.confirmTargets = items;
        this.confirmOpen = true;
    }

    confirmAction() {
        const items = this.confirmTargets;
        const permanent = this.confirmPermanent;
        this.confirmOpen = false;
        this.confirmTargets = [];
        this.confirmPermanent = false;
        if (!items.length) return;
        if (this.working || this.library.loading) {
            this.feedbackMessage = 'Files are refreshing. Try again in a moment.';

            return;
        }

        const current = items.flatMap((item) => confirmedFile(this.library, item, permanent) ?? []);
        if (current.length !== items.length) {
            this.feedbackMessage = 'The file changed. Review its current chunks before continuing.';

            return;
        }

        const action = permanent ? FileActionKind.DeleteForever : FileActionKind.Delete;
        if (current.length === 1) void this.actOnFile(current[0], action);
        else this.actOnFiles(current, action);
    }

    async actOnFile(item: FileGroup, action: FileActionKind) {
        if (this.working || this.library.loading) return;

        if (action !== FileActionKind.Download) {
            this.locations.select(item, false);
            this.trashSelection.select(item, false);
        }
        this.fileAction = { fileId: item.fileId, kind: action };
        this.feedbackMessage = '';

        const result = await runFileAction(item, action, {
            library: this.library,
            processing: this.processing
        });
        result.inspectErr((error) => {
            this.feedbackMessage = error.message;
        });
        if (action === FileActionKind.Delete || action === FileActionKind.DeleteForever)
            this.uploadPanelOpen = false;

        this.fileAction = null;
    }
}
