import { type ServerError } from '../../errors';
import { Err, Ok, type Result } from 'results-ts';
import type { LibraryWarning } from '../../../models';
import { LIBRARY_PAGE_REQUEST } from './requests';
import { bytes, encodeFields, parse, walkFields } from '../../protobuf';
import { parseLibraryItem, singleBytesSlice } from './item-parser';

export function pageRequest(resume: Buffer): Result<Buffer, ServerError> {
    const envelope = parse(Buffer.from(LIBRARY_PAGE_REQUEST, 'base64')).andThen((fields) =>
        bytes(fields, 1)
            .andThen(parse)
            .map((outer) => ({ fields, outer }))
    );

    return envelope.map(({ fields, outer }) => {
        // The resume token belongs at 1.4; 1.1 contains the media metadata mask.
        const updatedOuter = outer.filter((field) => field.number !== 4);
        updatedOuter.push({ number: 4, value: resume });

        return encodeFields(
            fields.map((field) =>
                field.number === 1 ? { number: 1, value: encodeFields(updatedOuter) } : field
            )
        );
    });
}

export type LibraryCandidate = {
    size: number;
    at: number;
    mediaKey: string;
    sha1: string;
    trashed?: boolean;
};

export function parseLibraryPage(
    data: Buffer
): Result<
    { items: LibraryCandidate[]; nextPageToken: string; warnings: LibraryWarning[] },
    ServerError
> {
    const outer = singleBytesSlice(data, 0, data.length, 1);
    if ('code' in outer) return Err(outer);

    const items: LibraryCandidate[] = [];
    let failedCount = 0;
    let nextTokenOffset = 0;
    let nextTokenLength = 0;
    let nextTokenSeen = false;

    const pageError = walkFields(
        data,
        outer.offset,
        outer.offset + outer.length,
        (field) => {
            if (field === 1) nextTokenSeen = true;
        },
        (field, offset, length) => {
            if (field === 1 && !nextTokenSeen) {
                nextTokenSeen = true;
                nextTokenOffset = offset;
                nextTokenLength = length;
                return;
            }
            if (field !== 2) return;

            const parsed = parseLibraryItem(data, offset, offset + length);
            if (!parsed) return;
            if ('code' in parsed) failedCount++;
            else items.push(parsed);
        }
    );
    if (pageError) return Err(pageError);

    const warnings: LibraryWarning[] = failedCount
        ? [{ code: 'ENTRY_PARSE_FAILED', count: failedCount }]
        : [];
    const nextPageToken = data.toString(
        'base64url',
        nextTokenOffset,
        nextTokenOffset + nextTokenLength
    );

    return Ok({ items, nextPageToken, warnings });
}
