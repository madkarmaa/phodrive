<script lang="ts">
    import { Button } from 'noph-ui';
    import { FileLayout, FileSort } from '@madkarmaa/phodrive-core/models';
    import type { FileGroup, FileAction, FolderEntry } from '@madkarmaa/phodrive-core/files';
    import FileCardGrid from '#components/FileCardGrid.svelte';
    import FileGridStatus from '#components/FileGridStatus.svelte';
    import FileList from '#components/FileList.svelte';
    import type { DriveFolderLocations } from '#browser/drive/folder-locations.svelte';
    import FolderTiles from '#components/FolderTiles.svelte';

    interface Props {
        files: FileGroup[];
        folders?: FolderEntry[];
        layout: FileLayout;
        sort: FileSort;
        loading: boolean;
        loadFailed: boolean;
        filtered: boolean;
        hasFiles: boolean;
        hasMore: boolean;
        disabled: boolean;
        foldersDisabled?: boolean;
        folderLocations: DriveFolderLocations;
        /** Folders are only there to pick a destination. */
        moving: boolean;
        onfolderrenamed: () => void;
        action: FileAction | null;
        onopen?: (item: FileGroup) => void;
        ondownload: (item: FileGroup) => void;
        onshare?: (item: FileGroup) => void;
        ondelete: (item: FileGroup) => void;
        onrestoretrashed?: (item: FileGroup) => void;
        onopenfolder?: (path: string) => void;
        onsharefolder?: (path: string) => void;
        onmore: () => void;
    }

    let {
        files,
        folders = [],
        layout,
        sort = $bindable(),
        loading,
        loadFailed,
        filtered,
        hasFiles,
        hasMore,
        disabled,
        foldersDisabled = false,
        folderLocations,
        moving,
        onfolderrenamed,
        action,
        onopen,
        ondownload,
        onshare,
        ondelete,
        onrestoretrashed,
        onopenfolder,
        onsharefolder,
        onmore
    }: Props = $props();
</script>

<section class="flex min-h-0 flex-1 flex-col" aria-labelledby="files-heading">
    <FolderTiles
        {folders}
        disabled={foldersDisabled}
        onopen={(path) => onopenfolder?.(path)}
        onshare={onsharefolder}
        onrenamed={onfolderrenamed}
        locations={folderLocations}
        {moving}
    />

    {#if !files.length && !folders.length}
        <FileGridStatus {loading} {loadFailed} {hasMore} filteredOut={filtered && hasFiles} />
    {:else if files.length && layout === FileLayout.List}
        <FileList
            {files}
            bind:sort
            {disabled}
            {action}
            showFolder={filtered}
            {onopen}
            {ondownload}
            {onshare}
            {ondelete}
            {onrestoretrashed}
        />
    {:else if files.length}
        <FileCardGrid
            {files}
            {disabled}
            {action}
            {onopen}
            {ondownload}
            {onshare}
            {ondelete}
            {onrestoretrashed}
        />
    {/if}

    {#if hasMore}
        <div class="mt-6 flex justify-center">
            <Button
                variant="outlined"
                {loading}
                loadingAriaLabel="Loading more files"
                {disabled}
                onclick={onmore}
            >
                Load more
            </Button>
        </div>
    {/if}
</section>
