<script lang="ts">
    import { Button } from 'noph-ui';
    import { setContext } from 'svelte';
    import { FILE_LOCATION_CONTROLS } from '#browser/drive/file-locations.svelte';
    import MoveDock from '#components/MoveDock.svelte';
    import type { FileGroup } from '@madkarmaa/phodrive-core/files';
    import { FileActionKind } from '@madkarmaa/phodrive-core/models';
    import { saveDownloadedFile } from '#browser/files';
    import { fade } from 'svelte/transition';
    import { prefersReducedMotion } from 'svelte/motion';
    import type { DriveController } from '#browser/drive/index.svelte';
    import type { DriveShareController } from '#browser/drive/share.svelte';
    import FileDrop from '#components/FileDrop.svelte';
    import FileFilters from '#components/FileFilters.svelte';
    import FileGrid from '#components/FileGrid.svelte';
    import FilePreview from '#components/FilePreview.svelte';
    import LayoutToggle from '#components/LayoutToggle.svelte';
    import SelectionBar from '#components/SelectionBar.svelte';
    import { focusIfLost } from '#lib/focus';
    import { folderLabel } from '#lib/folders';
    import IconDelete from '~icons/material-symbols/delete-outline';
    import IconDownload from '~icons/material-symbols/download';
    import IconMove from '~icons/material-symbols/drive-file-move-outline';

    interface Props {
        drive: DriveController;
        share: DriveShareController | null;
        /** An upload or file action is running. */
        working: boolean;
        /** An upload is not allowed for the current drive context. */
        uploadDisabled: boolean;
        onupload: (files: File[]) => void;
    }

    let { drive, share, working, uploadDisabled, onupload }: Props = $props();

    const { library, settings, context, locations, folders, preview } = $derived(drive);
    const mover = $derived([locations, folders].find((controls) => controls.moving));
    setContext(FILE_LOCATION_CONTROLS, () => locations);
    let moveButton = $state<HTMLElement>();
    let filesHeading = $state<HTMLHeadingElement>();
    const disabled = $derived(working || library.loading);
    const foldersDisabled = $derived(library.loading && library.files.length === 0);
    const filtered = $derived(!!(library.searchTerm || library.typeFilter || library.modifiedDays));
    const heading = $derived(
        context.current?.kind === 'group' ? context.current.group.name : 'My files'
    );
    const destination = $derived(folderLabel(heading, library.folder));

    function download(item: FileGroup) {
        // The open preview already holds this file, verified.
        if (preview.blob && preview.file === item) {
            saveDownloadedFile(preview.blob, item.name).inspectErr((error) => {
                drive.feedbackMessage = error.message;
            });

            return;
        }

        void drive.actOnFile(item, FileActionKind.Download);
    }
</script>

<div class="flex flex-1 flex-col" in:fade={{ duration: prefersReducedMotion.current ? 0 : 160 }}>
    <div class="workspace-heading pb-3">
        <h1
            id="files-heading"
            bind:this={filesHeading}
            tabindex="-1"
            class="flex min-w-0 flex-wrap items-center gap-1"
        >
            <button
                type="button"
                class="max-w-[min(22rem,100%)] truncate rounded text-left hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                aria-current={!library.folder ? 'page' : undefined}
                onclick={() => library.openFolder('', 'ancestor')}
            >
                {heading}
            </button>
            {#each library.trail as crumb (crumb.path)}
                <span class="text-subtle" aria-hidden="true">/</span>
                <button
                    type="button"
                    class="max-w-[min(22rem,100%)] truncate rounded text-left hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    aria-current={library.folder === crumb.path ? 'page' : undefined}
                    onclick={() => library.openFolder(crumb.path, 'ancestor')}
                >
                    {crumb.name}
                </button>
            {/each}
            {#if library.visibleFiles.length || !library.folders.length}
                <span class="text-subtle tabular-nums">({library.visibleFiles.length})</span>
            {/if}
        </h1>
        <LayoutToggle bind:layout={settings.fileLayout} />
    </div>

    {#if locations.selected.length && !mover}
        <SelectionBar selection={locations} onclosed={() => focusIfLost(filesHeading)}>
            <Button
                variant="text"
                size="s"
                disabled={locations.disabled}
                onclick={() => drive.actOnFiles(locations.selected, FileActionKind.Download)}
            >
                {#snippet start()}<IconDownload aria-hidden="true" />{/snippet}
                Download
            </Button>
            <Button
                variant="text"
                size="s"
                disabled={locations.disabled}
                bind:element={moveButton}
                onclick={() => {
                    folders.closeRename();
                    locations.startMove();
                }}
            >
                {#snippet start()}<IconMove aria-hidden="true" />{/snippet}
                Move…
            </Button>
            <Button
                variant="text"
                size="s"
                disabled={locations.disabled}
                onclick={() => drive.deletion.request(locations.selected)}
            >
                {#snippet start()}<IconDelete aria-hidden="true" />{/snippet}
                Delete
            </Button>
        </SelectionBar>
    {:else}
        <FileFilters
            types={library.availableTypes}
            bind:type={library.typeFilter}
            bind:days={library.modifiedDays}
            bind:sort={settings.fileSort}
        />
    {/if}
    <div class="min-w-0 flex-1" class:moving={!!mover}>
        <FileDrop
            disabled={disabled ||
                uploadDisabled ||
                drive.deletion.open ||
                drive.accountMenuOpen ||
                !!mover}
            {destination}
            {onupload}
        >
            <FileGrid
                files={library.visibleFiles}
                folders={library.folders}
                layout={settings.fileLayout}
                bind:sort={settings.fileSort}
                loading={library.loading}
                loadFailed={library.loadFailed}
                {filtered}
                hasFiles={!!library.files.length}
                hasMore={library.hasMore}
                {disabled}
                {foldersDisabled}
                action={drive.fileAction}
                onopen={mover ? undefined : (item) => preview.open(item)}
                onopenfolder={(path) => library.openFolder(path)}
                ondownload={download}
                onshare={share ? (item) => share.requestFile(item) : undefined}
                onsharefolder={share ? (path) => share.requestFolder(path) : undefined}
                folderLocations={folders}
                moving={!!mover}
                onfolderrenamed={() => focusIfLost(filesHeading)}
                ondelete={(item) => drive.deletion.request([item])}
                onrestoretrashed={(item) => {
                    if (item.trashedChunks?.length)
                        void drive.actOnFile(
                            { ...item, chunks: item.trashedChunks },
                            FileActionKind.Restore
                        );
                }}
                onmore={() => {
                    void library.load(false);
                }}
            />
        </FileDrop>
    </div>
    {#if mover}
        <MoveDock
            {mover}
            onclose={(moved) => (moved ? filesHeading : (moveButton ?? filesHeading))?.focus()}
        />
    {/if}
</div>

{#if preview.file}
    <FilePreview
        {preview}
        file={preview.file}
        bind:feedback={drive.feedbackMessage}
        {disabled}
        ondownload={download}
        onshare={share ? (item) => share.requestFile(item) : undefined}
        ondelete={(item) => drive.deletion.request([item])}
        onclosed={() => focusIfLost(filesHeading)}
    />
{/if}

<style>
    /* In move mode the folders pick the destination; dim the files so the folders stand out. */
    .moving :global(.file-list),
    .moving :global(.file-card) {
        opacity: 0.45;
    }
</style>
