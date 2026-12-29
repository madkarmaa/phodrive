import { Busboy, type BusboyFileStream } from '@fastify/busboy';
import { Readable } from 'node:stream';
import { Err, Ok, type Result } from 'results-ts';
import { SERVER_ERRORS, type ServerError } from '../errors';

const MAX_UPLOAD_FIELD_BYTES = 64 * 1024;
const MAX_UPLOAD_HEADER_BYTES = 16 * 1024;

export type Parser = InstanceType<typeof Busboy>;

/** Bridge a Busboy Node Readable to a demand-driven Web ReadableStream without async-iterator overhead. */
export function payloadStream(stream: BusboyFileStream): ReadableStream<Uint8Array> {
    let closed = false;
    stream.pause();

    return new ReadableStream<Uint8Array>(
        {
            start(controller) {
                stream.on('data', (chunk: unknown) => {
                    if (closed) return;
                    if (!(chunk instanceof Uint8Array)) {
                        closed = true;
                        stream.destroy();
                        controller.error(SERVER_ERRORS.FILE_RECEIVE_FAILED);
                        return;
                    }
                    controller.enqueue(chunk);
                    if ((controller.desiredSize ?? 0) <= 0) stream.pause();
                });
                stream.once('end', () => {
                    if (closed) return;
                    closed = true;
                    controller.close();
                });
                stream.once('error', () => {
                    if (closed) return;
                    closed = true;
                    controller.error(SERVER_ERRORS.FILE_RECEIVE_FAILED);
                });
                stream.once('close', () => {
                    if (closed) return;
                    closed = true;
                    controller.error(SERVER_ERRORS.FILE_RECEIVE_FAILED);
                });
            },
            pull() {
                if (!closed) stream.resume();
            },
            cancel() {
                closed = true;
                stream.destroy();
            }
        },
        { highWaterMark: 0 }
    );
}

/** Feed a Web ReadableStream into a Node Readable with demand-driven pulls (faster than Readable.fromWeb). */
function requestReadable(body: ReadableStream<Uint8Array>): Readable {
    const reader = body.getReader();

    return new Readable({
        highWaterMark: 64 * 1024,
        read() {
            reader.read().then(
                (next) => {
                    this.push(next.done ? null : next.value);
                },
                (err) => {
                    this.destroy(err instanceof Error ? err : new Error(String(err)));
                }
            );
        },
        destroy(err, cb) {
            reader
                .cancel()
                .catch(() => {})
                .finally(() => {
                    reader.releaseLock();
                    cb(err);
                });
        }
    });
}

/** A parser that accepts one metadata field and one file part, fed from the request body. */
export function openParser(
    body: ReadableStream<Uint8Array>,
    contentType: string,
    maxFileBytes: number
): Result<{ parser: Parser; source: Readable }, ServerError> {
    try {
        const parser = new Busboy({
            headers: { 'content-type': contentType },
            preservePath: true,
            limits: {
                fields: 1,
                files: 1,
                parts: 2,
                fieldSize: MAX_UPLOAD_FIELD_BYTES,
                headerSize: MAX_UPLOAD_HEADER_BYTES,
                fileSize: maxFileBytes
            }
        });
        const source = requestReadable(body);

        return Ok({ parser, source });
    } catch {
        return Err(SERVER_ERRORS.INVALID_UPLOAD_REQUEST);
    }
}
