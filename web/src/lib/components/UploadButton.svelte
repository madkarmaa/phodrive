<script lang="ts">
    import { ExtendedFab, Fab, Menu, MenuItem } from 'noph-ui';
    import { MediaQuery } from 'svelte/reactivity';
    import IconAdd from '~icons/material-symbols/add';
    import IconFile from '~icons/material-symbols/upload-file-outline';
    import IconFolder from '~icons/material-symbols/drive-folder-upload-outline';

    let { disabled, onupload }: { disabled: boolean; onupload: (files: File[]) => void } = $props();

    let button = $state<HTMLButtonElement | HTMLAnchorElement>();
    let menu = $state<ReturnType<typeof Menu>>();
    let menuElement = $state<HTMLDivElement>();
    let menuOpen = $state(false);
    let filePicker: HTMLInputElement;
    let folderPicker: HTMLInputElement;
    // Touch browsers cannot pick a folder, so Upload goes straight to files there.
    const canPickFolder = new MediaQuery('(hover: hover) and (pointer: fine)');

    function choose(picker: HTMLInputElement) {
        menu?.close();
        button?.focus();
        picker.click();
    }

    function upload(event: Event & { currentTarget: HTMLInputElement }) {
        const files = Array.from(event.currentTarget.files ?? []);
        event.currentTarget.value = '';

        if (files.length) onupload(files);
    }
</script>

<ExtendedFab
    bind:element={button}
    class="upload-button"
    style="anchor-name: --upload-button"
    label="Upload"
    aria-label="Upload"
    aria-haspopup={canPickFolder.current ? 'menu' : undefined}
    aria-expanded={canPickFolder.current ? menuOpen : undefined}
    variant="secondary-container"
    {disabled}
    onclick={() => (canPickFolder.current ? menu?.show() : filePicker.click())}
>
    {#snippet icon()}<IconAdd aria-hidden="true" class="size-6" />{/snippet}
</ExtendedFab>
<Menu
    anchor={button}
    style="position-anchor: --upload-button"
    class="upload-menu"
    bind:this={menu}
    bind:element={menuElement}
    bind:open={menuOpen}
    coverAnchor={false}
    aria-label="Upload"
    ontoggle={(event) => {
        if (event.newState === 'open')
            menuElement?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
        else if (menuElement?.contains(document.activeElement)) button?.focus();
    }}
>
    <MenuItem {disabled} onclick={() => choose(filePicker)}>
        {#snippet start()}<IconFile aria-hidden="true" class="size-5" />{/snippet}
        Files
    </MenuItem>
    <MenuItem {disabled} onclick={() => choose(folderPicker)}>
        {#snippet start()}<IconFolder aria-hidden="true" class="size-5" />{/snippet}
        Folder
    </MenuItem>
</Menu>

<input
    bind:this={filePicker}
    type="file"
    multiple
    class="sr-only"
    tabindex="-1"
    aria-label="Upload files"
    {disabled}
    onchange={upload}
/>
<input
    bind:this={folderPicker}
    type="file"
    multiple
    webkitdirectory
    class="sr-only"
    tabindex="-1"
    aria-label="Upload folder"
    {disabled}
    onchange={upload}
/>

<div class="mobile-upload">
    <Fab
        label="Upload"
        variant="secondary-container"
        shape="square"
        {disabled}
        onclick={() => filePicker.click()}
    >
        {#snippet icon()}<IconAdd aria-hidden="true" class="size-6" />{/snippet}
    </Fab>
</div>

<style>
    .mobile-upload {
        display: none;
    }

    :global(.upload-menu) {
        --np-menu-position-area: bottom span-right;
        --np-menu-justify-self: start;
        --np-menu-container-color: var(--np-color-surface-container-high);
        --np-menu-container-shape: 12px;
        --np-menu-margin: 8px 0;
        min-width: 200px;
    }

    :global(:root .upload-button.np-extended-fab) {
        height: 56px;
        min-width: 110px;
        margin-bottom: 16px;
        border: 1px solid var(--app-border);
        --np-fab-container-color: var(--app-panel);
        --np-fab-icon-color: var(--app-text);
        --np-fab-shape: 18px;
        --np-fab-elevation: var(--np-elevation-1);
    }

    @media (width < 800px) {
        :global(:root .upload-button.np-extended-fab) {
            display: none;
        }

        .mobile-upload {
            display: block;
            position: fixed;
            right: calc(16px + env(safe-area-inset-right, 0px));
            bottom: calc(16px + env(safe-area-inset-bottom, 0px));
            z-index: 20;
        }

        /* The move bar sits at the same edge and has its own main action. */
        :global(body:has(.move-dock)) .mobile-upload {
            display: none;
        }
    }
</style>
