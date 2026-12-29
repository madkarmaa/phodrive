import { afterAll, afterEach, beforeEach, expect, test, vi } from 'vitest';
import { FileActionKind, UploadJobStatus, type RemoteBmp } from '@madkarmaa/phodrive-core/models';
import { DriveController } from '#browser/drive/index.svelte';
import { useAccount } from '../helpers/drive';

const { storage } = await vi.hoisted(async () => {
    const { stubBrowser } = await import('../helpers/browser');

    return stubBrowser();
});

vi.mock('esm-env', () => ({ BROWSER: true, DEV: true }));
vi.mock('#browser/drive/refresh.svelte', () => ({ useAutomaticRefresh: vi.fn() }));

const ACCOUNT = { id: 'account-owner', email: 'owner@example.com' };

type Body = { action: FileActionKind; name: string; chunks: RemoteBmp[] };

/** A two-chunk file; its key fills the identifiers. */
function file(key: string, trashed = false): RemoteBmp[] {
    return [0, 1].map((chunkIndex) => ({
        accountId: ACCOUNT.id,
        fileHash: key.repeat(64),
        fileId: key.repeat(64),
        chunkIndex,
        isLast: chunkIndex === 1,
        ...(chunkIndex === 0 ? { originalName: `${key}.bin` } : {}),
        size: 5,
        at: 1,
        mediaKey: `${key}${chunkIndex}`,
        sha1: `${chunkIndex}`.repeat(40),
        ...(trashed ? { trashed } : {})
    }));
}

function driveWith(...files: RemoteBmp[][]): DriveController {
    const drive = new DriveController(ACCOUNT.email);
    drive.initialize();
    useAccount(drive, ACCOUNT);
    drive.context.loading = false;
    drive.library.chunks = files.flat().map((chunk) => ({ ...chunk, email: ACCOUNT.email }));

    return drive;
}

/** Answer each request with `respond`, or apply every chunk when it returns nothing. */
function mockActions(respond: (body: Body, call: number) => object | undefined = () => undefined) {
    const bodies: Body[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
        const body = JSON.parse(String(init?.body)) as Body;
        bodies.push(body);

        return Response.json(respond(body, bodies.length) ?? { applied: body.chunks });
    });

    return bodies;
}

const settled = (drive: DriveController) =>
    vi.waitFor(() => expect(drive.transfers.running).toBe(false));

beforeEach(() => storage.clear());
afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
});
afterAll(() => vi.unstubAllGlobals());

test('a partly failed bulk delete keeps going and retries only the chunks that are left', async () => {
    const drive = driveWith(file('a'), file('b'), file('c'));
    const bodies = mockActions((body, call) =>
        call === 1 ? { applied: body.chunks.slice(0, 1), error: 'Not confirmed.' } : undefined
    );
    drive.locations.selectAll(drive.library.files, true);

    drive.deletion.request(drive.locations.selected);
    expect(bodies).toHaveLength(0);
    drive.deletion.confirm();
    expect(drive.working).toBe(true);
    await settled(drive);

    expect(drive.locations.selected).toEqual([]);
    expect(drive.transfers.jobs.map((job) => job.status)).toEqual([
        UploadJobStatus.Error,
        UploadJobStatus.Complete,
        UploadJobStatus.Complete
    ]);
    expect(drive.transfers.jobs[0].message).toBe('1 of 2 chunks moved to Trash. Not confirmed.');

    await drive.transfers.retry();
    expect(bodies).toHaveLength(4);
    expect(bodies[3].chunks.map((chunk) => chunk.mediaKey)).toEqual(['a1']);
    expect(drive.library.files).toEqual([]);
    expect(drive.library.trashFiles).toHaveLength(3);
});

test('a limited account waits for the delay Google gives, then continues', async () => {
    vi.useFakeTimers();
    const drive = driveWith(file('a'), file('b'));
    const bodies = mockActions((_body, call) =>
        call === 1 ? { applied: [], error: 'Limited.', retryAfterSeconds: 60 } : undefined
    );

    const running = drive.transfers.start(drive.library.files, FileActionKind.Delete);
    await vi.advanceTimersByTimeAsync(59_000);
    expect(drive.transfers.jobs[0].retryAt).not.toBeNull();
    expect(bodies).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(1_000);
    await running;
    expect(bodies.map((body) => body.name)).toEqual(['a.bin', 'a.bin', 'b.bin']);
    expect(drive.library.files).toEqual([]);
});

test('cancelling stops the queue and reads the library back', async () => {
    const drive = driveWith(file('a'), file('b'));
    const refresh = vi.spyOn(drive.library, 'refresh').mockResolvedValue();
    const bodies = mockActions(() => ({ applied: [], error: 'Limited.', retryAfterSeconds: 60 }));

    const running = drive.transfers.start(drive.library.files, FileActionKind.Delete);
    await vi.waitFor(() => expect(drive.transfers.jobs[0].retryAt).not.toBeNull());
    drive.transfers.cancel();
    await running;

    expect(bodies).toHaveLength(1);
    expect(drive.transfers.jobs.map((job) => job.message)).toEqual(['Cancelled.', 'Cancelled.']);
    expect(drive.working).toBe(false);
    expect(refresh).toHaveBeenCalledOnce();
});

test('a cancelled permanent delete needs a new confirmation to continue', async () => {
    const drive = driveWith(file('a', true), file('b', true));
    vi.spyOn(drive.library, 'refresh').mockResolvedValue();
    const bodies = mockActions(() => ({ applied: [], error: 'Limited.', retryAfterSeconds: 60 }));

    const running = drive.transfers.start(drive.library.trashFiles, FileActionKind.DeleteForever);
    await vi.waitFor(() => expect(drive.transfers.jobs[0].retryAt).not.toBeNull());
    drive.transfers.cancel();
    await running;
    await drive.transfers.retry();

    expect(bodies).toHaveLength(1);
    expect(drive.library.trashFiles).toHaveLength(2);
});

test('work that Google applied counts as done, even when the answer was an error', async () => {
    const drive = driveWith(file('a'));
    mockActions((body) => ({ applied: body.chunks, error: 'Cleanup failed.' }));

    await drive.transfers.start(drive.library.files, FileActionKind.Delete);

    expect(drive.transfers.jobs[0].status).toBe(UploadJobStatus.Complete);
});

test('a search hides files from the Trash selection, and a deleted file leaves it', async () => {
    const drive = driveWith(file('a', true), file('b', true));
    mockActions();
    drive.trashSelection.selectAll(drive.library.trashFiles, true);
    drive.library.searchTerm = 'a.bin';
    expect(drive.trashSelection.selected.map((item) => item.name)).toEqual(['a.bin']);

    drive.library.searchTerm = '';
    await drive.actOnFile(drive.library.trashFiles[0], FileActionKind.Restore);
    await drive.actOnFile(drive.library.files[0], FileActionKind.Delete);
    expect(drive.library.trashFiles).toHaveLength(2);
    expect(drive.trashSelection.selected.map((item) => item.name)).toEqual(['b.bin']);
});

test('Trash has its own selection, and permanent deletion needs unchanged files', async () => {
    const drive = driveWith(file('a'), file('b', true), file('c', true));
    const bodies = mockActions();
    drive.trashSelection.selectAll(drive.library.trashFiles, true);
    expect(drive.trashSelection.selected.map((item) => item.name)).toEqual(['b.bin', 'c.bin']);
    expect(drive.locations.selected).toEqual([]);

    const [target, other] = drive.trashSelection.selected;
    drive.deletion.request([target, other], true);
    drive.library.removeChunk(target, target.chunks[1]);
    drive.deletion.confirm();
    expect(bodies).toHaveLength(0);
    expect(drive.feedbackMessage).toContain('The file changed');

    drive.actOnFiles(drive.trashSelection.selected, FileActionKind.Restore);
    await settled(drive);
    expect(bodies.map((body) => body.action)).toEqual(['restore', 'restore']);
    expect(drive.library.trashFiles).toEqual([]);
});

test('an incomplete file is reported and cannot be retried, and the rest still downloads', async () => {
    const drive = driveWith(file('a').slice(0, 1), file('b'));
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));

    await drive.transfers.start(drive.library.files, FileActionKind.Download);

    expect(drive.transfers.jobs.map((job) => [job.message, job.retryable])).toEqual([
        ['Load the remaining chunks before downloading.', false],
        ['Download failed', true]
    ]);
});
