<script lang="ts">
    import { onMount } from 'svelte';
    import type { FolderEntry } from '@madkarmaa/phodrive-core/files';
    import type { DriveFolderLocations } from '#browser/drive/folder-locations.svelte';
    import ActionMenu from '#components/ActionMenu.svelte';
    import NameForm from '#components/NameForm.svelte';
    import { folderCount } from '#lib/folders';
    import IconEdit from '~icons/material-symbols/edit-outline';
    import IconMove from '~icons/material-symbols/drive-file-move-outline';
    import IconFolder from '~icons/material-symbols/folder-outline';
    import IconShare from '~icons/material-symbols/share';

    interface Props {
        folders: FolderEntry[];
        disabled?: boolean;
        onopen: (path: string) => void;
        onshare?: (path: string) => void;
        /** The form is gone, and with it the field that had keyboard focus. */
        onrenamed: () => void;
        locations: DriveFolderLocations;
        moving: boolean;
    }

    let {
        folders,
        disabled = false,
        onopen,
        onshare,
        onrenamed,
        locations,
        moving
    }: Props = $props();

    function actionsFor(path: string) {
        const share = {
            label: 'Share',
            icon: IconShare,
            disabled,
            run: () => onshare?.(path)
        };

        return [
            {
                label: 'Rename',
                icon: IconEdit,
                disabled: locations.disabled,
                run: () => locations.startRename(path)
            },
            {
                label: 'Move…',
                icon: IconMove,
                disabled: locations.disabled,
                run: () => locations.startMove(path)
            },
            ...(onshare ? [share] : [])
        ];
    }

    async function save(name: string) {
        const { path } = locations;
        await locations.rename(name);
        if (!locations.isRenaming(path)) onrenamed();
    }

    function cancel() {
        locations.closeRename();
        onrenamed();
    }

    onMount(() => () => locations.closeRename());
</script>

{#if folders.length}
    <section aria-labelledby="folder-tiles-heading">
        <h2 id="folder-tiles-heading" class="sr-only">Folders</h2>
        <ul
            class="mt-4 grid list-none grid-cols-[repeat(auto-fill,minmax(min(100%,220px),1fr))] gap-4 p-0"
        >
            {#each folders as folder (folder.path)}
                <li class="min-w-0">
                    <div
                        class="flex min-h-16 items-center gap-1 rounded-xl border border-border bg-card px-2 py-1"
                    >
                        {#if locations.isRenaming(folder.path)}
                            <NameForm
                                label="Folder name"
                                value={folder.name}
                                saving={locations.saving}
                                disabled={locations.disabled}
                                error={locations.error}
                                onsave={save}
                                oncancel={cancel}
                            />
                        {:else}
                            <button
                                type="button"
                                class="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-60"
                                aria-label={`Open folder ${folder.name}`}
                                {disabled}
                                onclick={() => onopen(folder.path)}
                            >
                                <IconFolder
                                    aria-hidden="true"
                                    class="size-6 shrink-0 text-primary"
                                />
                                <span class="min-w-0 flex-1">
                                    <span
                                        class="block truncate text-sm font-medium"
                                        title={folder.name}>{folder.name}</span
                                    >
                                    <span class="block truncate text-xs text-muted"
                                        >{folderCount(folder.files, folder.subfolders)}</span
                                    >
                                </span>
                            </button>
                            {#if !moving}
                                <ActionMenu
                                    name={`folder ${folder.name}`}
                                    actions={actionsFor(folder.path)}
                                />
                            {/if}
                        {/if}
                    </div>
                </li>
            {/each}
        </ul>
    </section>
{/if}
