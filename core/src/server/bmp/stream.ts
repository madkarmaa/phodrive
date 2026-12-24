import { createHash } from 'node:crypto';
import { Err, Ok, type AsyncResult, type Result } from 'results-ts';
import type { SplitHeader } from '../../models';
import { MAX_SPLIT_HEADER_BYTES, splitHeaderByteLength } from './index';
import { checkDownloadedPrefix } from './prefix';
import { SERVER_ERRORS, type ServerError } from '../errors';

const EMPTY = new Uint8Array(0);

function hasNonZeroByte(block: Uint8Array, start: number): boolean {
    for (let i = start; i < block.length; i++) if (block[i] !== 0) return true;

    return false;
}

/** Retain only the split header and the current network block, never a whole BMP. */
export class SplitBmpReader {
    private readonly hash = createHash('sha1');
    private pending: Uint8Array = EMPTY;
    private received = 0;
    private offset = 0;
    private totalSize = 0;
    private payloadEnd = 0;
    private closed = false;

    private constructor(
        private readonly reader: ReadableStreamDefaultReader<Uint8Array>,
        private readonly sha1: string
    ) {}

    static open(
        response: Response,
        expected: SplitHeader,
        sha1: string
    ): AsyncResult<SplitBmpReader, ServerError> {
        return splitHeaderByteLength(expected).andThenAsync(async (length) => {
            if (!response.body) return Err(SERVER_ERRORS.MISSING_DOWNLOAD_BODY);

            const bmp = new SplitBmpReader(response.body.getReader(), sha1);
            const initialized = await bmp.readHeader(length, expected);
            if (initialized.isErr()) {
                const closed = await bmp.close();

                closed.inspectErr((error) => console.error(error.message));

                return initialized;
            }

            return Ok(bmp);
        });
    }

    private async nextRawBlock(): Promise<Uint8Array | null | ServerError> {
        try {
            const next = await this.reader.read();
            if (next.done) return null;

            this.received += next.value.byteLength;
            this.hash.update(next.value);

            return next.value;
        } catch {
            return SERVER_ERRORS.COULD_NOT_READ_THE_DOWNLOADED_FILE;
        }
    }

    private readHeader(length: number, expected: SplitHeader): AsyncResult<void, ServerError> {
        return Ok(undefined).andThenAsync(async () => {
            if (length > MAX_SPLIT_HEADER_BYTES) return Err(SERVER_ERRORS.INVALID_CHUNK_METADATA);

            const prefix = new Uint8Array(length);
            while (this.offset < length) {
                const block = await this.nextRawBlock();
                if (block === null) return Err(SERVER_ERRORS.INVALID_DOWNLOADED_BMP);
                if ('code' in block) return Err(block);

                const part = block.subarray(0, prefix.length - this.offset);
                prefix.set(part, this.offset);
                this.offset += part.length;
                this.pending = block.subarray(part.length);
            }

            return checkDownloadedPrefix(prefix, expected, this.received).map((layout) => {
                this.totalSize = layout.totalSize;
                this.payloadEnd = layout.payloadEnd;
            });
        });
    }

    /** Null means the complete BMP, including padding and SHA-1, has been verified. */
    readPayload(): AsyncResult<Uint8Array | null, ServerError> {
        return Ok(undefined).andThenAsync(async () => {
            while (!this.closed) {
                let block: Uint8Array | null | ServerError;
                if (this.pending.length) {
                    block = this.pending;
                    this.pending = EMPTY;
                } else {
                    block = await this.nextRawBlock();
                }
                if (this.closed) return Ok(null);
                if (block === null) return this.finish();
                if ('code' in block) return Err(block);

                if (this.received > this.totalSize)
                    return Err(SERVER_ERRORS.INVALID_DOWNLOADED_BMP);

                // Anything after the payload must be zero padding.
                const payload = block.subarray(0, Math.max(0, this.payloadEnd - this.offset));
                if (hasNonZeroByte(block, payload.length))
                    return Err(SERVER_ERRORS.INVALID_DOWNLOADED_BMP);

                this.offset += block.length;
                if (payload.length) return Ok(payload);
            }

            return Ok(null);
        });
    }

    /** At the end of the body, the BMP must be complete and match its SHA-1. */
    private finish(): Result<null, ServerError> {
        if (this.received !== this.totalSize) return Err(SERVER_ERRORS.INVALID_DOWNLOADED_BMP);
        if (this.hash.digest('hex') !== this.sha1)
            return Err(SERVER_ERRORS.DOWNLOAD_INTEGRITY_FAILED);

        this.closed = true;
        this.reader.releaseLock();

        return Ok(null);
    }

    close(): AsyncResult<void, ServerError> {
        return Ok(undefined).andThenAsync(async () => {
            if (this.closed) return Ok(undefined);

            this.closed = true;
            this.pending = EMPTY;

            try {
                await this.reader.cancel();

                return Ok(undefined);
            } catch {
                return Err(SERVER_ERRORS.COULD_NOT_CLOSE_THE_DOWNLOADED_FILE);
            } finally {
                this.reader.releaseLock();
            }
        });
    }
}
