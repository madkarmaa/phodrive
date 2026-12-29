<script lang="ts" module>
    import { MediaQuery } from 'svelte/reactivity';

    const smallScreen = new MediaQuery('(width < 800px)');
</script>

<script lang="ts">
    import { getContext, type Component } from 'svelte';
    import {
        FILE_LOCATION_CONTROLS,
        type DriveFileLocations
    } from '#browser/drive/file-locations.svelte';
    import { Button, IconButton } from 'noph-ui';
    import { FileActionKind } from '@madkarmaa/phodrive-core/models';
    import ActionMenu from '#components/ActionMenu.svelte';
    import type { FileGroup } from '@madkarmaa/phodrive-core/files';
    import IconDownload from '~icons/material-symbols/download';
    import IconShare from '~icons/material-symbols/share';
    import IconDelete from '~icons/material-symbols/delete-outline';
    import IconRestore from '~icons/material-symbols/restore-from-trash';
    import IconDeleteForever from '~icons/material-symbols/delete-forever';
    import IconEdit from '~icons/material-symbols/edit-outline';

    interface Props {
        item: FileGroup;
        disabled: boolean;
        working: FileActionKind | null;
        compact?: boolean;
        trash?: boolean;
        ondownload?: (item: FileGroup) => void;
        onshare?: (item: FileGroup) => void;
        ondelete?: (item: FileGroup) => void;
        onrestore?: (item: FileGroup) => void;
        ondeleteforever?: (item: FileGroup) => void;
    }

    type Action = {
        label: string;
        title: string;
        icon: Component;
        disabled: boolean;
        kind?: FileActionKind;
        loadingLabel?: string;
        run: () => void;
    };

    let {
        item,
        disabled,
        working,
        compact = false,
        trash = false,
        ondownload,
        onshare,
        ondelete,
        onrestore,
        ondeleteforever
    }: Props = $props();

    // Only the files view offers rename; Trash uses these controls for its selection alone.
    const readLocations = getContext<(() => DriveFileLocations) | undefined>(
        FILE_LOCATION_CONTROLS
    );
    const locations = $derived(readLocations?.());

    const actions = $derived.by(() => {
        const available: Action[] = [];

        if (trash) {
            if (onrestore)
                available.push({
                    label: 'Restore',
                    title: `Restore ${item.name}`,
                    icon: IconRestore,
                    disabled,
                    kind: FileActionKind.Restore,
                    loadingLabel: `Restoring ${item.name}`,
                    run: () => onrestore(item)
                });
            if (ondeleteforever)
                available.push({
                    label: 'Delete forever',
                    title: `Delete forever: ${item.name}`,
                    icon: IconDeleteForever,
                    disabled,
                    kind: FileActionKind.DeleteForever,
                    loadingLabel: `Deleting ${item.name} forever`,
                    run: () => ondeleteforever(item)
                });

            return available;
        }

        if (ondownload)
            available.push({
                label: 'Download',
                title: `Download ${item.name}`,
                icon: IconDownload,
                disabled: disabled || !item.complete,
                kind: FileActionKind.Download,
                loadingLabel: `Downloading ${item.name}`,
                run: () => ondownload(item)
            });
        if (locations?.canEdit(item))
            available.push({
                label: 'Rename',
                title: `Rename ${item.name}`,
                icon: IconEdit,
                disabled: disabled || locations.disabled || locations.moving,
                run: () => locations.startRename(item)
            });
        if (onshare)
            available.push({
                label: 'Share',
                title: `Share ${item.name}`,
                icon: IconShare,
                disabled:
                    disabled || !item.complete || item.trashed || !!item.trashedChunks?.length,
                run: () => onshare(item)
            });
        if (ondelete)
            available.push({
                label: 'Delete',
                title: `Delete ${item.name}`,
                icon: IconDelete,
                disabled,
                kind: FileActionKind.Delete,
                loadingLabel: `Deleting ${item.name}`,
                run: () => ondelete(item)
            });

        return available;
    });
    const runningAction = $derived(actions.find((action) => action.kind === working));
</script>

<div class="file-actions flex shrink-0 flex-wrap items-center justify-end">
    {#if !compact && !trash}
        {#each actions as action (action.label)}
            <Button
                variant="text"
                size="xs"
                disabled={action.disabled}
                loading={!!action.kind && action.kind === working}
                loadingAriaLabel={action.loadingLabel}
                onclick={action.run}
            >
                {#snippet start()}<action.icon aria-hidden="true" />{/snippet}
                {action.label}
            </Button>
        {/each}
    {:else if smallScreen.current}
        <ActionMenu
            name={item.name}
            {actions}
            loading={!!runningAction}
            loadingAriaLabel={runningAction?.loadingLabel}
        />
    {:else}
        {#each actions as action (action.label)}
            <IconButton
                size="xs"
                title={action.title}
                disabled={action.disabled}
                loading={!!action.kind && action.kind === working}
                loadingAriaLabel={action.loadingLabel}
                onclick={action.run}><action.icon aria-hidden="true" /></IconButton
            >
        {/each}
    {/if}
</div>

<style>
    .file-actions :global(.np-button) {
        font-size: 12px;
        --np-button-padding: 7px;
        --np-button-gap: 4px;
        --np-button-icon-size: 16px;
    }
</style>
