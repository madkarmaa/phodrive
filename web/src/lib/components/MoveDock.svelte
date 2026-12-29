<script lang="ts">
    import { Button, TextField } from 'noph-ui';
    import { onMount, tick } from 'svelte';
    import type { MoveControls } from '#browser/drive/folder-locations.svelte';

    /** Bottom bar for move mode: the folder open in the files view is the destination. */
    let { mover, onclose }: { mover: MoveControls; onclose: (moved: boolean) => void } = $props();
    let dock = $state<HTMLFormElement>();
    let newFolder = $state<string | null>(null);
    let newFolderInput = $state<HTMLInputElement | HTMLTextAreaElement>();

    // The Move button that opened the dock is gone, so keyboard focus moves here.
    onMount(() => dock?.focus({ preventScroll: true }));

    async function startNewFolder() {
        newFolder = '';
        await tick();
        newFolderInput?.focus();
    }

    async function closeMove() {
        mover.closeMove();
        await tick();
        onclose(false);
    }

    async function moveHere(event: SubmitEvent) {
        event.preventDefault();
        // A finished move takes the prop away before this function ends.
        const controls = mover;
        // Removing a focused Noph field fires blur during Svelte's teardown, which throws.
        dock?.focus({ preventScroll: true });
        await controls.move(newFolder ?? '');
        await tick();
        if (!controls.moving) onclose(true);
        else if (document.activeElement === dock) newFolderInput?.focus();
    }
</script>

<form
    bind:this={dock}
    tabindex="-1"
    class="move-dock sticky bottom-0 z-10 mt-4 flex flex-wrap items-center gap-2 border-t border-border bg-panel py-3"
    aria-label="Move"
    onsubmit={moveHere}
>
    <span class="mr-auto text-sm font-medium max-[520px]:basis-full" role="status"
        >{mover.moveLabel}</span
    >
    {#if mover.error}
        <span role="alert" class="basis-full text-xs text-error">{mover.error}</span>
    {/if}
    {#if newFolder === null}
        <Button
            type="button"
            variant="text"
            size="s"
            disabled={mover.disabled}
            onclick={startNewFolder}>New folder</Button
        >
    {:else}
        <TextField
            label="New folder"
            bind:value={newFolder}
            bind:inputElement={newFolderInput}
            disabled={mover.saving}
        />
    {/if}
    <Button type="button" variant="text" size="s" disabled={mover.saving} onclick={closeMove}
        >Cancel</Button
    >
    <Button
        type="submit"
        variant="filled"
        size="s"
        class="max-[520px]:ml-auto"
        disabled={mover.disabled || (newFolder === null ? !mover.movesHere : !newFolder.trim())}
    >
        {mover.saving ? 'Moving…' : newFolder === null ? 'Move here' : 'Move into folder'}
    </Button>
</form>
