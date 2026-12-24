import { Ok, type Result } from 'results-ts';
import Varint from 'varint';
import type { SplitHeader, UploadFile } from './models';
import type { BmpError } from './bmp/errors';
import {
    bmpLayout,
    FILE_HASH_BYTES,
    MAX_CHUNK_PAYLOAD_BYTES,
    SPLIT_MAGIC,
    splitBmpByteLength
} from './bmp/format';

export type UploadPlan = { headers: SplitHeader[]; sizes: number[] };

const CONTINUATION_HEADER_FIXED_BYTES =
    SPLIT_MAGIC.length +
    FILE_HASH_BYTES * 2 +
    1 +
    Varint.encodingLength(MAX_CHUNK_PAYLOAD_BYTES) +
    MAX_CHUNK_PAYLOAD_BYTES;

export function chunkCount(size: number): number {
    return Math.max(1, Math.ceil(size / MAX_CHUNK_PAYLOAD_BYTES));
}

/** Callers validate the file and index before constructing its deterministic split metadata. */
export function chunkHeader(file: UploadFile, fileId: string, chunkIndex: number): SplitHeader {
    return {
        fileHash: file.fileHash,
        fileId,
        chunkIndex,
        flags: chunkIndex === chunkCount(file.size) - 1 ? 1 : 0,
        payloadSize: Math.min(
            MAX_CHUNK_PAYLOAD_BYTES,
            file.size - chunkIndex * MAX_CHUNK_PAYLOAD_BYTES
        ),
        fileName: chunkIndex === 0 ? file.name : undefined,
        folder: chunkIndex === 0 ? file.folder || undefined : undefined
    };
}

/** Project transfer sizes without reading or buffering the original file. */
export function planChunks(file: UploadFile, fileId: string): Result<UploadPlan, BmpError> {
    const count = chunkCount(file.size);
    const firstHeader = chunkHeader(file, fileId, 0);
    const firstSize = splitBmpByteLength(firstHeader);
    if (firstSize.isErr()) return firstSize;

    const headers = new Array<SplitHeader>(count);
    const sizes = new Array<number>(count);
    headers[0] = firstHeader;
    firstSize.inspect((size) => {
        sizes[0] = size;
    });
    if (count === 1) return Ok({ headers, sizes });

    // Every middle chunk has identical payload size; only chunkIndex's varint length varies.
    const middleTotalByVarintLen = new Array<number>(10);
    const lastIndex = count - 1;
    for (let index = 1; index < lastIndex; index++) {
        const varintLen = Varint.encodingLength(index);
        let total = middleTotalByVarintLen[varintLen];
        if (total === undefined) {
            const layout = bmpLayout(CONTINUATION_HEADER_FIXED_BYTES + varintLen);
            if (layout.isErr()) return layout;
            layout.inspect(({ total: computed }) => {
                total = computed;
            });
            middleTotalByVarintLen[varintLen] = total!;
        }
        headers[index] = {
            fileHash: file.fileHash,
            fileId,
            chunkIndex: index,
            flags: 0,
            payloadSize: MAX_CHUNK_PAYLOAD_BYTES,
            fileName: undefined,
            folder: undefined
        };
        sizes[index] = total!;
    }

    const lastHeader = chunkHeader(file, fileId, lastIndex);
    const lastSize = splitBmpByteLength(lastHeader);
    if (lastSize.isErr()) return lastSize;

    headers[lastIndex] = lastHeader;
    lastSize.inspect((size) => {
        sizes[lastIndex] = size;
    });

    return Ok({ headers, sizes });
}
