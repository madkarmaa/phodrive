<script lang="ts">
    import prettyBytes from 'pretty-bytes';
    import { fileBytes, fileKey, type FileGroup } from '@madkarmaa/phodrive-core/files';
    import { Button, Dialog } from 'noph-ui';
    import { plural } from '#lib/text';

    interface Props {
        open?: boolean;
        targets: readonly FileGroup[];
        permanent?: boolean;
        onconfirm: () => void;
    }

    let { open = $bindable(false), targets, permanent = false, onconfirm }: Props = $props();
    let cancelButton = $state<HTMLElement>();
    const headline = $derived.by(() => {
        const files = targets.length > 1 ? plural(targets.length, 'file') : '';
        if (permanent) return files ? `Delete ${files} forever?` : 'Delete forever?';

        return `Move ${files || 'file'} to trash?`;
    });
    const chunks = $derived(
        plural(
            targets.reduce((sum, file) => sum + file.chunks.length, 0),
            'chunk'
        )
    );
</script>

<Dialog
    style="transition-property: opacity"
    bind:open
    aria-label={headline}
    {headline}
    ontoggle={(event) => {
        if (event.newState === 'open') cancelButton?.focus();
    }}
>
    {#if targets.length > 1}
        {#if permanent}
            Delete these files and their {chunks} permanently? This cannot be undone.
        {:else}
            Move these files and their {chunks} to Google Photos trash?
        {/if}
        <ul class="mt-4 list-none border-t border-border p-0 text-sm" aria-label="Files">
            {#each targets as file (fileKey(file))}
                {@const path = [file.folder, file.name].filter(Boolean).join('/')}
                <li class="flex justify-between gap-4 border-b border-border py-2">
                    <span class="truncate" title={path}>{path}</span>
                    <span class="shrink-0 text-muted tabular-nums"
                        >{file.complete
                            ? prettyBytes(fileBytes(file))
                            : plural(file.chunks.length, 'chunk')}</span
                    >
                </li>
            {/each}
        </ul>
    {:else if targets.length}
        {#if permanent}
            Delete {targets[0].name} permanently? This cannot be undone.
        {:else}
            Move {targets[0].name} and its {chunks} to Google Photos trash?
        {/if}
    {/if}

    {#snippet actions()}
        <Button bind:element={cancelButton} autofocus variant="text" onclick={() => (open = false)}>
            Cancel
        </Button>
        <Button variant="text" onclick={onconfirm}
            >{permanent ? 'Delete forever' : 'Move to trash'}</Button
        >
    {/snippet}
</Dialog>
