<script lang="ts">
    import prettyBytes from 'pretty-bytes';
    import { Button } from 'noph-ui';
    import { fileBytes, fileType, type FileGroup } from '@madkarmaa/phodrive-core/files';
    import {
        AUTO_PREVIEW_BYTES,
        PREVIEW_TEXT_BYTES,
        type DrivePreview
    } from '#browser/drive/preview.svelte';
    import ChunkProgress from '#components/ChunkProgress.svelte';
    import PreviewMessage from '#components/PreviewMessage.svelte';
    import { plural } from '#lib/text';
    import IconError from '~icons/material-symbols/error-outline';
    import IconFile from '~icons/material-symbols/draft-outline';
    import IconNoPreview from '~icons/material-symbols/visibility-off-outline';

    interface Props {
        preview: DrivePreview;
        file: FileGroup;
        downloadDisabled: boolean;
        ondownload: () => void;
    }

    let { preview, file, downloadDisabled, ondownload }: Props = $props();

    const total = $derived(fileBytes(file));
    const size = $derived(prettyBytes(total));
    const kind = $derived(preview.type?.kind);

    function unplayable({ currentTarget }: { currentTarget: Element }) {
        // The browser can report a file that has already been left.
        if (currentTarget.getAttribute('src') === preview.url)
            preview.fail('This browser cannot open this file.');
    }
</script>

{#snippet download()}
    <Button variant="text" size="s" disabled={downloadDisabled} onclick={ondownload}
        >Download</Button
    >
{/snippet}

{#if !kind}
    <PreviewMessage
        icon={IconNoPreview}
        title={`No preview for ${fileType(file.name)} files`}
        text={`Download it to open it on your device. ${size}, ${plural(file.chunks.length, 'chunk')}.`}
    >
        {@render download()}
    </PreviewMessage>
{:else if preview.status === 'idle'}
    <PreviewMessage
        icon={IconFile}
        title={`This file is ${size}`}
        text={total > AUTO_PREVIEW_BYTES
            ? `Files over ${prettyBytes(AUTO_PREVIEW_BYTES)} do not load on their own. The whole file has to download before it can open.`
            : 'The preview was cancelled.'}
    >
        {@render download()}
        <Button variant="tonal" size="s" onclick={() => preview.load()}>Load preview</Button>
    </PreviewMessage>
{:else if preview.status === 'failed'}
    <PreviewMessage icon={IconError} title="Could not load the preview" text={preview.error} alert>
        {@render download()}
        <Button variant="tonal" size="s" onclick={() => preview.load()}>Try again</Button>
    </PreviewMessage>
{:else if preview.status === 'loading'}
    <div class="flex w-90 max-w-full flex-col gap-2 px-6">
        <h3 class="m-0 text-base font-medium" role="status">Loading preview</h3>
        <ChunkProgress {file} loaded={preview.loaded} />
        <div class="flex items-center justify-between text-xs text-muted tabular-nums">
            <span>{prettyBytes(preview.loaded)} of {size}</span>
            <Button variant="text" size="s" onclick={() => preview.clear()}>Cancel</Button>
        </div>
    </div>
{:else if kind === 'image'}
    <img class="preview-media" src={preview.url} alt={file.name} onerror={unplayable} />
{:else if kind === 'video'}
    <!-- svelte-ignore a11y_media_has_caption (stored files carry no caption track) -->
    <video
        class="preview-media"
        src={preview.url}
        controls
        aria-label={file.name}
        onerror={unplayable}
    ></video>
{:else if kind === 'audio'}
    <audio
        class="w-120 max-w-full"
        src={preview.url}
        controls
        aria-label={file.name}
        onerror={unplayable}
    ></audio>
{:else if kind === 'pdf'}
    <iframe class="size-full rounded-lg border-0 bg-white" src={preview.url} title={file.name}
    ></iframe>
{:else}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex (focus lets the keyboard scroll the text) -->
    <div
        class="size-full max-w-200 overflow-auto rounded-lg bg-card p-6 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
        role="region"
        aria-label="File contents"
        tabindex="0"
    >
        {#if total > PREVIEW_TEXT_BYTES}
            <p class="m-0 mb-4 text-xs text-muted">
                Showing the first {prettyBytes(PREVIEW_TEXT_BYTES)}. Download the file to see all of
                it.
            </p>
        {/if}
        <pre class="m-0 font-mono text-sm wrap-anywhere whitespace-pre-wrap">{preview.text}</pre>
    </div>
{/if}

<style>
    .preview-media {
        max-width: 100%;
        max-height: 100%;
        border-radius: 8px;
        object-fit: contain;
    }
</style>
