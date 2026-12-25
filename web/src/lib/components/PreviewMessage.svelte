<script lang="ts">
    import type { Component, Snippet } from 'svelte';

    interface Props {
        icon: Component;
        title: string;
        text?: string;
        alert?: boolean;
        children: Snippet;
    }

    let { icon: Icon, title, text = '', alert = false, children }: Props = $props();
</script>

<div
    class="flex max-w-105 flex-col items-center gap-2 px-6 text-center"
    role={alert ? 'alert' : undefined}
>
    <Icon aria-hidden="true" class="size-12 text-muted" />
    <h3 class="m-0 text-base font-medium">{title}</h3>
    {#if text}<p class="m-0 text-sm text-muted">{text}</p>{/if}
    <div class="mt-2 flex flex-wrap justify-center gap-2">{@render children()}</div>
</div>
