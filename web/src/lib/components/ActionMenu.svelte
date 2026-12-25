<script lang="ts">
    import { IconButton, Menu, MenuItem } from 'noph-ui';
    import type { Component } from 'svelte';
    import IconMore from '~icons/material-symbols/more-vert';

    interface Props {
        /** The file or folder that the actions are for. */
        name: string;
        actions: readonly {
            label: string;
            icon: Component;
            disabled: boolean;
            run: () => void;
        }[];
        loading?: boolean;
        loadingAriaLabel?: string;
    }

    let { name, actions, loading = false, loadingAriaLabel }: Props = $props();

    let moreButton = $state<HTMLButtonElement | HTMLAnchorElement>();
    let menu = $state<ReturnType<typeof Menu>>();
    let menuElement = $state<HTMLDivElement>();
    let menuOpen = $state(false);
    const uid = $props.id();
    const anchorName = `--file-actions-${uid}`;

    function choose(action: Props['actions'][number]) {
        // Noph keeps onclick on a disabled menu item.
        if (action.disabled) return;

        menu?.close();
        moreButton?.focus();
        action.run();
    }
</script>

<IconButton
    bind:element={moreButton}
    style={`anchor-name: ${anchorName}`}
    size="xs"
    title={`More actions for ${name}`}
    aria-haspopup="menu"
    aria-expanded={menuOpen}
    {loading}
    {loadingAriaLabel}
    onclick={() => menu?.show()}
>
    <IconMore aria-hidden="true" />
</IconButton>
<Menu
    anchor={moreButton}
    style={`position-anchor: ${anchorName}`}
    class="file-actions-menu"
    bind:this={menu}
    bind:element={menuElement}
    bind:open={menuOpen}
    coverAnchor={false}
    aria-label={`Actions for ${name}`}
    ontoggle={(event) => {
        if (event.newState === 'open')
            menuElement?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
        else if (menuElement?.contains(document.activeElement)) moreButton?.focus();
    }}
>
    {#each actions as action (action.label)}
        <MenuItem disabled={action.disabled} onclick={() => choose(action)}>
            {#snippet start()}<action.icon aria-hidden="true" class="size-5" />{/snippet}
            {action.label}
        </MenuItem>
    {/each}
</Menu>

<style>
    :global(.file-actions-menu) {
        --np-menu-position-area: bottom span-left;
        --np-menu-justify-self: end;
        --np-menu-container-color: var(--app-panel);
        --np-menu-container-shape: 8px;
    }
</style>
