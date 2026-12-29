import { expect, test } from 'vitest';
import { handleBytes } from '../../functions/_lib/bytes';
import { validCapabilityKey as edgeAccepts } from '../../functions/_lib/capability';
import { validCapabilityKey as serverAccepts } from '../../../server/src/shares/capability';
import { capability, rangeResponse, request } from '../helpers/edge';

const KEY = Buffer.alloc(32, 7).toString('base64');
const MALFORMED: [string, string][] = [
    ['empty', ''],
    ['31 decoded bytes', Buffer.alloc(31, 7).toString('base64')],
    ['an invalid character appended', `${KEY}!`],
    ['a trailing newline', `${KEY}\n`],
    ['missing padding', KEY.slice(0, -1)],
    ['non-canonical trailing bits', `${KEY.slice(0, 42)}B=`],
    ['the base64url alphabet', Buffer.alloc(32, 255).toString('base64url')]
];

test('the server and the edge accept a valid 32-byte key', () => {
    expect(serverAccepts(KEY)).toBe(true);
    expect(edgeAccepts(KEY)).toBe(true);
    expect(edgeAccepts(Buffer.alloc(32, 255).toString('base64'))).toBe(true);
});

test.each(MALFORMED)('the server and the edge both reject %s', (_name, key) => {
    expect(serverAccepts(key)).toBe(false);
    expect(edgeAccepts(key)).toBe(false);
});

test('an edge configured with a malformed key reaches no upstream', async () => {
    let fetched = 0;
    const response = await handleBytes(request(await capability(), 'bytes=0-9'), {
        secret: MALFORMED[1]![1],
        fetch: async () => {
            fetched++;

            return rangeResponse(10);
        }
    });

    expect(response.ok).toBe(false);
    expect(fetched).toBe(0);
});
