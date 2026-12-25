<script lang="ts">
    import prettyBytes from 'pretty-bytes';
    import { Button } from 'noph-ui';
    import { onMount, type Snippet } from 'svelte';
    import { fileBytes } from '@madkarmaa/phodrive-core/files';
    import type { DriveFileLocations } from '#browser/drive/file-locations.svelte';
    import IconClose from '~icons/material-symbols/close';

    interface Props {
        selection: DriveFileLocations;
        children: Snippet;
        /** The bar is gone, and with it the button that may have had keyboard focus. */
        onclosed: () => void;
    }

    let { selection, children, onclosed }: Props = $props();

    const complete = $derived(selection.selected.filter((file) => file.complete));
    const incomplete = $derived(selection.selected.length - complete.length);
    const size = $derived(prettyBytes(complete.reduce((sum, file) => sum + fileBytes(file), 0)));

    onMount(() => onclosed);
</script>

<div
    class="selection-bar flex min-h-13.5 flex-wrap items-start gap-2 pt-1 pb-3"
    role="group"
    aria-label="Selected files"
>
    <p class="m-0 mr-auto text-sm tabular-nums" role="status">
        {selection.selected.length} selected
        <span class="block text-xs text-muted"
            >{size}{incomplete ? `, ${incomplete} incomplete` : ''}</span
        >
    </p>
    {@render children()}
    <Button
        variant="text"
        size="s"
        disabled={selection.disabled}
        onclick={() => selection.clearSelection()}
    >
        {#snippet start()}<IconClose aria-hidden="true" />{/snippet}
        Clear
    </Button>
</div>

<style>
    /* Four actions fit on one phone row below the count, without their icons. */
    @media (width <= 520px) {
        .selection-bar {
            gap: 4px;
        }
        .selection-bar p {
            flex-basis: 100%;
        }
        .selection-bar :global(.np-button:first-of-type) {
            margin-inline-start: -12px;
        }
        .selection-bar :global(.np-button svg) {
            display: none;
        }
    }
</style>
