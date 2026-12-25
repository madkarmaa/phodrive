import { tick } from 'svelte';

/** Move keyboard focus here when the control that held it has been removed. */
export async function focusIfLost(element: HTMLElement | undefined) {
    await tick();
    if (document.activeElement === document.body) element?.focus();
}
