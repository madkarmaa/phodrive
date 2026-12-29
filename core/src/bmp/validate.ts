import { MAX_FOLDER_PATH_LENGTH, MAX_FOLDER_SEGMENT_LENGTH, type SplitHeader } from '../models';

const HEX_NIBBLE = new Int8Array(128).fill(-1);
for (let i = 0; i < 10; i++) HEX_NIBBLE[48 + i] = i;
for (let i = 0; i < 6; i++) HEX_NIBBLE[97 + i] = 10 + i;

function isLowerHex(value: unknown, length: number): value is string {
    if (typeof value !== 'string' || value.length !== length) return false;
    for (let i = 0; i < length; i++) {
        const code = value.charCodeAt(i);
        if (code >= 128 || HEX_NIBBLE[code] < 0) return false;
    }

    return true;
}

export function isValidFolderPath(value: unknown): value is string {
    if (typeof value !== 'string' || value.length === 0 || value.length > MAX_FOLDER_PATH_LENGTH)
        return false;

    let segStart = 0;
    for (let i = 0; i <= value.length; i++) {
        const code = i < value.length ? value.charCodeAt(i) : 47;
        if (code === 92 || code === 13 || code === 10 || code === 0) return false;
        if (code !== 47) continue;

        const segLen = i - segStart;
        if (segLen === 0 || segLen > MAX_FOLDER_SEGMENT_LENGTH) return false;
        if (
            (segLen === 1 && value.charCodeAt(segStart) === 46) ||
            (segLen === 2 &&
                value.charCodeAt(segStart) === 46 &&
                value.charCodeAt(segStart + 1) === 46)
        )
            return false;

        segStart = i + 1;
    }

    return true;
}

/** Validate non-hash SplitHeader fields; used both directly and ahead of single-pass hex decoding. */
export function hasValidHeaderFields(input: unknown): input is SplitHeader {
    if (!input || typeof input !== 'object') return false;
    const h = input as Record<string, unknown>;
    if (
        typeof h.chunkIndex !== 'number' ||
        !Number.isSafeInteger(h.chunkIndex) ||
        h.chunkIndex < 0 ||
        (h.flags !== 0 && h.flags !== 1) ||
        typeof h.payloadSize !== 'number' ||
        !Number.isSafeInteger(h.payloadSize) ||
        h.payloadSize < 0
    )
        return false;

    if (h.fileName !== undefined && (typeof h.fileName !== 'string' || !h.fileName)) return false;
    if (h.folder !== undefined && !isValidFolderPath(h.folder)) return false;
    if (h.chunkIndex === 0 && h.fileName === undefined) return false;

    return h.chunkIndex === 0 || h.folder === undefined;
}

export function isValidSplitHeader(input: unknown): input is SplitHeader {
    return (
        hasValidHeaderFields(input) &&
        isLowerHex(input.fileHash, 64) &&
        isLowerHex(input.fileId, 64)
    );
}

/** Validate a 64-char lowercase hex string and decode its 32 bytes into `target` in one pass. */
export function writeValidatedHex32(target: Uint8Array, offset: number, hash: unknown): boolean {
    if (typeof hash !== 'string' || hash.length !== 64) return false;
    for (let position = 0; position < 32; position++) {
        const i = position * 2;
        const c0 = hash.charCodeAt(i);
        const c1 = hash.charCodeAt(i + 1);
        if ((c0 | c1) >= 128) return false;

        const hi = HEX_NIBBLE[c0];
        const lo = HEX_NIBBLE[c1];
        if ((hi | lo) < 0) return false;

        target[offset + position] = (hi << 4) | lo;
    }

    return true;
}
