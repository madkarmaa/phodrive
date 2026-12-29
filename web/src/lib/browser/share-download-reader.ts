import { INTEGRITY_FAILED } from '@madkarmaa/phodrive-core/browser/chunk-verifier';
import type { ApplicationError } from '@madkarmaa/phodrive-core/errors';
import type { ShareChunkSession, ShareFile } from '@madkarmaa/phodrive-core/models';
import { Err, Ok, type AsyncResult } from 'results-ts';
import { getShareChunk } from '#browser/shares';
import type { ShareDownloadWorker } from '#browser/share-download-protocol';

const RECEIVE_FAILED = {
    code: 'DOWNLOAD_RECEIVE_FAILED',
    message: 'Could not receive the downloaded file.'
} as const satisfies ApplicationError;
const CAPABILITY_EXPIRED = {
    code: 'REQUEST_FAILED',
    message: 'The download link expired. Try again.'
} as const satisfies ApplicationError;
export const CANCELLED = {
    code: 'DOWNLOAD_RECEIVE_FAILED',
    message: 'The download was cancelled.'
} as const satisfies ApplicationError;

const RATE_LIMIT_STATUS = 429;
const DEFAULT_RATE_LIMIT_WAIT_SECONDS = 1;
const MAX_RATE_LIMIT_ATTEMPTS = 5;
const MAX_RATE_LIMIT_WAIT_MS = 60_000;

function fetchPayload(
    url: string,
    capability: string,
    size: number,
    signal?: AbortSignal
): AsyncResult<Response | null, ApplicationError> {
    return Ok(undefined).andThenAsync<Response | null, ApplicationError>(async () => {
        if (size === 0) return Ok(null);
        if (signal?.aborted) return Err(CANCELLED);

        let response: Response;

        try {
            response = await fetch(url, {
                method: 'GET',
                headers: { authorization: `Bearer ${capability}`, range: `bytes=0-${size - 1}` },
                ...(signal ? { signal } : {})
            });
        } catch {
            return Err(signal?.aborted ? CANCELLED : RECEIVE_FAILED);
        }

        if (
            response.status === 206 &&
            response.headers.get('content-range') === `bytes 0-${size - 1}/${size}`
        )
            return Ok(response);

        await response.body?.cancel().catch(() => {});

        return Err(response.status === 401 ? CAPABILITY_EXPIRED : RECEIVE_FAILED);
    });
}

function readPayload(
    append: AppendBytes,
    response: Response,
    size: number,
    signal?: AbortSignal
): AsyncResult<void, ApplicationError> {
    return Ok(undefined).andThenAsync<void, ApplicationError>(async () => {
        const body = response.body;
        if (!body) return Err(RECEIVE_FAILED);

        const reader = body.getReader();
        let received = 0;

        try {
            while (true) {
                const next = await reader.read();
                if (next.done) return received === size ? Ok(undefined) : Err(INTEGRITY_FAILED);

                received += next.value.byteLength;
                if (received > size) return Err(INTEGRITY_FAILED);

                const appended = await append(next.value);
                if (appended.isErr()) return appended;
            }
        } catch {
            return Err(signal?.aborted ? CANCELLED : RECEIVE_FAILED);
        } finally {
            await reader.cancel().catch(() => {});
            reader.releaseLock();
        }
    });
}

function rateLimitDelay(
    error: ApplicationError,
    attempts: number,
    waitedMs: number,
    maxWaitMs: number
): number | null {
    const rateLimited =
        error.code === 'THROTTLED' || ('status' in error && error.status === RATE_LIMIT_STATUS);
    if (!rateLimited) return null;
    if (attempts >= MAX_RATE_LIMIT_ATTEMPTS && Number.isFinite(maxWaitMs)) return null;

    const advertised =
        'retryAfterSeconds' in error && typeof error.retryAfterSeconds === 'number'
            ? error.retryAfterSeconds
            : DEFAULT_RATE_LIMIT_WAIT_SECONDS;
    const delay = Math.max(0, advertised) * 1000;

    return waitedMs + delay <= maxWaitMs ? delay : null;
}

function waitForRetry(delayMs: number, signal?: AbortSignal): AsyncResult<void, ApplicationError> {
    return Ok(undefined).andThenAsync(
        () =>
            new Promise((resolve) => {
                if (signal?.aborted) {
                    resolve(Err(CANCELLED));

                    return;
                }

                const onAbort = () => {
                    clearTimeout(timer);
                    resolve(Err(CANCELLED));
                };

                const timer = setTimeout(() => {
                    signal?.removeEventListener('abort', onAbort);
                    resolve(Ok(undefined));
                }, delayMs);

                signal?.addEventListener('abort', onAbort, { once: true });
            })
    );
}

function requestChunkSession(
    token: string,
    fileId: string,
    index: number,
    signal?: AbortSignal,
    maxWaitMs = MAX_RATE_LIMIT_WAIT_MS,
    attempt = 0,
    waitedMs = 0
): AsyncResult<ShareChunkSession, ApplicationError> {
    return getShareChunk(token, fileId, index, signal).orElseAsync(async (failure) => {
        const delay = rateLimitDelay(failure, attempt, waitedMs, maxWaitMs);
        if (delay === null) return Err(failure);

        const waited = await waitForRetry(delay, signal);
        if (waited.isErr()) return Err(CANCELLED);

        return requestChunkSession(
            token,
            fileId,
            index,
            signal,
            maxWaitMs,
            attempt + 1,
            waitedMs + delay
        );
    });
}

export type AppendBytes = ShareDownloadWorker['append'];

function readChunk(
    append: AppendBytes,
    token: string,
    file: ShareFile,
    index: number,
    signal?: AbortSignal,
    maxWaitMs?: number
): AsyncResult<void, ApplicationError> {
    return requestChunkSession(token, file.id, index, signal, maxWaitMs).andThenAsync(
        async (session) => {
            if (
                session.chunk.index !== index ||
                session.chunk.isLast !== (index === file.chunkCount - 1)
            )
                return Err(INTEGRITY_FAILED);

            return fetchPayload(
                session.url,
                session.capability,
                session.chunk.size,
                signal
            ).andThenAsync(async (body) => {
                if (!body) return Ok(undefined);

                return readPayload(append, body, session.chunk.size, signal);
            });
        }
    );
}

/** Read every chunk of a shared file in order. The caller still has to check the file's hash. */
export function readShareFile(
    append: AppendBytes,
    token: string,
    file: ShareFile,
    onChunk: (done: number) => void,
    signal?: AbortSignal,
    /** How long one chunk may wait while the share is limited. */
    maxWaitMs?: number
): AsyncResult<void, ApplicationError> {
    return Ok(undefined).andThenAsync<void, ApplicationError>(async () => {
        for (let index = 0; index < file.chunkCount; index++) {
            if (signal?.aborted) return Err(CANCELLED);

            const read = await readChunk(append, token, file, index, signal, maxWaitMs);
            if (read.isErr()) return read;

            onChunk(index + 1);
        }

        return signal?.aborted ? Err(CANCELLED) : Ok(undefined);
    });
}
