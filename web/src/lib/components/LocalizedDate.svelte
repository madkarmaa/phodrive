<script lang="ts" module>
    import { browser } from '$app/env';
    import { createSubscriber } from 'svelte/reactivity';

    let sharedFormatter = new Intl.DateTimeFormat(browser ? navigator.languages : undefined);

    const subscribeLanguage = createSubscriber((update) => {
        if (!browser) return;

        const onLanguageChange = () => {
            sharedFormatter = new Intl.DateTimeFormat(navigator.languages);
            update();
        };
        window.addEventListener('languagechange', onLanguageChange);

        return () => window.removeEventListener('languagechange', onLanguageChange);
    });

    function dateFormatter(): Intl.DateTimeFormat {
        subscribeLanguage();

        return sharedFormatter;
    }
</script>

<script lang="ts">
    interface Props {
        timestamp: number;
    }

    let { timestamp }: Props = $props();
    const date = $derived(new Date(timestamp));
    const validDate = $derived(Number.isFinite(date.getTime()));
</script>

<time datetime={validDate ? date.toISOString() : undefined}>
    {validDate ? dateFormatter().format(date) : 'Invalid date'}
</time>
