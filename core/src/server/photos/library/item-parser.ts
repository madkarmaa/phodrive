import { SERVER_ERRORS, type ServerError } from '../../errors';
import { isPossibleSplitBmpSize } from '../../bmp/index';
import { utf8, walkFields } from '../../protobuf';
import type { LibraryCandidate } from './metadata';

const SHA1_BYTES = 20;

export type ByteSlice = { offset: number; length: number };

/** Extract one required bytes field (`target`) from `data[start..end]`, or return a ServerError. */
export function singleBytesSlice(
    data: Uint8Array,
    start: number,
    end: number,
    target: number
): ByteSlice | ServerError {
    let offset = -1;
    let length = 0;
    let count = 0;

    const error = walkFields(
        data,
        start,
        end,
        (field) => {
            if (field === target) count++;
        },
        (field, pos, len) => {
            if (field !== target) return;
            count++;
            offset = pos;
            length = len;
        }
    );
    if (error) return error;
    if (count !== 1) return SERVER_ERRORS.MISSING_OR_AMBIGUOUS_PROTOBUF_FIELD;

    return offset === -1 ? SERVER_ERRORS.INVALID_PROTOBUF_FIELD_TYPE : { offset, length };
}

function visibleInTrashedState(
    data: Uint8Array,
    start: number,
    end: number
): boolean | ServerError {
    let trashed = false;
    let seen = false;
    const mark = (value: boolean) => {
        if (seen) return;
        seen = true;
        trashed = value;
    };

    const error = walkFields(
        data,
        start,
        end,
        (field, value) => {
            if (field === 3) mark(Boolean(value));
        },
        (field) => {
            if (field === 3) mark(true);
        }
    );

    return error ?? !trashed;
}

type ItemDetails = {
    at: number;
    atCount: number;
    size: number;
    sizeCount: number;
    hashBox: ByteSlice | null;
    hashBoxCount: number;
    trashed: ByteSlice | null;
};

function scanDetails(data: Uint8Array, start: number, end: number): ItemDetails | ServerError {
    const out: ItemDetails = {
        at: -1,
        atCount: 0,
        size: -1,
        sizeCount: 0,
        hashBox: null,
        hashBoxCount: 0,
        trashed: null
    };
    let trashedSeen = false;

    const error = walkFields(
        data,
        start,
        end,
        (field, value) => {
            if (field === 9) {
                out.atCount++;
                out.at = value;
            } else if (field === 10) {
                out.sizeCount++;
                out.size = value;
            } else if (field === 13) out.hashBoxCount++;
            else if (field === 16) trashedSeen = true;
        },
        (field, offset, length) => {
            if (field === 9) out.atCount++;
            else if (field === 10) out.sizeCount++;
            else if (field === 13) {
                out.hashBoxCount++;
                out.hashBox = { offset, length };
            } else if (field === 16 && !trashedSeen) {
                trashedSeen = true;
                out.trashed = { offset, length };
            }
        }
    );

    return error ?? out;
}

/** Parse one library entry directly from its byte slice with zero intermediate copies. */
export function parseLibraryItem(
    data: Buffer,
    start: number,
    end: number
): LibraryCandidate | null | ServerError {
    let key: ByteSlice | null = null;
    let keyCount = 0;
    let detailsSlice: ByteSlice | null = null;
    let detailsCount = 0;

    const itemError = walkFields(
        data,
        start,
        end,
        (field) => {
            if (field === 1) keyCount++;
            else if (field === 2) detailsCount++;
        },
        (field, offset, length) => {
            if (field === 1) {
                keyCount++;
                key = { offset, length };
            } else if (field === 2) {
                detailsCount++;
                detailsSlice = { offset, length };
            }
        }
    );
    if (itemError) return itemError;
    if (detailsCount !== 1) return SERVER_ERRORS.MISSING_OR_AMBIGUOUS_PROTOBUF_FIELD;
    if (!detailsSlice) return SERVER_ERRORS.INVALID_PROTOBUF_FIELD_TYPE;

    const { offset: dOff, length: dLen } = detailsSlice as ByteSlice;
    const details = scanDetails(data, dOff, dOff + dLen);
    if ('code' in details) return details;

    let visible = true;
    if (details.trashed) {
        const checked = visibleInTrashedState(
            data,
            details.trashed.offset,
            details.trashed.offset + details.trashed.length
        );
        if (typeof checked !== 'boolean') return checked;
        visible = checked;
    }

    if (!visible && !details.hashBoxCount && !details.sizeCount && !details.atCount) return null;
    if (details.sizeCount !== 1) return SERVER_ERRORS.MISSING_OR_AMBIGUOUS_PROTOBUF_FIELD;
    if (details.size < 0) return SERVER_ERRORS.INVALID_PROTOBUF_FIELD_TYPE;
    if (!isPossibleSplitBmpSize(details.size)) return null;

    if (details.hashBoxCount !== 1 || details.atCount !== 1 || keyCount !== 1)
        return SERVER_ERRORS.MISSING_OR_AMBIGUOUS_PROTOBUF_FIELD;
    if (!key || details.at < 0 || !details.hashBox)
        return SERVER_ERRORS.INVALID_PROTOBUF_FIELD_TYPE;

    const fp = singleBytesSlice(
        data,
        details.hashBox.offset,
        details.hashBox.offset + details.hashBox.length,
        1
    );
    if ('code' in fp) return fp;

    const { offset: kOff, length: kLen } = key as ByteSlice;
    const mediaKey = utf8(data.subarray(kOff, kOff + kLen)).match({
        Ok: (value) => value,
        Err: () => null
    });
    if (mediaKey === null) return SERVER_ERRORS.INVALID_UTF_8_IN_RESPONSE;
    if (fp.length !== SHA1_BYTES || !mediaKey) return SERVER_ERRORS.INVALID_FILE_METADATA;

    return {
        size: details.size,
        at: details.at,
        mediaKey,
        sha1: data.toString('hex', fp.offset, fp.offset + fp.length),
        ...(visible ? {} : { trashed: true })
    };
}
