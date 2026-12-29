import { BMP_ERRORS } from './errors';
import type { BmpError } from './errors';
import { Err, Ok, type Result } from 'results-ts';
import Varint from 'varint';
import type { SplitHeader } from '../models';
import { hasValidHeaderFields, isValidSplitHeader, writeValidatedHex32 } from './validate';

export { isValidFolderPath, isValidSplitHeader } from './validate';

export const MAX_PHOTOS_BMP_BYTES = 200_000_000;
export const MAX_CHUNK_PAYLOAD_BYTES = 195_000_000;
export const MAX_SPLIT_HEADER_BYTES = 65_536;

export const BMP_HEADER_BYTES = 54;
const TEXT_ENCODER = new TextEncoder();
const NAME_SCRATCH = new Uint8Array(1024);
const FOLDER_SCRATCH = new Uint8Array(1536);

export const SPLIT_MAGIC_PREFIX = TEXT_ENCODER.encode('BMSPLIT');
export const SPLIT_MAGIC = TEXT_ENCODER.encode('BMSPLIT\x01');
export const SPLIT_MAGIC_WITH_FOLDER = TEXT_ENCODER.encode('BMSPLIT\x02');
export const SPLIT_FOLDER_VERSION = 2;
export const FILE_HASH_BYTES = 32;
export const MIN_SPLIT_BMP_BYTES = BMP_HEADER_BYTES + 3 * 32 * 32;
export const SPLIT_BMP_SIZE_ALIGNMENT = 12;

function writeUint32LE(target: Uint8Array, offset: number, value: number): void {
    target[offset] = value & 0xff;
    target[offset + 1] = (value >>> 8) & 0xff;
    target[offset + 2] = (value >>> 16) & 0xff;
    target[offset + 3] = (value >>> 24) & 0xff;
}

function varintLength(value: number): number {
    if (value < 0x80) return 1;
    if (value < 0x4000) return 2;
    return value < 0x200000 ? 3 : Varint.encodingLength(value);
}

function writeVarint(value: number, target: Uint8Array, offset: number): number {
    if (value < 0x80) {
        target[offset] = value;
        return offset + 1;
    }
    Varint.encode(value, target, offset);
    return offset + Varint.encodingLength(value);
}

function encodeUtf8Into(text: string, scratch: Uint8Array): { bytes: Uint8Array; length: number } {
    if (text.length * 3 <= scratch.length) {
        const { written } = TEXT_ENCODER.encodeInto(text, scratch);
        return { bytes: scratch, length: written };
    }
    const bytes = TEXT_ENCODER.encode(text);
    return { bytes, length: bytes.length };
}

function computeBmpDimensions(
    length: number
): { width: number; height: number; total: number } | BmpError {
    if (!Number.isSafeInteger(length) || length < 0) return BMP_ERRORS.INVALID_CHUNK_SIZE;

    const width = Math.max(
        32,
        Math.ceil((Math.floor(Math.sqrt(Math.ceil(length / 3))) + 1) / 4) * 4
    );
    const stride = width * 3;
    const height = Math.max(32, Math.ceil(length / stride));
    const total = BMP_HEADER_BYTES + stride * height;

    if (total > MAX_PHOTOS_BMP_BYTES || width > 0x7fffffff || height > 0x7fffffff)
        return BMP_ERRORS.CHUNK_TOO_LARGE;

    return { width, height, total };
}

export function bmpLayout(
    length: number
): Result<{ width: number; height: number; total: number }, BmpError> {
    const layout = computeBmpDimensions(length);

    return 'code' in layout ? Err(layout) : Ok(layout);
}

/** Stored split BMPs are 54 + 12k bytes: 24-bit rows with a width divisible by 4. */
export function isPossibleSplitBmpSize(size: number): boolean {
    return (
        size >= MIN_SPLIT_BMP_BYTES && (size - BMP_HEADER_BYTES) % SPLIT_BMP_SIZE_ALIGNMENT === 0
    );
}

function prefixBytesLength(
    chunkIndex: number,
    payloadSize: number,
    nameLength: number,
    folderLength: number
): number {
    return (
        BMP_HEADER_BYTES +
        SPLIT_MAGIC.length +
        FILE_HASH_BYTES * 2 +
        varintLength(chunkIndex) +
        1 +
        varintLength(payloadSize) +
        (chunkIndex === 0 ? varintLength(nameLength) + nameLength : 0) +
        (folderLength ? varintLength(folderLength) + folderLength : 0)
    );
}

function headerPrefixSize(input: SplitHeader): number | null {
    if (!isValidSplitHeader(input)) return null;

    const nameLength =
        input.chunkIndex === 0 && input.fileName
            ? encodeUtf8Into(input.fileName, NAME_SCRATCH).length
            : 0;
    const folderLength =
        input.chunkIndex === 0 && input.folder
            ? encodeUtf8Into(input.folder, FOLDER_SCRATCH).length
            : 0;

    return prefixBytesLength(input.chunkIndex, input.payloadSize, nameLength, folderLength);
}

/** Exact prefix size, including the BMP header, before the payload begins. */
export function splitHeaderByteLength(input: SplitHeader): Result<number, BmpError> {
    const size = headerPrefixSize(input);

    return size === null ? Err(BMP_ERRORS.INVALID_CHUNK_METADATA) : Ok(size);
}

/** Exact projected BMP size before a file slice is read. */
export function splitBmpByteLength(input: SplitHeader): Result<number, BmpError> {
    const size = headerPrefixSize(input);
    if (size === null) return Err(BMP_ERRORS.INVALID_CHUNK_METADATA);

    const layout = computeBmpDimensions(size - BMP_HEADER_BYTES + input.payloadSize);

    return 'code' in layout ? Err(layout) : Ok(layout.total);
}

/** Encode only the header; payload and zero padding can be emitted incrementally. */
export function encodeSplitPrefix(input: SplitHeader): Result<
    {
        prefix: Uint8Array<ArrayBuffer>;
        totalSize: number;
        paddingSize: number;
    },
    BmpError
> {
    if (!hasValidHeaderFields(input)) return Err(BMP_ERRORS.INVALID_CHUNK_METADATA);

    const isFirst = input.chunkIndex === 0;
    const nameEnc = isFirst ? encodeUtf8Into(input.fileName!, NAME_SCRATCH) : null;
    const folderEnc = isFirst && input.folder ? encodeUtf8Into(input.folder, FOLDER_SCRATCH) : null;
    const prefixSize = prefixBytesLength(
        input.chunkIndex,
        input.payloadSize,
        nameEnc?.length ?? 0,
        folderEnc?.length ?? 0
    );
    if (prefixSize > MAX_SPLIT_HEADER_BYTES) return Err(BMP_ERRORS.INVALID_CHUNK_METADATA);

    const prefix = new Uint8Array(prefixSize);
    const hashOffset = BMP_HEADER_BYTES + SPLIT_MAGIC.length;
    if (
        !writeValidatedHex32(prefix, hashOffset, input.fileHash) ||
        !writeValidatedHex32(prefix, hashOffset + FILE_HASH_BYTES, input.fileId)
    )
        return Err(BMP_ERRORS.INVALID_CHUNK_METADATA);

    const layout = computeBmpDimensions(prefixSize - BMP_HEADER_BYTES + input.payloadSize);
    if ('code' in layout) return Err(layout);

    const { width, height, total } = layout;
    prefix[0] = 66;
    prefix[1] = 77;
    writeUint32LE(prefix, 2, total);
    writeUint32LE(prefix, 10, BMP_HEADER_BYTES);
    writeUint32LE(prefix, 14, 40);
    writeUint32LE(prefix, 18, width);
    writeUint32LE(prefix, 22, height);
    prefix[26] = 1;
    prefix[28] = 24;
    writeUint32LE(prefix, 34, total - BMP_HEADER_BYTES);

    prefix.set(folderEnc ? SPLIT_MAGIC_WITH_FOLDER : SPLIT_MAGIC, BMP_HEADER_BYTES);
    let offset = writeVarint(input.chunkIndex, prefix, hashOffset + 2 * FILE_HASH_BYTES);
    prefix[offset++] = input.flags;
    offset = writeVarint(input.payloadSize, prefix, offset);

    if (nameEnc) {
        offset = writeVarint(nameEnc.length, prefix, offset);
        prefix.set(nameEnc.bytes.subarray(0, nameEnc.length), offset);
        offset += nameEnc.length;
    }
    if (folderEnc) {
        offset = writeVarint(folderEnc.length, prefix, offset);
        prefix.set(folderEnc.bytes.subarray(0, folderEnc.length), offset);
    }

    return Ok({ prefix, totalSize: total, paddingSize: total - prefixSize - input.payloadSize });
}
