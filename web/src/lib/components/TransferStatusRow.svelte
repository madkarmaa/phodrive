<script lang="ts">
    import prettyBytes from 'pretty-bytes';
    import { fileBytes } from '@madkarmaa/phodrive-core/files';
    import { FileActionKind, UploadJobStatus } from '@madkarmaa/phodrive-core/models';
    import { TRANSFER_COPY, type TransferJob } from '#browser/drive/transfers.svelte';
    import ChunkProgress from '#components/ChunkProgress.svelte';
    import StatusRow from '#components/StatusRow.svelte';
    import { plural } from '#lib/text';

    interface Props {
        job: TransferJob;
        action: FileActionKind;
        retryDisabled: boolean;
        onretry: () => void;
    }

    let { job, action, retryDisabled, onretry }: Props = $props();

    const total = $derived(fileBytes(job.file));
    const downloading = $derived(
        action === FileActionKind.Download && job.status === UploadJobStatus.Active
    );
    const detail = $derived.by(() => {
        const { verb, target, past } = TRANSFER_COPY[action];
        if (job.status === UploadJobStatus.Queued) return 'Waiting…';
        if (job.status === UploadJobStatus.Error) return job.message;
        if (job.status === UploadJobStatus.Complete) return past[0].toUpperCase() + past.slice(1);
        if (job.retryAt !== null) return 'Waiting for Google Photos…';
        if (downloading) return `${verb}… ${prettyBytes(job.loaded)} of ${prettyBytes(total)}`;

        return `${verb} ${plural(job.file.chunks.length, 'chunk')}${target}…`;
    });
</script>

<StatusRow
    name={job.file.name}
    status={job.status}
    {detail}
    percent={downloading && total ? Math.round((job.loaded / total) * 100) : null}
    {retryDisabled}
    onretry={job.retryable ? onretry : undefined}
>
    {#if downloading}<ChunkProgress file={job.file} loaded={job.loaded} />{/if}
</StatusRow>
