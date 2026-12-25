<script lang="ts">
    import prettyBytes from 'pretty-bytes';
    import { IconButton } from 'noph-ui';
    import { onMount } from 'svelte';
    import { fileBytes, type FileGroup } from '@madkarmaa/phodrive-core/files';
    import type { DrivePreview } from '#browser/drive/preview.svelte';
    import ErrorFeedback from '#components/ErrorFeedback.svelte';
    import LocalizedDate from '#components/LocalizedDate.svelte';
    import PreviewContent from '#components/PreviewContent.svelte';
    import IconBack from '~icons/material-symbols/arrow-back';
    import IconDelete from '~icons/material-symbols/delete-outline';
    import IconDescription from '~icons/material-symbols/description';
    import IconDownload from '~icons/material-symbols/download';
    import IconNext from '~icons/material-symbols/chevron-right';
    import IconPrevious from '~icons/material-symbols/chevron-left';
    import IconShare from '~icons/material-symbols/share';

    interface Props {
        preview: DrivePreview;
        file: FileGroup;
        disabled: boolean;
        feedback: string;
        ondownload: (file: FileGroup) => void;
        onshare?: (file: FileGroup) => void;
        ondelete: (file: FileGroup) => void;
        onclosed: () => void;
    }

    let {
        preview,
        file,
        disabled,
        feedback = $bindable(),
        ondownload,
        onshare,
        ondelete,
        onclosed
    }: Props = $props();
    let dialog = $state<HTMLDialogElement>();
    const position = $derived(`${preview.index + 1} of ${preview.count}`);
    const downloadDisabled = $derived(disabled || !file.complete);

    onMount(() => {
        dialog?.showModal();

        return () => {
            preview.close();
            onclosed();
        };
    });

    /** Browsers send `close` late, when another file may be open, so never wait for it. */
    function close() {
        dialog?.close();
        preview.close();
    }

    function navigate(event: KeyboardEvent) {
        // With a modifier the arrows select text or go back in the browser.
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        // Players use the arrow keys to seek, and a dialog opened on top has its own keys.
        if (event.target instanceof HTMLMediaElement) return;
        const owner = event.target instanceof Element ? event.target.closest('dialog') : null;
        if (owner && owner !== dialog) return;

        if (event.key === 'ArrowLeft') preview.step(-1);
        if (event.key === 'ArrowRight') preview.step(1);
    }
</script>

<!-- On the window, because a button that becomes disabled drops focus outside the dialog. -->
<svelte:window onkeydown={navigate} />

{#snippet previous()}
    <IconButton
        title="Previous file"
        disabled={preview.index === 0}
        onclick={() => preview.step(-1)}><IconPrevious aria-hidden="true" /></IconButton
    >
{/snippet}
{#snippet next()}
    <IconButton
        title="Next file"
        disabled={preview.index === preview.count - 1}
        onclick={() => preview.step(1)}><IconNext aria-hidden="true" /></IconButton
    >
{/snippet}

<dialog
    bind:this={dialog}
    class="viewer bg-surface text-text"
    aria-labelledby="preview-title"
    oncancel={(event) => {
        event.preventDefault();
        close();
    }}
    onclose={() => {
        // Unset once this viewer is gone; its late event must not close the next one.
        if (dialog) preview.close();
    }}
>
    <header class="flex items-center gap-3 px-4 max-[800px]:gap-1 max-[800px]:px-2">
        <IconButton title="Close preview" onclick={close}
            ><IconBack aria-hidden="true" /></IconButton
        >
        <IconDescription
            aria-hidden="true"
            class="size-5 shrink-0 text-primary max-[800px]:hidden"
        />
        <div class="min-w-0 flex-1" aria-live="polite">
            <h2 id="preview-title" class="m-0 truncate text-base font-medium" title={file.name}>
                {file.name}
            </h2>
            <p class="m-0 text-xs text-muted tabular-nums">
                {#if file.complete}{prettyBytes(fileBytes(file))},{/if}
                <LocalizedDate timestamp={file.at} />
            </p>
        </div>
        <span class="text-sm whitespace-nowrap text-muted tabular-nums max-[800px]:hidden"
            >{position}</span
        >
        <IconButton
            title={`Download ${file.name}`}
            disabled={downloadDisabled}
            onclick={() => ondownload(file)}><IconDownload aria-hidden="true" /></IconButton
        >
        {#if onshare}
            <IconButton
                title={`Share ${file.name}`}
                disabled={downloadDisabled || !!file.trashedChunks?.length}
                onclick={() => onshare(file)}><IconShare aria-hidden="true" /></IconButton
            >
        {/if}
        <IconButton title={`Delete ${file.name}`} {disabled} onclick={() => ondelete(file)}
            ><IconDelete aria-hidden="true" /></IconButton
        >
    </header>
    <div class="grid place-items-center max-[800px]:hidden">{@render previous()}</div>
    <div class="stage grid min-h-0 min-w-0 place-items-center overflow-hidden">
        <PreviewContent {preview} {file} {downloadDisabled} ondownload={() => ondownload(file)} />
    </div>
    <div class="grid place-items-center max-[800px]:hidden">{@render next()}</div>
    <footer class="hidden items-center justify-between px-2 max-[800px]:flex">
        {@render previous()}
        <span class="text-sm text-muted tabular-nums">{position}</span>
        {@render next()}
    </footer>
    <!-- Everything outside an open modal dialog is inert, so messages have to be in here. -->
    <ErrorFeedback bind:message={feedback} />
</dialog>

<style>
    /* The page behind must not scroll or show its scrollbar. */
    :global(html:has(.viewer[open])) {
        overflow: hidden;
    }

    .viewer[open] {
        display: grid;
        grid-template: 64px minmax(0, 1fr) / 72px minmax(0, 1fr) 72px;
        width: 100%;
        max-width: none;
        height: 100%;
        max-height: none;
        margin: 0;
        border: 0;
        padding: 0;
    }

    header,
    footer {
        grid-column: 1 / -1;
    }

    .stage {
        padding-bottom: 24px;
    }

    @media (max-width: 800px) {
        .viewer[open] {
            grid-template: 64px minmax(0, 1fr) 56px / minmax(0, 1fr);
        }

        .stage {
            padding: 0;
        }
    }
</style>
