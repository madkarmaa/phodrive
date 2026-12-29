<script lang="ts">
    import { UploadJobStatus, UploadPhase, UploadStatus } from '@madkarmaa/phodrive-core/models';
    import type { UploadJob } from '#browser/files';
    import { uploadWarningMessage } from '#browser/drive/upload-warning';
    import StatusRow from '#components/StatusRow.svelte';

    interface Props {
        job: UploadJob;
        retryDisabled: boolean;
        onretry: () => void;
    }

    let { job, retryDisabled, onretry }: Props = $props();

    const progress = $derived(job.progress);
    const processed = $derived(
        progress.completed + (progress.phase === UploadPhase.Uploading ? progress.reused : 0)
    );
    const percent = $derived(progress.total ? Math.round((processed / progress.total) * 100) : 0);
    const indeterminate = $derived(progress.phase === UploadPhase.Receiving || !progress.total);
    const detail = $derived.by(() => {
        if (job.status === UploadJobStatus.Queued) return 'Waiting…';
        if (job.status === UploadJobStatus.Error) return job.message;
        if (job.status === UploadJobStatus.Complete) {
            const warning = uploadWarningMessage(job.result?.warnings);
            if (warning) return warning;

            return job.result?.status === UploadStatus.AlreadyExists
                ? 'Already in Google Photos'
                : 'Uploaded successfully';
        }
        if (job.retryAt !== null) return 'Waiting for Google Photos…';
        if (progress.phase === UploadPhase.Receiving) return 'Sending files to server…';
        if (progress.phase === UploadPhase.Preparing) return `Preparing file… ${percent}%`;
        if (processed === progress.total) return 'Finishing upload…';

        return `Uploading… ${percent}%`;
    });
</script>

<StatusRow
    name={job.name}
    status={job.status}
    {detail}
    percent={indeterminate ? null : percent}
    {retryDisabled}
    onretry={job.retryable === false ? undefined : onretry}
/>
