<script lang="ts">
    import { Button } from 'noph-ui';
    import { UploadJobStatus } from '@madkarmaa/phodrive-core/models';
    import type { UploadJob } from '#browser/files';
    import StatusPanel from '#components/StatusPanel.svelte';
    import UploadStatusRow from '#components/UploadStatusRow.svelte';

    interface Props {
        open?: boolean;
        busy: boolean;
        jobs: readonly UploadJob[];
        retryDisabled: boolean;
        onretry: (id: number) => void;
        oncancel?: () => void;
    }

    let { open = $bindable(false), busy, jobs, retryDisabled, onretry, oncancel }: Props = $props();

    const orderedJobs = $derived(
        jobs.toSorted(
            (first, second) =>
                Number(second.status === UploadJobStatus.Error) -
                Number(first.status === UploadJobStatus.Error)
        )
    );
    const remaining = $derived(
        jobs.filter(
            (job) => job.status === UploadJobStatus.Queued || job.status === UploadJobStatus.Active
        ).length
    );
    const waiting = $derived(
        jobs.filter(
            (job) =>
                (job.status === UploadJobStatus.Queued || job.status === UploadJobStatus.Active) &&
                job.retryAt !== null
        ).length
    );
    const failures = $derived(jobs.filter((job) => job.status === UploadJobStatus.Error).length);
    const heading = $derived.by(() => {
        if (busy)
            return waiting
                ? `${remaining} ${remaining === 1 ? 'item' : 'items'} waiting`
                : `Uploading ${remaining} ${remaining === 1 ? 'item' : 'items'}`;
        if (failures) return `${failures} ${failures === 1 ? 'upload' : 'uploads'} failed`;

        return `${jobs.length} ${jobs.length === 1 ? 'upload' : 'uploads'} complete`;
    });
</script>

<StatusPanel
    bind:open
    label="upload status"
    {heading}
    running={busy}
    note={busy && waiting ? 'Google Photos is limiting requests.' : ''}
>
    {#snippet action()}
        {#if busy && oncancel}
            <Button variant="text" size="s" aria-label="Cancel uploads" onclick={oncancel}
                >Cancel</Button
            >
        {/if}
    {/snippet}
    {#each orderedJobs as job (job.id)}
        <UploadStatusRow {job} {retryDisabled} onretry={() => onretry(job.id)} />
    {/each}
</StatusPanel>
