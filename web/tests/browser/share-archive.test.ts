import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { INTEGRITY_FAILED } from '@madkarmaa/phodrive-core/browser/chunk-verifier';
import type { PublicShare, ShareFile } from '@madkarmaa/phodrive-core/models';
import {
    asyncErr,
    asyncOk,
    fileOf,
    payloadResponse,
    rateLimited,
    session
} from '../helpers/share-download';

const { chunk, worker } = vi.hoisted(() => ({
    chunk: vi.fn(),
    worker: { open: vi.fn(), append: vi.fn(), finish: vi.fn(), abort: vi.fn() }
}));

vi.mock('#browser/shares', () => ({ getShareChunk: chunk }));
vi.mock('#browser/share-download-worker-client', () => ({
    createShareDownloadWorker: () => asyncOk(worker)
}));

const { archiveName, archivePaths, downloadShareArchive } = await import('#browser/share-archive');

let saved: Uint8Array[];

beforeEach(() => {
    vi.resetAllMocks();
    saved = [];
    worker.open.mockReturnValue(asyncOk(undefined));
    worker.append.mockImplementation((bytes: Uint8Array) => {
        saved.push(bytes);

        return asyncOk(undefined);
    });
    worker.abort.mockReturnValue(asyncOk(undefined));
    worker.finish.mockReturnValue(asyncOk({ kind: 'saved' }));
});

afterEach(() => vi.unstubAllGlobals());

function shareOf(...contents: [path: string, text: string][]): PublicShare {
    const files = contents.map(([path, text], index): ShareFile => {
        const parts = path.split('/');

        return {
            ...fileOf(new TextEncoder().encode(text)),
            id: String(index),
            name: parts.pop() ?? '',
            relativeFolder: parts.join('/')
        };
    });
    const payloads = contents.map(([, text]) => new TextEncoder().encode(text));
    chunk.mockImplementation((_token: string, id: string) =>
        session(0, payloads[Number(id)], 1, `https://edge.example/${id}`)
    );
    vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string) => payloadResponse(payloads[Number(url.split('/').at(-1))]))
    );

    return { name: 'Trip', kind: 'folder', createdAt: '2026-11-06T00:00:00.000Z', files };
}

test('every file is stored under its folder, and the size is known before it starts', async () => {
    const share = shareOf(['a.txt', 'first'], ['Photos/b.txt', 'second'], ['empty.txt', '']);
    const onProgress = vi.fn();

    const result = await downloadShareArchive('token', share, { onProgress });

    expect(result.unwrap()).toEqual({ kind: 'saved' });
    const archive = Buffer.concat(saved);
    expect(worker.open.mock.calls[0][0]).toEqual({ size: archive.length, fileHash: null });
    for (const text of ['a.txtfirst', 'Photos/b.txtsecond', 'empty.txt'])
        expect(archive.includes(text)).toBe(true);
    expect(onProgress).toHaveBeenLastCalledWith(3, 3);
});

test('a file that fails its check leaves no archive behind', async () => {
    const share = shareOf(['a.txt', 'first'], ['b.txt', 'second'], ['c.txt', 'third']);
    share.files[1].fileHash = '0'.repeat(64);

    const result = await downloadShareArchive('token', share);

    expect(result.unwrapErr()).toEqual(INTEGRITY_FAILED);
    expect(worker.finish).not.toHaveBeenCalled();
    expect(worker.abort).toHaveBeenCalledOnce();
    expect(fetch).toHaveBeenCalledTimes(2);
});

test('a full disk stops the download instead of fetching the rest', async () => {
    const full = { code: 'DOWNLOAD_SAVE_FAILED', message: 'Disk full.' } as const;
    worker.append.mockReturnValue(asyncErr(full));

    const share = shareOf(['a.txt', 'a'], ['b.txt', 'b']);
    const size = 10_000_000;
    chunk.mockReturnValue(session(0, new Uint8Array(size)));
    const cancel = vi.fn();
    const endless = new ReadableStream({
        pull: (controller) => controller.enqueue(new Uint8Array(1_000)),
        cancel
    });
    const request = vi.fn(
        async () =>
            new Response(endless, {
                status: 206,
                headers: { 'content-range': `bytes 0-${size - 1}/${size}` }
            })
    );
    vi.stubGlobal('fetch', request);

    const result = await downloadShareArchive('token', share);

    expect(result.unwrapErr()).toEqual(full);
    expect(worker.abort).toHaveBeenCalledOnce();
    await vi.waitFor(() => expect(cancel).toHaveBeenCalledOnce());
    expect(request).toHaveBeenCalledOnce();
});

test('a busy share is waited for, however long it takes', async () => {
    const share = shareOf(['a.txt', 'first']);
    for (let attempt = 0; attempt < 8; attempt++) chunk.mockReturnValueOnce(rateLimited(30));
    vi.useFakeTimers();

    const download = downloadShareArchive('token', share);
    await vi.advanceTimersByTimeAsync(8 * 30_000);
    vi.useRealTimers();

    expect((await download).unwrap()).toEqual({ kind: 'saved' });
    expect(chunk).toHaveBeenCalledTimes(9);
});

test('paths stay unique and safe for Windows', () => {
    const { files } = shareOf(
        ['Trip/photo.jpg', '1'],
        ['Trip/Photo.JPG', '2'],
        ['Trip/photo (1).jpg', '3'],
        ['photo.jpg', '4'],
        ['.env', '5'],
        ['.env', '6'],
        ['What is this?.pdf', '7'],
        ['trip', '8']
    );

    expect(archivePaths(files)).toEqual([
        'Trip/photo.jpg',
        'Trip/Photo (1).JPG',
        'Trip/photo (1) (1).jpg',
        'photo.jpg',
        '.env',
        '.env (1)',
        'What is this_.pdf',
        'trip (1)'
    ]);
    expect(archiveName({ ...shareOf(), name: 'Trip: 2026/12' })).toBe('Trip_ 2026_12.zip');
});
