import type { ApplicationError } from '@madkarmaa/phodrive-core/errors';
import { fileKey, ownerKey, type FileGroup } from '@madkarmaa/phodrive-core/files';
import { FileActionKind, UploadJobStatus } from '@madkarmaa/phodrive-core/models';
import { runFileAction, type FileActionContext } from '#browser/drive/file-actions';
import type { DriveLibrary } from '#browser/drive/library.svelte';
import { plural } from '#lib/text';

/** Every status line is built from these, for example "Moving 2 files to Trash". */
export const TRANSFER_COPY = {
    [FileActionKind.Download]: { verb: 'Downloading', target: '', past: 'downloaded' },
    [FileActionKind.Delete]: { verb: 'Moving', target: ' to Trash', past: 'moved to Trash' },
    [FileActionKind.Restore]: { verb: 'Restoring', target: '', past: 'restored' },
    [FileActionKind.DeleteForever]: {
        verb: 'Deleting',
        target: ' forever',
        past: 'deleted forever'
    }
} as const satisfies Record<FileActionKind, { verb: string; target: string; past: string }>;

/** One file in a bulk action. */
export class TransferJob {
    status = $state(UploadJobStatus.Queued);
    message = $state('');
    /** Downloaded bytes of the original file. */
    loaded = $state(0);
    /** When Google Photos accepts requests again, while this job waits for it. */
    retryAt = $state<number | null>(null);
    retryable = $state(true);

    constructor(readonly file: FileGroup) {}

    fail(message: string, retryable = true) {
        this.status = UploadJobStatus.Error;
        this.message = message;
        this.retryAt = null;
        this.retryable = retryable;
    }
}

/** The chunks this action still has to handle, or null once the listed file is a different one. */
function remainingFile(
    library: DriveLibrary,
    file: FileGroup,
    action: FileActionKind
): FileGroup | null {
    const key = fileKey(file);
    const listed = library.files.find((item) => fileKey(item) === key);
    const trashed = library.trashFiles.find((item) => fileKey(item) === key);
    let current = listed;
    if (action === FileActionKind.DeleteForever) current = trashed;
    if (action === FileActionKind.Restore)
        current =
            trashed ??
            (listed?.trashedChunks ? { ...listed, chunks: listed.trashedChunks } : undefined);

    const known = new Set(file.chunks.map((chunk) => chunk.mediaKey));

    return current?.chunks.every((chunk) => known.has(chunk.mediaKey)) ? current : null;
}

/** Whether every chunk is already where the action puts it, whatever the last answer said. */
function isApplied(library: DriveLibrary, file: FileGroup, action: FileActionKind): boolean {
    if (action === FileActionKind.Download) return false;

    const keys = new Set(file.chunks.map((chunk) => chunk.mediaKey));
    const found = library.chunks.filter(
        (chunk) => keys.has(chunk.mediaKey) && ownerKey(chunk) === ownerKey(file)
    );
    if (action === FileActionKind.DeleteForever) return !found.length;

    const trashed = action === FileActionKind.Delete;

    return found.length === keys.size && found.every((chunk) => !!chunk.trashed === trashed);
}

function retrySeconds(error: ApplicationError): number | null {
    return 'retryAfterSeconds' in error && typeof error.retryAfterSeconds === 'number'
        ? error.retryAfterSeconds
        : null;
}

function pause(milliseconds: number, signal: AbortSignal): Promise<void> {
    return new Promise((resolve) => {
        const finish = () => {
            clearTimeout(timer);
            signal.removeEventListener('abort', finish);
            resolve();
        };
        const timer = setTimeout(finish, milliseconds);
        signal.addEventListener('abort', finish);
    });
}

/** Runs one action over many files and keeps what happened to each of them. */
export class DriveTransfers {
    panelOpen = $state(false);
    running = $state(false);
    action = $state(FileActionKind.Download);
    jobs = $state.raw<readonly TransferJob[]>([]);

    private abort: AbortController | null = null;

    constructor(
        private readonly context: FileActionContext,
        private readonly blocked: () => boolean
    ) {}

    cancel() {
        this.abort?.abort();
    }

    async start(files: readonly FileGroup[], action: FileActionKind) {
        if (!files.length || this.blocked()) return;

        this.action = action;
        this.jobs = files.map((file) => new TransferJob(file));
        await this.run(this.jobs);
    }

    async retry(jobs: readonly TransferJob[] = this.jobs) {
        if (this.blocked()) return;

        await this.run(jobs.filter((job) => job.status === UploadJobStatus.Error && job.retryable));
    }

    private async run(jobs: readonly TransferJob[]) {
        const { signal } = (this.abort = new AbortController());
        this.panelOpen = true;
        this.running = true;
        for (const job of jobs) job.status = UploadJobStatus.Queued;

        // shortcut: one file at a time, so a limited account also delays the rest of its group;
        // give each account its own queue when that matters
        for (const job of jobs) await this.runJob(job, signal);

        this.running = false;
        this.abort = null;

        // Google may have applied the cancelled request, so read back what really happened.
        if (!signal.aborted || this.action === FileActionKind.Download) return;

        const { library } = this.context;
        await library.refresh();
        // A file missing from a partly loaded library may simply not be loaded.
        if (this.action === FileActionKind.DeleteForever && library.hasMore) return;

        for (const job of jobs)
            if (isApplied(library, job.file, this.action)) job.status = UploadJobStatus.Complete;
    }

    private async runJob(job: TransferJob, signal: AbortSignal) {
        while (!signal.aborted) {
            const file = remainingFile(this.context.library, job.file, this.action);
            if (!file) {
                job.fail('The file changed. Select it again to continue.', false);

                return;
            }

            job.status = UploadJobStatus.Active;
            job.retryAt = null;
            job.loaded = 0;
            const result = await runFileAction(file, this.action, this.context, {
                signal,
                onProgress: (loaded) => {
                    job.loaded = loaded;
                }
            });
            const error = result.match<ApplicationError | null>({
                Ok: () => null,
                Err: (failure) => failure
            });
            if (!error || isApplied(this.context.library, job.file, this.action)) {
                job.status = UploadJobStatus.Complete;

                return;
            }
            if (signal.aborted) break;

            const seconds = retrySeconds(error);
            if (seconds === null) {
                job.fail(
                    this.appliedSoFar(job) + error.message,
                    error.code !== 'INCOMPLETE_DOWNLOAD_CHUNKS'
                );

                return;
            }

            job.retryAt = Date.now() + seconds * 1_000;
            await pause(seconds * 1_000, signal);
        }

        // Continuing a permanent deletion takes a new confirmation.
        job.fail(
            `${this.appliedSoFar(job)}Cancelled.`,
            this.action !== FileActionKind.DeleteForever
        );
    }

    /** A file can stop halfway, for example "5 of 8 chunks moved to Trash. ". */
    private appliedSoFar({ file }: TransferJob): string {
        if (this.action === FileActionKind.Download) return '';

        const left = remainingFile(this.context.library, file, this.action)?.chunks.length;
        const applied = left === undefined ? 0 : file.chunks.length - left;
        if (!applied) return '';

        const { past } = TRANSFER_COPY[this.action];

        return `${applied} of ${plural(file.chunks.length, 'chunk')} ${past}. `;
    }
}
