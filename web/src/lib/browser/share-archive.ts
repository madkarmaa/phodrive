import { makeZip, predictLength } from 'client-zip';
import { INTEGRITY_FAILED } from '@madkarmaa/phodrive-core/browser/chunk-verifier';
import {
    acquireHasher,
    createSHA256,
    digestHasher,
    updateHasher
} from '@madkarmaa/phodrive-core/browser/hashers';
import type { ApplicationError } from '@madkarmaa/phodrive-core/errors';
import type { PublicShare, ShareFile } from '@madkarmaa/phodrive-core/models';
import { Err, Ok, type AsyncResult } from 'results-ts';
import { saveShareDownload, type ShareDownloadOptions } from '#browser/share-download';
import type { ShareDownloadOutcome } from '#browser/share-download-protocol';
import { readShareFile, type AppendBytes } from '#browser/share-download-reader';

const ARCHIVE_FAILED = {
    code: 'DOWNLOAD_SAVE_FAILED',
    message: 'Could not create the zip file.'
} as const satisfies ApplicationError;

type ReportFailure = (error: ApplicationError) => void;

/** Windows refuses these characters, and its Explorer silently leaves out files that have them. */
function safeName(name: string): string {
    return name.replace(/[\\/:*?"<>|\p{Cc}]/gu, '_');
}

export function archiveName(share: PublicShare): string {
    return `${safeName(share.name)}.zip`;
}

/** Each file's path in the archive. Repeated paths get a number, or extracting would lose a file. */
export function archivePaths(files: readonly ShareFile[]): string[] {
    const folders = files.map((file) => file.relativeFolder.split('/').map(safeName));
    // A file cannot have the path of a folder either.
    const used = new Set(
        folders.flatMap((parts) =>
            parts.map((_, index) =>
                parts
                    .slice(0, index + 1)
                    .join('/')
                    .toLowerCase()
            )
        )
    );

    return files.map((file, index) => {
        const name = safeName(file.name);
        const dot = name.lastIndexOf('.');
        const stem = dot > 0 ? name.slice(0, dot) : name;
        const extension = name.slice(stem.length);
        const folder = file.relativeFolder ? `${folders[index].join('/')}/` : '';

        let path = folder + name;
        for (let copy = 1; used.has(path.toLowerCase()); copy++)
            path = `${folder}${stem} (${copy})${extension}`;
        used.add(path.toLowerCase());

        return path;
    });
}

/** One shared file as a stream that breaks, and so breaks the archive, when the file is not intact. */
function verifiedStream(
    token: string,
    file: ShareFile,
    onChunk: () => void,
    fail: ReportFailure,
    signal: AbortSignal
): ReadableStream<Uint8Array> {
    const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
    const writer = writable.getWriter();
    // A write waits for the archive to read it, which never happens once the archive has stopped.
    let giveUp = () => {};
    signal.addEventListener('abort', () => giveUp(), { once: true });
    const write = (bytes: Uint8Array) =>
        new Promise<void>((resolve, reject) => {
            giveUp = reject;
            if (signal.aborted) reject();
            else writer.write(bytes).then(resolve, reject);
        });

    void acquireHasher(createSHA256)
        .andThenAsync((hasher) => {
            const append: AppendBytes = (bytes) =>
                updateHasher(hasher, bytes).andThenAsync(async () => {
                    try {
                        await write(bytes);

                        return Ok(undefined);
                    } catch {
                        return Err(ARCHIVE_FAILED);
                    }
                });

            // Losing a long archive to a busy share is worse than waiting for its turn.
            return readShareFile(append, token, file, onChunk, signal, Infinity).andThen(() =>
                digestHasher(hasher)
            );
        })
        .andThen((digest) => (digest === file.fileHash ? Ok(undefined) : Err(INTEGRITY_FAILED)))
        .match({
            Ok: () => writer.close(),
            Err: (error) => {
                fail(error);

                return writer.abort(error);
            }
        })
        // The reader is gone, so whatever stopped it has been reported already.
        .catch(() => {});

    return readable;
}

/** Copy the archive to the worker as fast as it can save it. */
function copyArchive(
    archive: ReadableStream<Uint8Array>,
    append: AppendBytes,
    failure: () => ApplicationError | null
): AsyncResult<void, ApplicationError> {
    return Ok(undefined).andThenAsync<void, ApplicationError>(async () => {
        const reader = archive.getReader();

        try {
            while (true) {
                const next = await reader.read();
                if (next.done) return Ok(undefined);

                // Sending a view to the worker copies its whole buffer, so send only these bytes.
                const appended = await append(next.value.slice());
                if (appended.isErr()) return appended;
            }
        } catch {
            return Err(failure() ?? ARCHIVE_FAILED);
        } finally {
            await reader.cancel().catch(() => {});
        }
    });
}

/** Download every file of a share as one zip, streamed so that memory use stays flat. */
export function downloadShareArchive(
    token: string,
    share: PublicShare,
    options: ShareDownloadOptions = {}
): AsyncResult<ShareDownloadOutcome, ApplicationError> {
    const paths = archivePaths(share.files);
    const lastModified = new Date(share.createdAt);
    const entries = share.files.map((file, index) => ({
        file,
        name: paths[index],
        size: file.size
    }));
    const total = share.files.reduce((sum, file) => sum + file.chunkCount, 0);
    let done = 0;
    let failure: ApplicationError | null = null;
    // The zip library does not close the file it was reading when the archive stops early.
    const stop = new AbortController();
    options.signal?.addEventListener('abort', () => stop.abort(), { once: true });

    // A generator, so that each file is requested only when the archive reaches it.
    function* inputs() {
        for (const { file, name, size } of entries)
            yield {
                name,
                size,
                lastModified,
                input: verifiedStream(
                    token,
                    file,
                    () => options.onProgress?.(++done, total),
                    (error) => (failure ??= error),
                    stop.signal
                )
            };
    }

    // The exact size lets the worker refuse an archive that was cut short.
    return saveShareDownload(
        { size: Number(predictLength(entries)), fileHash: null },
        (append) => copyArchive(makeZip(inputs()), append, () => failure),
        options
    ).inspectErr(() => stop.abort());
}
