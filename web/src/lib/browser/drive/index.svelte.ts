import {
    FileActionKind,
    DEFAULT_PREFERENCES_DEFAULTS,
    ProcessingMode,
    ThemeSchema,
    type PreferencesDefaults
} from '@madkarmaa/phodrive-core/models';
import { fileKey, type FileAction, type FileGroup } from '@madkarmaa/phodrive-core/files';
import { useAutomaticRefresh } from '#browser/drive/refresh.svelte';
import { DriveAccount } from '#browser/drive/account.svelte';
import { DriveContextState } from '#browser/drive/context.svelte';
import {
    createBrowserPreferences,
    type BrowserPreferences,
    type DriveContextSelection
} from '#browser/storage';
import type { UploadJob } from '#browser/files';
import { runFileAction } from '#browser/drive/file-actions';
import { DriveDeletion } from '#browser/drive/deletion.svelte';
import { DriveFileLocations } from '#browser/drive/file-locations.svelte';
import { DriveFolderLocations } from '#browser/drive/folder-locations.svelte';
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

    readonly context: DriveContextState;
    readonly library: DriveLibrary;
    readonly locations: DriveFileLocations;
    readonly folders: DriveFolderLocations;
    readonly trashSelection: DriveFileLocations;
    readonly transfers: DriveTransfers;
    readonly deletion: DriveDeletion;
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
            () => this.working || this.context.loading || this.folders.moving,
            () => this.context.current,
            feedback
        );
        this.folders = new DriveFolderLocations(
            this.library,
            () => this.working || this.context.loading || this.locations.moving,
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
        this.deletion = new DriveDeletion(
            this.library,
            () => this.working || this.library.loading,
            (files, action) => {
                if (files.length === 1) void this.actOnFile(files[0], action);
                else this.actOnFiles(files, action);
            },
            feedback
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
            this.locations.saving ||
            this.folders.saving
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

        await this.reloadLibrary();
    }

    /** Reload accounts, groups, and the library after Settings changes; skipped during file work. */
    async reloadContext() {
        if (this.working) return;

        await this.context.load();
        await this.reloadLibrary();
    }

    private async reloadLibrary() {
        this.locations.reset();
        this.folders.close();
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

    async actOnFile(item: FileGroup, action: FileActionKind) {
        if (this.working || this.library.loading) return;

        if (action !== FileActionKind.Download) {
            this.locations.select(item, false);
            this.trashSelection.select(item, false);
        }
        this.fileAction = { fileKey: fileKey(item), kind: action };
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
