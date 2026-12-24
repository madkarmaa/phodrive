import { SERVER_ERRORS, type ServerError } from './errors';
import { Err, Ok, type Result } from 'results-ts';
import Varint from 'varint';

const DECODER = new TextDecoder('utf-8', { fatal: true });
const MAX_SAFE = Number.MAX_SAFE_INTEGER;
const TWO_POW_28 = 0x10000000;

/** Mutable cursor shared by protobuf readers so hot loops allocate nothing per varint. */
interface VarintCursor {
    offset: number;
    value: number;
}

/** Decode one unsigned base-128 varint at `cursor.offset`, advancing `cursor.offset` on success. */
function readProtobufVarint(
    data: Uint8Array,
    end: number,
    cursor: VarintCursor
): ServerError | null {
    let pos = cursor.offset;
    if (pos >= end) return SERVER_ERRORS.INVALID_PROTOBUF_INTEGER;

    const b0 = data[pos++];
    if (b0 < 0x80) {
        cursor.offset = pos;
        cursor.value = b0;
        return null;
    }

    let low = b0 & 0x7f;
    for (let shift = 7; shift < 28; shift += 7) {
        if (pos >= end) return SERVER_ERRORS.INVALID_PROTOBUF_INTEGER;
        const b = data[pos++];
        low |= (b & 0x7f) << shift;
        if (b < 0x80) {
            cursor.offset = pos;
            cursor.value = low;
            return null;
        }
    }

    let value = low;
    let multiplier = TWO_POW_28;
    while (pos < end && multiplier <= MAX_SAFE) {
        const b = data[pos++];
        value += (b & 0x7f) * multiplier;
        if (b < 0x80) {
            if (value > MAX_SAFE) return SERVER_ERRORS.OVERSIZED_PROTOBUF_INTEGER;
            cursor.offset = pos;
            cursor.value = value;
            return null;
        }
        multiplier *= 128;
    }

    return SERVER_ERRORS.INVALID_PROTOBUF_INTEGER;
}

/** Visit every field in `data[start..end]` without allocating field arrays or copying slices. */
export function walkFields(
    data: Uint8Array,
    start: number,
    end: number,
    onVarint: (field: number, value: number) => void,
    onBytes: (field: number, offset: number, length: number) => void
): ServerError | null {
    const cursor: VarintCursor = { offset: start, value: 0 };

    while (cursor.offset < end) {
        const tagError = readProtobufVarint(data, end, cursor);
        if (tagError) return tagError;

        const tag = cursor.value;
        const wire = tag & 7;
        const number = (tag - wire) / 8;
        if (!number) return SERVER_ERRORS.INVALID_PROTOBUF_FIELD;

        if (wire === 0) {
            const valError = readProtobufVarint(data, end, cursor);
            if (valError) return valError;
            onVarint(number, cursor.value);
            continue;
        }

        if (wire === 2) {
            const lenError = readProtobufVarint(data, end, cursor);
            if (lenError) return lenError;

            const length = cursor.value;
            const valueStart = cursor.offset;
            if (valueStart + length > end) return SERVER_ERRORS.TRUNCATED_PROTOBUF_FIELD;

            cursor.offset = valueStart + length;
            onBytes(number, valueStart, length);
            continue;
        }

        if (wire !== 1 && wire !== 5) return SERVER_ERRORS.UNSUPPORTED_PROTOBUF_FIELD;

        cursor.offset += wire === 1 ? 8 : 4;
        if (cursor.offset > end) return SERVER_ERRORS.TRUNCATED_PROTOBUF_FIELD;
    }

    return null;
}

function varint(value: number): Buffer {
    if (!Number.isSafeInteger(value) || value < 0) throw new Error('Invalid protobuf integer');

    return Buffer.from(Varint.encode(value));
}

export function numberField(field: number, value: number): Buffer {
    return Buffer.concat([varint(field * 8), varint(value)]);
}

export function bytesField(field: number, value: Uint8Array | string): Buffer {
    const bytes = Buffer.from(value);

    return Buffer.concat([varint(field * 8 + 2), varint(bytes.length), bytes]);
}

export function message(...fields: Buffer[]): Buffer {
    return Buffer.concat(fields);
}

export function bodyBytes(buffer: Buffer): Uint8Array<ArrayBuffer> {
    const backing = buffer.buffer;

    return backing instanceof ArrayBuffer
        ? new Uint8Array(backing, buffer.byteOffset, buffer.byteLength)
        : Uint8Array.from(buffer);
}

export type Field = { number: number; value: number | Buffer };

export function parse(data: Uint8Array): Result<Field[], ServerError> {
    const fields: Field[] = [];
    const error = walkFields(
        data,
        0,
        data.length,
        (number, value) => {
            fields.push({ number, value });
        },
        (number, offset, length) => {
            fields.push({
                number,
                value: Buffer.from(data.buffer, data.byteOffset + offset, length)
            });
        }
    );

    return error ? Err(error) : Ok(fields);
}

function one(fields: Field[], number: number): Result<Field, ServerError> {
    let found: Field | undefined;
    for (let i = 0; i < fields.length; i++) {
        if (fields[i].number !== number) continue;
        if (found) return Err(SERVER_ERRORS.MISSING_OR_AMBIGUOUS_PROTOBUF_FIELD);
        found = fields[i];
    }

    return found ? Ok(found) : Err(SERVER_ERRORS.MISSING_OR_AMBIGUOUS_PROTOBUF_FIELD);
}

export function bytes(fields: Field[], number: number): Result<Buffer, ServerError> {
    return one(fields, number).andThen(({ value }) =>
        typeof value === 'number' ? Err(SERVER_ERRORS.INVALID_PROTOBUF_FIELD_TYPE) : Ok(value)
    );
}

export function nested(data: Buffer, ...path: number[]): Result<Buffer, ServerError> {
    return path.reduce<Result<Buffer, ServerError>>(
        (current, field) => current.andThen(parse).andThen((fields) => bytes(fields, field)),
        Ok(data)
    );
}

export function integer(fields: Field[], number: number): Result<number, ServerError> {
    return one(fields, number).andThen(({ value }) =>
        typeof value !== 'number' ? Err(SERVER_ERRORS.INVALID_PROTOBUF_FIELD_TYPE) : Ok(value)
    );
}

export function utf8(value: Uint8Array): Result<string, ServerError> {
    try {
        return Ok(DECODER.decode(value));
    } catch {
        return Err(SERVER_ERRORS.INVALID_UTF_8_IN_RESPONSE);
    }
}

export function optional(fields: Field[], number: number): Field | undefined {
    return fields.find((field) => field.number === number);
}

export function encodeFields(fields: Field[]): Buffer {
    return message(
        ...fields.map((field) =>
            typeof field.value === 'number'
                ? numberField(field.number, field.value)
                : bytesField(field.number, field.value)
        )
    );
}
