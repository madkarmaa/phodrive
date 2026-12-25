<script lang="ts">
    import { IconButton, List, Sheet } from 'noph-ui';
    import type { Snippet } from 'svelte';
    import { slide } from 'svelte/transition';
    import { prefersReducedMotion } from 'svelte/motion';
    import IconClose from '~icons/material-symbols/close';
    import IconExpandMore from '~icons/material-symbols/expand-more';

    interface Props {
        open?: boolean;
        /** Names the panel and its buttons, for example "upload status". */
        label: string;
        heading: string;
        note?: string;
        /** Running work keeps the panel, because it holds the only Cancel button. */
        running: boolean;
        action?: Snippet;
        children: Snippet;
    }

    let {
        open = $bindable(false),
        label,
        heading,
        note = '',
        running,
        action,
        children
    }: Props = $props();

    let collapsed = $state(false);
</script>

<Sheet
    bind:open
    modal={false}
    handle={false}
    placement="bottom"
    aria-label={label}
    class="status-sheet"
>
    <header class="flex min-h-14 items-center gap-1 bg-surface py-1 pr-2 pl-4">
        <div class="min-w-0 flex-1">
            <h2 class="text-base font-medium" aria-live="polite">{heading}</h2>
            {#if note}<p class="text-xs text-muted">{note}</p>{/if}
        </div>
        {@render action?.()}
        <IconButton
            size="s"
            aria-label={`${collapsed ? 'Expand' : 'Minimise'} ${label}`}
            aria-expanded={!collapsed}
            onclick={() => (collapsed = !collapsed)}
        >
            <IconExpandMore
                aria-hidden="true"
                class={['transition-transform', collapsed && 'rotate-180']}
            />
        </IconButton>
        {#if !running}
            <IconButton
                size="s"
                aria-label={`Close ${label}`}
                title={`Close ${label}`}
                onclick={() => (open = false)}><IconClose aria-hidden="true" /></IconButton
            >
        {/if}
    </header>

    {#if !collapsed}
        <div transition:slide={{ duration: prefersReducedMotion.current ? 0 : 140 }}>
            <List class="status-list" aria-label={label}>{@render children()}</List>
        </div>
    {/if}
</Sheet>

<style>
    :global(:root .status-sheet.np-sheet) {
        inset: auto 24px 0 auto;
        width: 360px;
        max-width: calc(100vw - 32px);
        max-height: calc(60vh + 56px);
        border: 1px solid var(--app-border);
        --np-sheet-z-index: 30;
        --np-sheet-shape: 16px;
        --np-sheet-elevation: var(--np-elevation-3);
    }

    :global(:root .status-sheet.np-sheet > .np-sheet-content) {
        padding: 0;
    }
    :global(:root .status-list.np-list) {
        padding: 0;
        margin: 0;
    }

    @media (max-width: 520px) {
        :global(:root .status-sheet.np-sheet) {
            right: 16px;
        }
    }
</style>
