<script lang="ts">
    import {
        AppView,
        type PreferencesDefaults,
        type ProcessingMode
    } from '@madkarmaa/phodrive-core/models';
    import { onMount, untrack } from 'svelte';
    import { DriveController } from '#browser/drive/index.svelte';
    import { DriveShareController } from '#browser/drive/share.svelte';
    import AppHeader from '#components/AppHeader.svelte';
    import AccountMenu from '#components/AccountMenu.svelte';
    import ConfirmDialog from '#components/ConfirmDialog.svelte';
    import UploadSidebar from '#components/UploadSidebar.svelte';
    import TransferPanel from '#components/TransferPanel.svelte';
    import UploadPanel from '#components/UploadPanel.svelte';
    import FilesView from '#components/FilesView.svelte';
    import TrashView from '#components/TrashView.svelte';
    import SharesPanel from '#components/SharesPanel.svelte';
    import ShareDialog from '#components/ShareDialog.svelte';
    import SettingsPanel from '#components/SettingsPanel.svelte';
    import ErrorFeedback from '#components/ErrorFeedback.svelte';
    import FileDrop from '#components/FileDrop.svelte';

    interface Props {
        email: string;
        preferencesDefaults: PreferencesDefaults;
        processing: ProcessingMode;
        sharingEnabled: boolean;
    }

    let { email, preferencesDefaults, processing, sharingEnabled }: Props = $props();

    const drive = new DriveController(
        untrack(() => email),
        untrack(() => preferencesDefaults),
        untrack(() => processing)
    );
    const sharing = new DriveShareController(
        () => drive.context.current,
        () => drive.working,
        (message) => {
            drive.feedbackMessage = message;
        }
    );
    const actionsDisabled = $derived(drive.working);
    const uploadDisabled = $derived(
        actionsDisabled || drive.library.loading || !drive.context.canUpload
    );
    const contextDisabled = $derived(
        actionsDisabled || drive.context.loading || drive.account.replacingToken
    );
    let view = $state<AppView>(AppView.Files);
    let navigationOpen = $state(false);
    let accountButton = $state<HTMLElement>();

    onMount(() => {
        drive.initialize();
        void drive.loadDrive();

        return () => drive.library.dispose();
    });

    function upload(files: File[]) {
        void drive.upload(files);
    }
</script>

{#if !drive.ready || view !== AppView.Files}
    <FileDrop disabled={true} onupload={upload} />
{/if}

<div
    class="grid min-h-screen grid-cols-[256px_minmax(0,1fr)] grid-rows-[64px_minmax(calc(100vh-64px),auto)] max-[800px]:grid-cols-1 max-[800px]:grid-rows-[72px_minmax(calc(100vh-72px),auto)]"
>
    <ConfirmDialog
        bind:open={drive.deletion.open}
        targets={drive.deletion.targets}
        permanent={drive.deletion.permanent}
        onconfirm={() => drive.deletion.confirm()}
    />

    <ShareDialog
        open={sharing.target !== null}
        kind={sharing.target?.kind ?? null}
        targetName={sharing.target?.name ?? ''}
        busy={sharing.busy}
        error={sharing.error}
        result={sharing.result}
        oncreate={(name) => {
            void sharing.create(name);
        }}
        onclose={() => sharing.close()}
        oncopy={(share) => {
            void sharing.shares.copy(share);
        }}
    />

    <AppHeader
        bind:search={drive.library.searchTerm}
        email={drive.email}
        theme={drive.settings.themeMode}
        menuOpen={drive.accountMenuOpen}
        {navigationOpen}
        onnavigation={() => (navigationOpen = true)}
        refreshing={drive.library.loading}
        refreshDisabled={actionsDisabled || drive.library.loading || drive.context.loading}
        onrefresh={() => {
            void drive.library.refresh();
        }}
        ontheme={(mode) => drive.settings.chooseTheme(mode)}
        bind:accountButton
    />

    {#if !drive.preview.file}
        <ErrorFeedback bind:message={drive.feedbackMessage} />
    {/if}

    <AccountMenu
        bind:open={drive.accountMenuOpen}
        anchor={accountButton}
        email={drive.email}
        disabled={actionsDisabled}
        signingOut={drive.account.signingOut}
        onsignout={() => {
            void drive.account.signOut();
        }}
    />

    <UploadSidebar
        bind:open={navigationOpen}
        disabled={uploadDisabled}
        {contextDisabled}
        {view}
        context={drive.context}
        oncontextchange={(selection) => {
            void drive.selectContext(selection);
        }}
        onnavigate={(nextView) => (view = nextView)}
        onupload={upload}
    />

    <main
        class="mr-4 mb-5 flex min-w-0 flex-col rounded-[22px] bg-panel px-7 pt-6.5 pb-12 text-text max-[800px]:mx-2 max-[800px]:mb-2 max-[800px]:px-4.5 max-[800px]:pt-5.5 max-[800px]:pb-[calc(96px+env(safe-area-inset-bottom,0px))]"
    >
        {#if drive.ready && view === AppView.Settings}
            <SettingsPanel
                processing={drive.processing}
                disabled={actionsDisabled}
                replacingToken={drive.account.replacingToken}
                onreplacetoken={(accountId, token) => drive.account.replaceToken(accountId, token)}
                onresourceschange={() => {
                    void drive.reloadContext();
                }}
                defaults={preferencesDefaults}
                refreshIntervalSeconds={drive.settings.refreshIntervalSeconds}
                concurrentWorkers={drive.settings.concurrentWorkers}
                theme={drive.settings.themeMode}
                onrefreshinterval={(seconds) => drive.settings.chooseRefreshInterval(seconds)}
                onworkers={(workers) => drive.settings.chooseConcurrentWorkers(workers)}
                onresetrefreshinterval={() => drive.settings.resetRefreshInterval()}
                onresetworkers={() => drive.settings.resetConcurrentWorkers()}
            />
        {:else if drive.ready && view === AppView.Trash}
            <TrashView {drive} working={actionsDisabled} />
        {:else if drive.ready && view === AppView.Shares}
            <SharesPanel
                shares={sharing.shares}
                disabled={actionsDisabled}
                enabled={sharingEnabled}
            />
        {:else if drive.ready}
            <FilesView
                {drive}
                share={sharingEnabled ? sharing : null}
                working={actionsDisabled}
                {uploadDisabled}
                onupload={upload}
            />
        {/if}
    </main>
</div>

<TransferPanel
    transfers={drive.transfers}
    retryDisabled={actionsDisabled || drive.library.loading || drive.context.loading}
/>

<UploadPanel
    bind:open={drive.uploadPanelOpen}
    busy={drive.busy}
    jobs={drive.uploadJobs}
    retryDisabled={actionsDisabled || drive.library.loading}
    onretry={(id) => {
        void drive.retryUpload(id);
    }}
    oncancel={() => drive.cancelUploads()}
/>
