import { createHash } from 'node:crypto';
import { Err, Ok, type AsyncResult, type Result } from 'results-ts';
import { SERVER_ERRORS, type ServerError } from '../errors';
import type { ReceivedUpload } from './input';

const TRANSFER_BLOCK_BYTES = 64 * 1024;
const ZERO_BLOCK = new Uint8Array(TRANSFER_BLOCK_BYTES);

export interface UploadBmpSource {
    body: ReadableStream<Uint8Array>;
    length: number;
    sha1: string;
    verified: AsyncResult<void, ServerError>;
    drain: () => AsyncResult<void, ServerError>;
}

/** Shared stream lifecycle for verified BMP emission and relay without per-block Result wrappers. */
function createBmpStream(
    input: ReceivedUpload,
    expectedLength: number,
    onPull: (
        readPayload: () => Promise<Uint8Array | null | ServerError>
    ) => Promise<Uint8Array | null | ServerError>
): { body: ReadableStream<Uint8Array>; verified: AsyncResult<void, ServerError> } {
    const reader = input.payload.getReader();
    let received = 0;
    let closed = false;
    let settle: (result: Result<void, ServerError>) => void = () => {};
    const verification = new Promise<Result<void, ServerError>>((resolve) => {
        settle = resolve;
    });

    const stop = async (error: ServerError, controller?: ReadableStreamDefaultController) => {
        closed = true;
        settle(Err(error));
        controller?.error(error);
        try {
            await reader.cancel();
        } catch {
            // Preserve the verification or transport error if cancellation fails.
        } finally {
            reader.releaseLock();
        }
    };

    const readPayload = async (): Promise<Uint8Array | null | ServerError> => {
        let next: ReadableStreamReadResult<Uint8Array>;
        try {
            next = await reader.read();
        } catch {
            return SERVER_ERRORS.FILE_RECEIVE_FAILED;
        }
        if (closed) return SERVER_ERRORS.FILE_RECEIVE_FAILED;

        if (!next.done) {
            received += next.value.length;
            return received > expectedLength ? SERVER_ERRORS.INVALID_CHUNK_SIZE : next.value;
        }
        if (received !== expectedLength) return SERVER_ERRORS.INCOMPLETE_FILE;

        const finished = await input.finished();
        return finished.match<null | ServerError>({ Ok: () => null, Err: (err) => err });
    };

    const body = new ReadableStream<Uint8Array>(
        {
            async pull(controller) {
                if (closed) return;

                const block = await onPull(readPayload);
                if (closed) return;

                if (block === null) {
                    closed = true;
                    reader.releaseLock();
                    settle(Ok(undefined));
                    controller.close();
                    return;
                }
                if ('code' in block) {
                    await stop(block, controller);
                    return;
                }
                controller.enqueue(block);
            },
            cancel: () => stop(SERVER_ERRORS.FILE_RECEIVE_FAILED)
        },
        { highWaterMark: 0 }
    );

    return { body, verified: Ok(undefined).and(verification) };
}

/** Encode and verify a BMP in fixed-sized pieces before permitting the Google commit. */
export function encodeUploadBmp(input: ReceivedUpload): UploadBmpSource {
    const hash = createHash('sha1');
    let prefixSent = false;
    let payloadDone = false;
    let pending: Uint8Array = new Uint8Array();
    let padding = input.bmp.paddingSize;

    const { body, verified } = createBmpStream(
        input,
        input.header.payloadSize,
        async (readPayload) => {
            if (!prefixSent) {
                prefixSent = true;
                hash.update(input.bmp.prefix);
                return input.bmp.prefix;
            }

            while (!pending.length && !payloadDone) {
                const part = await readPayload();
                if (part === null) {
                    payloadDone = true;
                } else if ('code' in part) {
                    return part;
                } else {
                    pending = part;
                }
            }

            if (pending.length) {
                const block = pending.subarray(0, TRANSFER_BLOCK_BYTES);
                pending = pending.subarray(block.length);
                hash.update(block);
                return block;
            }

            if (padding > 0) {
                const block = ZERO_BLOCK.subarray(0, padding);
                padding -= block.length;
                hash.update(block);
                return block;
            }

            return hash.digest('hex') === input.sha1 ? null : SERVER_ERRORS.UPLOAD_INTEGRITY_FAILED;
        }
    );

    return bmpSource(body, verified, input.bmp.totalSize, input.sha1);
}

/**
 * Relay a browser-encoded BMP, verifying that its prefix matches the request metadata and its
 * SHA-1 matches the claimed checksum before Google can commit it. Both checks stay streaming.
 */
export function relayUploadBmp(input: ReceivedUpload): UploadBmpSource {
    const length = input.bmp.totalSize;
    const hash = createHash('sha1');
    const prefix = input.bmp.prefix;
    let prefixOffset = 0;

    const { body, verified } = createBmpStream(input, length, async (readPayload) => {
        const block = await readPayload();
        if (block === null)
            return hash.digest('hex') === input.sha1 ? null : SERVER_ERRORS.UPLOAD_INTEGRITY_FAILED;
        if ('code' in block) return block;

        if (prefixOffset < prefix.length) {
            if (!prefixMatches(block, prefix, prefixOffset))
                return SERVER_ERRORS.UPLOAD_INTEGRITY_FAILED;

            prefixOffset += Math.min(block.length, prefix.length - prefixOffset);
        }
        hash.update(block);
        return block;
    });

    return bmpSource(body, verified, length, input.sha1);
}

function prefixMatches(received: Uint8Array, expected: Uint8Array, offset: number): boolean {
    const count = Math.min(received.length, expected.length - offset);
    for (let index = 0; index < count; index++)
        if (received[index] !== expected[offset + index]) return false;

    return true;
}

/** Drain lets an already-stored chunk finish reading its request before reporting the result. */
function bmpSource(
    body: ReadableStream<Uint8Array>,
    verified: AsyncResult<void, ServerError>,
    length: number,
    sha1: string
): UploadBmpSource {
    return {
        body,
        verified,
        length,
        sha1,
        drain: () =>
            Ok(undefined).andThenAsync(async () => {
                const bmpReader = body.getReader();

                try {
                    while (true) {
                        const next = await bmpReader.read();
                        if (next.done) break;
                    }
                } catch {
                    return await verified;
                } finally {
                    bmpReader.releaseLock();
                }

                return await verified;
            })
    };
}
