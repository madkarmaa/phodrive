<script lang="ts">
    import { getContext, onMount, tick } from 'svelte';
    import type { FileGroup } from '@madkarmaa/phodrive-core/files';
    import {
        FILE_LOCATION_CONTROLS,
        type DriveFileLocations
    } from '#browser/drive/file-locations.svelte';
    import NameForm from '#components/NameForm.svelte';

    interface Props {
        file: FileGroup;
        heading?: boolean;
        onopen?: (file: FileGroup) => void;
    }

    let { file, heading = false, onopen }: Props = $props();
    const readLocations = getContext<(() => DriveFileLocations) | undefined>(
        FILE_LOCATION_CONTROLS
    );
    const locations = $derived(readLocations?.());
    const renaming = $derived(!!locations?.isRenaming(file));
    let label = $state<HTMLElement>();

    async function finish() {
        await tick();
        if (!renaming) label?.focus();
    }

    async function save(name: string) {
        await locations?.rename(file, name);
        await finish();
    }

    function cancel() {
        locations?.closeRename();
        void finish();
    }

    onMount(() => () => {
        if (locations && renaming && !locations.saving) locations.closeRename();
    });
</script>

{#if locations && renaming}
    <NameForm
        label="File name"
        value={file.name}
        saving={locations.saving}
        disabled={locations.disabled}
        error={locations.error}
        onsave={save}
        oncancel={cancel}
    />
{:else}
    <svelte:element
        this={heading ? 'h3' : 'span'}
        bind:this={label}
        tabindex="-1"
        class="m-0 block min-w-0 flex-1 truncate text-sm font-medium"
        title={file.name}
    >
        {#if onopen}
            <button
                type="button"
                class="max-w-full truncate rounded text-left hover:underline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
                onclick={() => onopen(file)}>{file.name}</button
            >
        {:else}
            {file.name}
        {/if}
    </svelte:element>
{/if}
