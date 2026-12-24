import { createSHA1, createSHA256, sha256, type IHasher } from 'hash-wasm';
import { Err, Ok, type AsyncResult, type Result } from 'results-ts';
import type { ApplicationError } from '../../errors';
import type { SplitHeader } from '../../models';
import { encodeSplitPrefix } from '../../bmp/format';
import { identityInput } from '../../files';
import {
    acquireHasher,
    digestHasher,
    FILE_READ_ERROR,
    HASH_ERROR,
    nativeCrypto,
    releaseHasher,
    updateHasher,
    type StreamingHasher
} from '../hashers';

const HASH_BLOCK_BYTES = 1024 * 1024;
// Avoid native WebCrypto call overhead for tiny browser files; cap whole-buffer reads at 16 MiB.
const NATIVE_HASH_MIN_BYTES = 32 * 1024;
const BROWSER_NATIVE_MAX_BYTES = 16 * 1024 * 1024;
const ZERO_BLOCK = new Uint8Array(64 * 1024);
const FILE_HASHES = new WeakMap<File, string>();
// Only idle WASM states are pooled; an operation owns its hasher through reads and digesting.
const AVAILABLE_SHA256_HASHERS: IHasher[] = [];
const AVAILABLE_SHA1_HASHERS: IHasher[] = [];

/** Read small Blobs at once and stream larger ones, reporting progress as bytes arrive. */
async function hashBlob(
    blob: Blob,
    hasher: StreamingHasher,
    onProgress?: (read: number) => void
): Promise<Result<void, ApplicationError>> {
    if (blob.size > HASH_BLOCK_BYTES) {
        const reader = blob.stream().getReader();
        let read = 0;
        try {
            while (true) {
                let next: ReadableStreamReadResult<Uint8Array>;
                try {
                    next = await reader.read();
                } catch {
                    return Err(FILE_READ_ERROR);
                }
                if (next.done) return Ok(undefined);

                const updated = updateHasher(hasher, next.value);
                if (updated.isErr()) return updated;
                read += next.value.byteLength;
                onProgress?.(read);
            }
        } finally {
            await reader.cancel().catch(() => {});
            reader.releaseLock();
        }
    }

    if (!blob.size) return Ok(undefined);

    let bytes: ArrayBuffer;
    try {
        bytes = await blob.slice(0, blob.size).arrayBuffer();
    } catch {
        return Err(FILE_READ_ERROR);
    }

    const updated = updateHasher(hasher, new Uint8Array(bytes));
    if (updated.isErr()) return updated;
    onProgress?.(blob.size);

    return Ok(undefined);
}

/** In browsers, WebCrypto uses hardware SHA-NI for bounded files up to 16 MiB. */
function hashFileNatively(file: File, subtle: SubtleCrypto): AsyncResult<string, ApplicationError> {
    return Ok(undefined).andThenAsync<string, ApplicationError>(async () => {
        let bytes: ArrayBuffer;

        try {
            bytes = await file.slice(0, file.size).arrayBuffer();
        } catch {
            return Err(FILE_READ_ERROR);
        }

        try {
            const digest = await subtle.digest('SHA-256', bytes);

            return Ok(
                Array.from(new Uint8Array(digest), (byte) =>
                    byte.toString(16).padStart(2, '0')
                ).join('')
            );
        } catch {
            return Err(HASH_ERROR);
        }
    });
}

/** Read the original without buffering large files; a retry can reuse its immutable File's identity. */
export function hashFile(
    file: File,
    onProgress: (read: number) => void
): AsyncResult<string, ApplicationError> {
    const cached = FILE_HASHES.get(file);
    if (cached) {
        onProgress(file.size);

        return Ok(cached).andThenAsync(async (hash) => Ok(hash));
    }

    const subtle = !nativeCrypto() ? globalThis.crypto?.subtle : undefined;
    if (subtle && file.size >= NATIVE_HASH_MIN_BYTES && file.size <= BROWSER_NATIVE_MAX_BYTES) {
        return hashFileNatively(file, subtle)
            .map((digest) => {
                FILE_HASHES.set(file, digest);
                onProgress(file.size);

                return digest;
            })
            .orElseAsync(async (error) => {
                if (error.code !== 'HASH_INITIALIZATION_FAILED') return Err(error);

                return await hashFileIncrementally(file, onProgress);
            });
    }

    return hashFileIncrementally(file, onProgress);
}

function hashFileIncrementally(
    file: File,
    onProgress: (read: number) => void
): AsyncResult<string, ApplicationError> {
    return acquireHasher(createSHA256, AVAILABLE_SHA256_HASHERS, 'sha256').andThenAsync(
        async (hasher) => {
            const hashed = await hashBlob(file, hasher, onProgress);
            const result = hashed
                .andThen(() => digestHasher(hasher))
                .inspect((digest) => {
                    FILE_HASHES.set(file, digest);
                });
            releaseHasher(hasher, AVAILABLE_SHA256_HASHERS, result);

            return result;
        }
    );
}

export function uploadIdentity(
    name: string,
    fileHash: string,
    folder = ''
): AsyncResult<string, ApplicationError> {
    return Ok(undefined).andThenAsync(async () => {
        const input = identityInput(name, fileHash, undefined, folder);
        const nodeCrypto = nativeCrypto();
        try {
            const identity = nodeCrypto
                ? nodeCrypto.createHash('sha256').update(input).digest('hex')
                : await sha256(input);

            return Ok(identity);
        } catch {
            return Err(HASH_ERROR);
        }
    });
}

/** Google requires the full encoded BMP SHA-1 before its upload session starts. */
export function hashUploadChunk(
    payload: Blob,
    header: SplitHeader
): AsyncResult<{ sha1: string; size: number }, ApplicationError> {
    return encodeSplitPrefix(header).andThenAsync(({ prefix, totalSize, paddingSize }) =>
        acquireHasher(createSHA1, AVAILABLE_SHA1_HASHERS, 'sha1').andThenAsync(async (hasher) => {
            const prefixed = updateHasher(hasher, prefix);
            if (prefixed.isErr()) return prefixed;

            const hashed = await hashBlob(payload, hasher);
            const result = hashed.andThen(() => {
                for (let offset = 0; offset < paddingSize; offset += ZERO_BLOCK.length) {
                    const updated = updateHasher(
                        hasher,
                        ZERO_BLOCK.subarray(0, paddingSize - offset)
                    );
                    if (updated.isErr()) return updated;
                }

                return digestHasher(hasher).map((sha1) => ({ sha1, size: totalSize }));
            });
            releaseHasher(hasher, AVAILABLE_SHA1_HASHERS, result);

            return result;
        })
    );
}
