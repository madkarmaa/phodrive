import { createHash } from 'node:crypto';
import { afterEach, expect, test, vi } from 'vitest';
import { downloadFile } from '@madkarmaa/phodrive-core/browser/files';
import { groupChunks } from '@madkarmaa/phodrive-core/files';
import { ProcessingMode } from '@madkarmaa/phodrive-core/models';
import { encodeSplitBmp } from '../helpers/split-bmp';
import { fileIdentity } from '@madkarmaa/phodrive-core/server/chunks';

afterEach(() => vi.restoreAllMocks());

const PAYLOAD = Buffer.from('bytes the browser verifies and rebuilds itself');
const NAME = 'decoded.bin';
const FILE_HASH = createHash('sha256').update(PAYLOAD).digest('hex');
const FILE_ID = fileIdentity(NAME, FILE_HASH);
const BMP = encodeSplitBmp(PAYLOAD, {
    fileHash: FILE_HASH,
    fileId: FILE_ID,
    chunkIndex: 0,
    flags: 1,
    payloadSize: PAYLOAD.length,
    fileName: NAME
}).unwrap();

function group(location: { displayName?: string; displayFolder?: string } = {}) {
    return groupChunks([
        {
            email: 'test@example.com',
            fileHash: FILE_HASH,
            fileId: FILE_ID,
            chunkIndex: 0,
            isLast: true,
            originalName: NAME,
            ...location,
            size: PAYLOAD.length,
            at: 1,
            mediaKey: 'media-key',
            sha1: createHash('sha1').update(BMP).digest('hex')
        }
    ])[0];
}

test('browser mode verifies and rebuilds the original bytes after a rename and move', async () => {
    const fetch = vi
        .spyOn(globalThis, 'fetch')
        .mockResolvedValue(new Response(Uint8Array.from(BMP)));

    const moved = group({ displayName: 'moved.bin', displayFolder: 'Destination' });
    expect(moved).toMatchObject({ name: 'moved.bin', folder: 'Destination' });

    const downloaded = await downloadFile(moved, ProcessingMode.Browser);
    const bytes = new Uint8Array(await downloaded.unwrap().arrayBuffer());

    expect(Buffer.from(bytes).equals(PAYLOAD)).toBe(true);
    expect(fetch.mock.calls[0][0]).toBe('/api/chunk');
    expect(fetch.mock.calls[0][1]?.body).toBe(
        JSON.stringify({ mediaKey: 'media-key', sha1: group().chunks[0].sha1 })
    );
});

test('download refuses a file with trashed chunks in both processing modes', async () => {
    const base = group();
    if (!base) throw new Error('Expected a file group');
    const trashed = {
        ...base,
        chunks: base.chunks.map((chunk) => ({ ...chunk, trashed: true }))
    };
    const fetch = vi.spyOn(globalThis, 'fetch');

    for (const mode of [ProcessingMode.Browser, ProcessingMode.Server]) {
        const result = await downloadFile(trashed, mode);
        expect(result.unwrapErr()).toMatchObject({ code: 'INCOMPLETE_DOWNLOAD_CHUNKS' });
    }
    expect(fetch).not.toHaveBeenCalled();
});

test('a damaged chunk fails the integrity check instead of returning bytes', async () => {
    const damaged = Uint8Array.from(BMP);
    damaged[BMP.length - PAYLOAD.length - 1] ^= 1;
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(damaged));

    const downloaded = await downloadFile(group(), ProcessingMode.Browser);

    expect(downloaded.unwrapErr().code).toBe('DOWNLOAD_INTEGRITY_FAILED');
});

test('a truncated chunk is rejected', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response(Uint8Array.from(BMP.subarray(0, BMP.length - 1)))
    );

    const downloaded = await downloadFile(group(), ProcessingMode.Browser);

    expect(downloaded.unwrapErr().code).toBe('DOWNLOAD_INTEGRITY_FAILED');
});

test('an incomplete file is refused before any chunk is fetched', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch');

    const downloaded = await downloadFile({ ...group(), complete: false }, ProcessingMode.Browser);

    expect(downloaded.unwrapErr().code).toBe('INCOMPLETE_DOWNLOAD_CHUNKS');
    expect(fetch).not.toHaveBeenCalled();
});

test('both processing modes report original bytes and pass on the cancel signal', async () => {
    const { signal } = new AbortController();

    for (const [mode, body] of [
        [ProcessingMode.Browser, BMP],
        [ProcessingMode.Server, PAYLOAD]
    ] as const) {
        const fetch = vi
            .spyOn(globalThis, 'fetch')
            .mockResolvedValue(new Response(Uint8Array.from(body)));
        const reports: number[] = [];

        const downloaded = await downloadFile(group(), mode, {
            signal,
            onProgress: (loaded) => reports.push(loaded)
        });

        expect(downloaded.unwrap().size).toBe(PAYLOAD.length);
        expect(reports.at(-1)).toBe(PAYLOAD.length);
        expect(fetch.mock.calls[0][1]?.signal).toBe(signal);
        fetch.mockRestore();
    }
});
