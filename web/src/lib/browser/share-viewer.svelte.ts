import type { ApplicationError } from '@madkarmaa/phodrive-core/errors';
import type { PublicShare, ShareFile } from '@madkarmaa/phodrive-core/models';
import type { AsyncResult } from 'results-ts';
import { getPublicShare } from '#browser/shares';
import { archiveName, downloadShareArchive } from '#browser/share-archive';
import {
    downloadShareFile,
    offerShareDownload,
    pickShareDownloadTarget,
    type ShareDownloadOptions
} from '#browser/share-download';
import type { ShareDownloadOutcome } from '#browser/share-download-protocol';

/** Marks a download of every file; a single file is marked by its own id. */
export const WHOLE_SHARE = 'all';

export class PublicShareViewer {
    manifest = $state<PublicShare | null>(null);
    loading = $state(true);
    error = $state('');
    folder = $state('');
    downloading = $state('');
    downloadError = $state('');
    progress = $state({ done: 0, total: 0 });
    private token = '';
    private manifestRequest: AbortController | null = null;
    private downloadRequest: AbortController | null = null;

    async load(token: string) {
        this.dispose();
        this.token = token;
        const active = new AbortController();
        this.manifestRequest = active;
        this.manifest = null;
        this.loading = true;
        this.error = '';
        this.folder = '';
        this.downloadError = '';
        this.progress = { done: 0, total: 0 };

        const result = await getPublicShare(token, active.signal);
        if (active.signal.aborted) return;

        this.loading = false;
        result.match({
            Ok: (share) => {
                this.manifest = share;
            },
            Err: (failure) => {
                this.error = failure.message;
            }
        });
    }

    download(file: ShareFile) {
        return this.save(file.id, file.name, file.chunkCount, (options) =>
            downloadShareFile(this.token, file, options)
        );
    }

    /** Download the whole share, with its subfolders, as one zip file. */
    async downloadAll() {
        const share = this.manifest;
        if (!share) return;

        const chunks = share.files.reduce((sum, file) => sum + file.chunkCount, 0);
        await this.save(WHOLE_SHARE, archiveName(share), chunks, (options) =>
            downloadShareArchive(this.token, share, options)
        );
    }

    private async save(
        id: string,
        name: string,
        total: number,
        start: (
            options: ShareDownloadOptions
        ) => AsyncResult<ShareDownloadOutcome, ApplicationError>
    ) {
        if (this.downloading) return;

        const active = new AbortController();
        this.downloadRequest = active;
        this.downloading = id;
        this.downloadError = '';
        this.progress = { done: 0, total };

        try {
            const picked = await pickShareDownloadTarget(name);
            if (active.signal.aborted) return;

            await picked.match<void | Promise<void>>({
                Err: (failure) => {
                    this.downloadError = failure.message;
                },
                Ok: async (target) => {
                    if (target.kind === 'cancelled') return;

                    const result = await start({
                        target,
                        signal: active.signal,
                        onProgress: (done, total) => {
                            if (!active.signal.aborted) this.progress = { done, total };
                        }
                    });

                    await result.match<void | Promise<void>>({
                        Ok: async (outcome) => {
                            if (active.signal.aborted) {
                                if (outcome.kind === 'file') await outcome.release();
                                return;
                            }
                            offerShareDownload(outcome, name);
                        },
                        Err: (failure) => {
                            if (!active.signal.aborted) this.downloadError = failure.message;
                        }
                    });
                }
            });
        } finally {
            if (this.downloadRequest === active) {
                this.downloadRequest = null;
                this.downloading = '';
            }
        }
    }

    cancel() {
        this.downloadRequest?.abort();
    }

    dispose() {
        this.manifestRequest?.abort();
        this.downloadRequest?.abort();
        this.manifestRequest = null;
        this.downloadRequest = null;
        this.downloading = '';
    }
}
