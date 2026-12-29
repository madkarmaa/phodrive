import type { IHasher } from 'hash-wasm';
export { createSHA256 } from 'hash-wasm';
import { Err, Ok, type AsyncResult, type Result } from 'results-ts';
import type { ApplicationError } from '../errors';
import { MAX_CONCURRENT_WORKERS } from '../models';

// Result-returning wrappers around hash-wasm and runtime-detected Node/Bun native crypto.

export interface StreamingHasher {
    update(bytes: Uint8Array): unknown;
    digest(encoding: 'hex'): string;
    init?: () => StreamingHasher;
}

interface NativeHash {
    update(data: Uint8Array | string): NativeHash;
    digest(encoding: 'hex'): string;
}

interface NativeCrypto {
    createHash(algorithm: 'sha1' | 'sha256'): NativeHash;
}

type BuiltinLoader = { getBuiltinModule?: (id: string) => unknown };

/** Resolve native `node:crypto` on Node/Bun without pulling a Node import into browser bundles. */
export function nativeCrypto(): NativeCrypto | null {
    const proc = (globalThis as { process?: BuiltinLoader }).process;
    const mod = proc?.getBuiltinModule?.('node:crypto') as Partial<NativeCrypto> | undefined;

    return typeof mod?.createHash === 'function' ? (mod as NativeCrypto) : null;
}

export const HASH_ERROR = {
    code: 'HASH_INITIALIZATION_FAILED',
    message: 'Could not prepare file hashing.'
} as const satisfies ApplicationError;

export const FILE_READ_ERROR = {
    code: 'FILE_READ_FAILED',
    message: 'Could not read the selected file.'
} as const satisfies ApplicationError;

/** Acquire a native Node/Bun hasher when available, else reuse or create a pooled WASM hasher. */
export function acquireHasher(
    factory: () => Promise<IHasher>,
    available: IHasher[] = [],
    algorithm?: 'sha1' | 'sha256'
): AsyncResult<StreamingHasher, ApplicationError> {
    return Ok(undefined).andThenAsync(async () => {
        try {
            if (algorithm) {
                const native = nativeCrypto();
                if (native) return Ok(native.createHash(algorithm));
            }

            const reusable = available.pop();
            if (reusable) return Ok(reusable.init());

            const hasher = await factory();

            return Ok(hasher);
        } catch {
            return Err(HASH_ERROR);
        }
    });
}

/** A failed WASM operation may leave its state unusable; a failed file read does not. */
export function releaseHasher(
    hasher: StreamingHasher,
    available: IHasher[],
    result: Result<unknown, ApplicationError>
): void {
    if (typeof hasher.init !== 'function') return;

    const reusable = result.match({
        Ok: () => true,
        Err: (error) => error.code === FILE_READ_ERROR.code
    });

    if (reusable && available.length < MAX_CONCURRENT_WORKERS) available.push(hasher as IHasher);
}

export function updateHasher(
    hasher: StreamingHasher,
    bytes: Uint8Array
): Result<void, ApplicationError> {
    try {
        hasher.update(bytes);

        return Ok(undefined);
    } catch {
        return Err(HASH_ERROR);
    }
}

export function digestHasher(hasher: StreamingHasher): Result<string, ApplicationError> {
    try {
        return Ok(hasher.digest('hex'));
    } catch {
        return Err(HASH_ERROR);
    }
}
