import { fileBytes, fileKey, type FileGroup } from '@madkarmaa/phodrive-core/files';
import type { ProcessingMode } from '@madkarmaa/phodrive-core/models';
import { Ok } from 'results-ts';
import { downloadFile } from '#browser/files';
import { previewType } from '#lib/preview-type';

/** Larger files wait for a click, because the whole file is downloaded and kept in memory. */
export const AUTO_PREVIEW_BYTES = 100_000_000;
export const PREVIEW_TEXT_BYTES = 1_000_000;

type PreviewStatus = 'idle' | 'loading' | 'ready' | 'failed';

/** The file open in the viewer, and its downloaded and verified contents. */
export class DrivePreview {
    private key = $state('');
    readonly index = $derived.by(() =>
        this.files().findIndex((file) => fileKey(file) === this.key)
    );
    /** Follows the list, so a deleted file or a changed folder closes the viewer. */
    readonly file = $derived.by((): FileGroup | undefined => this.files()[this.index]);
    readonly count = $derived.by(() => this.files().length);
    readonly type = $derived(this.file ? previewType(this.file.name) : null);

    status = $state<PreviewStatus>('idle');
    loaded = $state(0);
    error = $state('');
    /** Object URL for media and PDF files. */
    url = $state('');
    text = $state('');
    blob = $state.raw<Blob | null>(null);

    private abort: AbortController | null = null;

    constructor(
        private readonly files: () => readonly FileGroup[],
        private readonly processing: ProcessingMode
    ) {}

    open(file: FileGroup) {
        this.clear();
        this.key = fileKey(file);
        if (this.type && fileBytes(file) <= AUTO_PREVIEW_BYTES) void this.load();
    }

    step(by: 1 | -1) {
        const next = this.files()[this.index + by];
        if (next) this.open(next);
    }

    async load() {
        const { file, type } = this;
        if (!file || !type) return;

        this.clear();
        const controller = (this.abort = new AbortController());
        this.status = 'loading';

        const downloaded = await downloadFile(file, this.processing, {
            signal: controller.signal,
            onProgress: (loaded) => {
                if (this.abort === controller) this.loaded = loaded;
            }
        });
        const contents = await downloaded.andThenAsync(async (blob) =>
            Ok({
                blob,
                text: type.kind === 'text' ? await blob.slice(0, PREVIEW_TEXT_BYTES).text() : ''
            })
        );
        // Another file was opened, or the viewer was closed, while this one was loading.
        if (this.abort !== controller) return;

        contents.match({
            Ok: ({ blob, text }) => {
                this.blob = blob;
                this.text = text;
                if (type.kind !== 'text')
                    this.url = URL.createObjectURL(blob.slice(0, blob.size, type.mime));
                this.status = 'ready';
            },
            Err: (error) => this.fail(error.message)
        });
    }

    fail(message: string) {
        this.error = message;
        this.status = 'failed';
    }

    /** Stop loading and drop the contents, but keep the file open. */
    clear() {
        this.abort?.abort();
        this.abort = null;
        if (this.url) URL.revokeObjectURL(this.url);
        this.url = '';
        this.text = '';
        this.blob = null;
        this.loaded = 0;
        this.error = '';
        this.status = 'idle';
    }

    close() {
        this.clear();
        this.key = '';
    }
}
