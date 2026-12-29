import { afterEach, expect, test, vi } from 'vitest';
import { Ok } from 'results-ts';
import type { FileGroup } from '@madkarmaa/phodrive-core/files';
import { ProcessingMode } from '@madkarmaa/phodrive-core/models';
import { AUTO_PREVIEW_BYTES, DrivePreview } from '#browser/drive/preview.svelte';
import * as filesApi from '#browser/files';
import { previewType } from '#lib/preview-type';

afterEach(() => vi.restoreAllMocks());

function file(name: string, size = 4): FileGroup {
    const fileId = name.padEnd(64, '0');
    const chunk = {
        email: 'owner@example.com',
        fileId,
        fileHash: fileId,
        chunkIndex: 0,
        isLast: true,
        originalName: name,
        size,
        at: 1,
        mediaKey: name,
        sha1: '0'.repeat(40)
    };

    return { ...chunk, name, folder: '', chunkCount: 1, chunks: [chunk], complete: true };
}

/** Each download waits until the test answers it. */
function mockDownloads() {
    const answers = new Map<string, (text: string) => void>();
    const signals: (AbortSignal | undefined)[] = [];
    vi.spyOn(filesApi, 'downloadFile').mockImplementation((item, _mode, controls) => {
        signals.push(controls?.signal);

        return Ok(undefined).andThenAsync(async () => {
            const text = await new Promise<string>((resolve) => answers.set(item.name, resolve));

            return Ok(new Blob([text]));
        });
    });

    async function answer(name: string, text: string) {
        await vi.waitFor(() => expect(answers.has(name)).toBe(true));
        answers.get(name)?.(text);
    }

    return { answer, signals };
}

test('web pages and scripts are only ever previewed as text, and SVG is not previewed', () => {
    expect(previewType('page.HTML')).toEqual({ kind: 'text', mime: 'text/plain' });
    expect(previewType('photo.JPG')).toEqual({ kind: 'image', mime: 'image/jpeg' });
    expect(previewType('manual.pdf')).toEqual({ kind: 'pdf', mime: 'application/pdf' });
    for (const name of ['drawing.svg', 'archive.zip', 'constructor', 'no-extension', 'pdf'])
        expect(previewType(name)).toBeNull();
});

test('moving on cancels the old download, and its late answer is ignored', async () => {
    const { answer, signals } = mockDownloads();
    const files = [file('a.txt'), file('b.txt')];
    const preview = new DrivePreview(() => files, ProcessingMode.Browser);

    preview.open(files[0]);
    preview.step(1);
    expect(signals[0]?.aborted).toBe(true);
    expect(preview.file?.name).toBe('b.txt');

    await answer('b.txt', 'second');
    await vi.waitFor(() => expect(preview.status).toBe('ready'));
    await answer('a.txt', 'first');
    await new Promise((resolve) => setTimeout(resolve));
    expect(preview.text).toBe('second');

    preview.step(1);
    expect(preview.file?.name).toBe('b.txt');
});

test('large and unsupported files wait, and closing releases the loaded contents', async () => {
    const { answer, signals } = mockDownloads();
    const revoke = vi.spyOn(URL, 'revokeObjectURL');
    const files = [file('film.mp4', AUTO_PREVIEW_BYTES + 1), file('archive.zip')];
    const preview = new DrivePreview(() => files, ProcessingMode.Browser);

    preview.open(files[1]);
    preview.open(files[0]);
    expect(signals).toHaveLength(0);

    void preview.load();
    await answer('film.mp4', 'film');
    await vi.waitFor(() => expect(preview.status).toBe('ready'));
    const { url } = preview;
    expect(url).toMatch(/^blob:/);

    preview.close();
    expect(revoke).toHaveBeenCalledWith(url);
    expect(preview.file).toBeUndefined();
    expect(preview.blob).toBeNull();
});
