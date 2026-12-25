import { createSHA1, createSHA256 } from 'hash-wasm';
import { Err, Ok, type AsyncResult, type Result } from 'results-ts';
import type { ApplicationError } from '../errors';
import type { FileGroup } from '../files';
import type { RemoteBmp, SplitHeader } from '../models';
import { GOOGLE_ACCOUNT_HEADER } from '../models';
import { encodeSplitPrefix } from '../bmp/format';
import { request } from './api';
import { ChunkVerifier, INTEGRITY_FAILED } from './chunk-verifier';
import { acquireHasher, digestHasher, type StreamingHasher } from './hashers';

const CHUNK_URL = '/api/chunk';

export interface DownloadControls {
    signal?: AbortSignal;
    /** Reports the original file bytes received so far. */
    onProgress?: (loaded: number) => void;
}

const INCOMPLETE_CHUNKS = {
    code: 'INCOMPLETE_DOWNLOAD_CHUNKS',
    message: 'Load the remaining chunks before downloading.'
} as const satisfies ApplicationError;
const RECEIVE_FAILED = {
    code: 'DOWNLOAD_RECEIVE_FAILED',
    message: 'Could not receive the downloaded file.'
} as const satisfies ApplicationError;
/** Every chunk must be present, in order, and belong to this file before anything is fetched. */
function orderedChunks(item: FileGroup): Result<RemoteBmp[], ApplicationError> {
    const chunks = item.chunks.toSorted((a, b) => a.chunkIndex - b.chunkIndex);
    const complete =
        item.complete &&
        chunks.length > 0 &&
        chunks.length === item.chunkCount &&
        chunks.every(
            (chunk, index) =>
                chunk.chunkIndex === index &&
                chunk.isLast === (index === chunks.length - 1) &&
                chunk.fileHash === item.fileHash &&
                chunk.fileId === item.fileId &&
                (index !== 0 || (chunk.displayName ?? chunk.originalName) === item.name) &&
                (index !== 0 || (chunk.displayFolder ?? chunk.folder ?? '') === item.folder)
        );

    return complete ? Ok(chunks) : Err(INCOMPLETE_CHUNKS);
}

function expectedHeader(item: FileGroup, chunk: RemoteBmp): SplitHeader {
    return {
        fileHash: item.fileHash,
        fileId: item.fileId,
        chunkIndex: chunk.chunkIndex,
        flags: chunk.isLast ? 1 : 0,
        payloadSize: chunk.size,
        fileName: chunk.chunkIndex === 0 ? chunk.originalName : undefined,
        folder: chunk.chunkIndex === 0 ? chunk.folder : undefined
    };
}

function readBody(
    response: Response,
    verifier: ChunkVerifier,
    onPayload: (loaded: number) => void
): AsyncResult<void, ApplicationError> {
    return Ok(undefined).andThenAsync(async (): Promise<Result<void, ApplicationError>> => {
        if (!response.body) return Err(RECEIVE_FAILED);

        const reader = response.body.getReader();

        try {
            while (true) {
                let next: ReadableStreamReadResult<Uint8Array>;

                try {
                    next = await reader.read();
                } catch {
                    return Err(RECEIVE_FAILED);
                }
                if (next.done) return Ok(undefined);

                const accepted = verifier.accept(next.value);
                if (accepted.isErr()) return accepted;

                onPayload(verifier.payloadReceived);
            }
        } finally {
            await reader.cancel().catch(() => {});
            reader.releaseLock();
        }
    });
}

/** Fetch one stored BMP through the server relay and keep only its verified payload. */
function readChunk(
    item: FileGroup,
    chunk: RemoteBmp,
    fileHasher: StreamingHasher,
    parts: Uint8Array<ArrayBuffer>[],
    onPayload: (loaded: number) => void,
    signal?: AbortSignal
): AsyncResult<void, ApplicationError> {
    const header = expectedHeader(item, chunk);

    return encodeSplitPrefix(header).andThenAsync(({ prefix, totalSize }) =>
        acquireHasher(createSHA1, [], 'sha1').andThenAsync((bmpHasher) => {
            const verifier = new ChunkVerifier(
                prefix,
                header.payloadSize,
                totalSize,
                bmpHasher,
                fileHasher,
                parts
            );

            return request(
                CHUNK_URL,
                {
                    method: 'POST',
                    headers: {
                        'content-type': 'application/json',
                        ...(item.accountId ? { [GOOGLE_ACCOUNT_HEADER]: item.accountId } : {})
                    },
                    body: JSON.stringify({ mediaKey: chunk.mediaKey, sha1: chunk.sha1 }),
                    signal
                },
                'Download failed'
            )
                .andThenAsync((response) => readBody(response, verifier, onPayload))
                .andThen(() => verifier.finish(chunk.sha1));
        })
    );
}

/** Decode and verify every chunk in the browser; the server only relays the stored bytes. */
export function downloadChunks(
    item: FileGroup,
    { signal, onProgress }: DownloadControls = {}
): AsyncResult<Blob, ApplicationError> {
    return orderedChunks(item).andThenAsync((chunks) =>
        acquireHasher(createSHA256, [], 'sha256').andThenAsync(async (fileHasher) => {
            const parts: Uint8Array<ArrayBuffer>[] = [];

            let finished = 0;

            for (const chunk of chunks) {
                const onPayload = (loaded: number) => onProgress?.(finished + loaded);
                const read = await readChunk(item, chunk, fileHasher, parts, onPayload, signal);
                if (read.isErr()) return read;

                finished += chunk.size;
            }

            return digestHasher(fileHasher).andThen((actual) =>
                actual === item.fileHash ? Ok(new Blob(parts)) : Err(INTEGRITY_FAILED)
            );
        })
    );
}
