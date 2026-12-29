<script lang="ts">
    import { UploadJobStatus } from '@madkarmaa/phodrive-core/models';
    import { CircularProgress, IconButton, ListItem } from 'noph-ui';
    import type { Snippet } from 'svelte';
    import IconDescription from '~icons/material-symbols/description';
    import IconCheckCircle from '~icons/material-symbols/check-circle';
    import IconError from '~icons/material-symbols/error-outline';
    import IconRetry from '~icons/material-symbols/replay';

    interface Props {
        name: string;
        status: UploadJobStatus;
        detail: string;
        /** Null while the amount of work left is unknown. */
        percent: number | null;
        retryDisabled: boolean;
        onretry?: () => void;
        children?: Snippet;
    }

    let { name, status, detail, percent, retryDisabled, onretry, children }: Props = $props();

    const failed = $derived(status === UploadJobStatus.Error);
</script>

<ListItem class="status-row" variant="text" aria-label={name}>
    {#snippet start()}
        <IconDescription aria-hidden="true" class="size-5 shrink-0 text-primary" />
    {/snippet}
    <p class="truncate text-sm" title={name}>{name}</p>
    {#snippet supportingText()}
        <p
            class="text-xs tabular-nums"
            class:text-error={failed}
            class:text-muted={!failed}
            role={failed ? 'alert' : status === UploadJobStatus.Active ? undefined : 'status'}
        >
            {detail}
        </p>
        {@render children?.()}
    {/snippet}
    {#snippet end()}
        {#if status === UploadJobStatus.Active}
            <CircularProgress
                indeterminate={percent === null}
                value={percent ?? undefined}
                max={100}
                aria-label={`Progress for ${name}`}
                --np-circular-progress-size="24px"
            />
        {:else if failed}
            <IconError aria-hidden="true" class="size-6 shrink-0 text-error" />
            {#if onretry}
                <IconButton
                    size="s"
                    aria-label={`Retry ${name}`}
                    title={`Retry ${name}`}
                    disabled={retryDisabled}
                    onclick={onretry}
                >
                    <IconRetry aria-hidden="true" />
                </IconButton>
            {/if}
        {:else if status === UploadJobStatus.Complete}
            <IconCheckCircle aria-hidden="true" class="size-6 shrink-0 text-success" />
        {/if}
    {/snippet}
</ListItem>

<style>
    :global(:root .status-row.np-item) {
        --np-item-container-height: 64px;
        padding: 12px 16px;
        gap: 16px;
    }
    :global(:root .status-row.np-item .np-item-text) {
        min-width: 0;
    }
    :global(:root .status-row.np-item .np-item-end) {
        align-items: center;
        gap: 4px;
    }
</style>
