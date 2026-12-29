<script lang="ts">
    import type { FileGroup } from '@madkarmaa/phodrive-core/files';

    /** One segment per stored chunk, sized by its bytes and filled as the download goes on. */
    let { file, loaded }: { file: FileGroup; loaded: number } = $props();

    const segments = $derived.by(() => {
        let start = 0;

        return file.chunks
            .toSorted((first, second) => first.chunkIndex - second.chunkIndex)
            .map(({ mediaKey, size }) => {
                const filled = size ? Math.min(1, Math.max(0, (loaded - start) / size)) : 1;
                start += size;

                return { mediaKey, size, filled };
            });
    });
</script>

<div class="mt-1 flex h-1 gap-0.5" aria-hidden="true">
    {#each segments as { mediaKey, size, filled } (mediaKey)}
        <span
            class="min-w-0.5 basis-0 overflow-hidden rounded-full bg-border"
            style:flex-grow={size || 1}
        >
            <span class="block h-full bg-primary" style:width={`${filled * 100}%`}></span>
        </span>
    {/each}
</div>
