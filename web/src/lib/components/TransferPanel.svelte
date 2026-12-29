<script lang="ts">
    import { Button } from 'noph-ui';
    import { UploadJobStatus } from '@madkarmaa/phodrive-core/models';
    import { TRANSFER_COPY, type DriveTransfers } from '#browser/drive/transfers.svelte';
    import StatusPanel from '#components/StatusPanel.svelte';
    import TransferStatusRow from '#components/TransferStatusRow.svelte';
    import { plural } from '#lib/text';

    let { transfers, retryDisabled }: { transfers: DriveTransfers; retryDisabled: boolean } =
        $props();

    const jobs = $derived(transfers.jobs);
    const failures = $derived(jobs.filter((job) => job.status === UploadJobStatus.Error));
    const orderedJobs = $derived([
        ...failures,
        ...jobs.filter((job) => job.status !== UploadJobStatus.Error)
    ]);
    const remaining = $derived(
        jobs.filter(
            (job) => job.status === UploadJobStatus.Queued || job.status === UploadJobStatus.Active
        ).length
    );
    const retryAt = $derived(jobs.find((job) => job.retryAt !== null)?.retryAt ?? null);
    const heading = $derived.by(() => {
        const { verb, target, past } = TRANSFER_COPY[transfers.action];
        if (retryAt !== null) return `${plural(remaining, 'file')} waiting`;
        if (transfers.running) return `${verb} ${plural(remaining, 'file')}${target}`;
        if (failures.length)
            return `${failures.length} of ${plural(jobs.length, 'file')} not ${past}`;

        return `${plural(jobs.length, 'file')} ${past}`;
    });
    const note = $derived.by(() => {
        if (retryAt === null) return '';
        const time = new Date(retryAt).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit'
        });

        return `Google Photos is limiting requests. Next try at ${time}.`;
    });
</script>

<StatusPanel
    bind:open={transfers.panelOpen}
    label="file transfers"
    {heading}
    {note}
    running={transfers.running}
>
    {#snippet action()}
        {#if transfers.running}
            <Button
                variant="text"
                size="s"
                aria-label="Cancel file transfers"
                onclick={() => transfers.cancel()}>Cancel</Button
            >
        {:else if failures.filter((job) => job.retryable).length > 1}
            <Button
                variant="text"
                size="s"
                disabled={retryDisabled}
                onclick={() => {
                    void transfers.retry();
                }}>Retry all</Button
            >
        {/if}
    {/snippet}
    {#each orderedJobs as job (job)}
        <TransferStatusRow
            {job}
            action={transfers.action}
            {retryDisabled}
            onretry={() => {
                void transfers.retry([job]);
            }}
        />
    {/each}
</StatusPanel>
