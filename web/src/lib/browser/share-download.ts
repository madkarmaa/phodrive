import type { ApplicationError } from '@madkarmaa/phodrive-core/errors';
import type { ShareFile } from '@madkarmaa/phodrive-core/models';
import { Err, Ok, type AsyncResult } from 'results-ts';
import type {
    ShareDownloadContent,
    ShareDownloadOutcome,
    ShareDownloadTarget
} from '#browser/share-download-protocol';
import { CANCELLED, readShareFile, type AppendBytes } from '#browser/share-download-reader';
import { createShareDownloadWorker } from '#browser/share-download-worker-client';

export type ShareDownloadOptions = {
    readonly onProgress?: (completed: number, total: number) => void;
    readonly signal?: AbortSignal;
    readonly target?: ShareDownloadTarget;
};

// The browser requires the save picker during the click's user activation.
export function pickShareDownloadTarget(
    name: string
): AsyncResult<ShareDownloadTarget, ApplicationError> {
    return Ok(undefined).andThenAsync<ShareDownloadTarget, ApplicationError>(async () => {
        const picker = window.showSaveFilePicker;
        if (!picker) return Ok({ kind: 'automatic' } as const);

        try {
            const handle = await picker.call(window, { suggestedName: name });

            return Ok({ kind: 'picker', handle } as const);
        } catch (error) {
            if (error instanceof DOMException && error.name === 'AbortError')
                return Ok({ kind: 'cancelled' } as const);

            return Ok({ kind: 'automatic' } as const);
        }
    });
}

/** Save what `read` appends through the worker, or leave nothing behind when it fails. */
export function saveShareDownload(
    content: ShareDownloadContent,
    read: (append: AppendBytes) => AsyncResult<void, ApplicationError>,
    { signal, target = { kind: 'automatic' } }: ShareDownloadOptions
): AsyncResult<ShareDownloadOutcome, ApplicationError> {
    return createShareDownloadWorker().andThenAsync((worker) =>
        (signal?.aborted
            ? Ok(undefined).andThenAsync<void, ApplicationError>(async () => Err(CANCELLED))
            : worker.open(content, target)
        )
            .andThenAsync(() => read((bytes) => worker.append(bytes)))
            .andThenAsync(() => worker.finish())
            .orElseAsync(async (failure) => {
                await worker.abort();

                return Err(failure);
            })
    );
}

let offeredUrl: string | null = null;

// The browser reads this File from OPFS for an unknown time after the click, so its entry stays
// until removeStaleShareDownloads reclaims it.
export function offerShareDownload(outcome: ShareDownloadOutcome, name: string): void {
    if (outcome.kind !== 'file') return;

    if (offeredUrl) URL.revokeObjectURL(offeredUrl);
    offeredUrl = URL.createObjectURL(outcome.file);

    const anchor = document.createElement('a');
    anchor.href = offeredUrl;
    anchor.download = name;
    anchor.click();
}

export function downloadShareFile(
    token: string,
    file: ShareFile,
    options: ShareDownloadOptions = {}
): AsyncResult<ShareDownloadOutcome, ApplicationError> {
    return saveShareDownload(
        file,
        (append) =>
            readShareFile(
                append,
                token,
                file,
                (done) => options.onProgress?.(done, file.chunkCount),
                options.signal
            ),
        options
    );
}
