<script lang="ts">
    import { Button } from 'noph-ui';
    import { onMount, untrack } from 'svelte';
    import { focusIfLost } from '#lib/focus';

    interface Props {
        label: string;
        value: string;
        saving: boolean;
        disabled: boolean;
        error: string;
        onsave: (name: string) => Promise<void>;
        oncancel: () => void;
    }

    let { label, value, saving, disabled, error, onsave, oncancel }: Props = $props();
    // A background refresh passes `value` again; it must not reset the text being typed.
    let name = $state(untrack(() => value));
    let field = $state<HTMLInputElement>();

    onMount(() => {
        field?.focus();
        field?.select();
    });

    async function submit(event: SubmitEvent) {
        event.preventDefault();
        await onsave(name);
        // Saving disables the field, which drops its focus; after a failure this form is still open.
        await focusIfLost(field);
    }
</script>

<form class="flex min-w-0 flex-1 flex-wrap items-center gap-1" onsubmit={submit}>
    <input
        type="text"
        class="min-h-8 min-w-0 flex-1 basis-24 rounded border border-primary bg-surface px-2 text-sm text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        aria-label={label}
        bind:this={field}
        bind:value={name}
        maxlength={255}
        disabled={saving}
        onkeydown={(event) => {
            if (event.key !== 'Escape') return;
            event.stopPropagation();
            oncancel();
        }}
    />
    <Button type="submit" variant="text" size="xs" disabled={disabled || !name.trim()}>Save</Button>
    <Button type="button" variant="text" size="xs" disabled={saving} onclick={oncancel}
        >Cancel</Button
    >
    {#if error}
        <span role="alert" class="basis-full text-xs text-error">{error}</span>
    {/if}
</form>
