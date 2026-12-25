import { afterEach, expect, test, vi } from 'vitest';
import { FileSort } from '@madkarmaa/phodrive-core/models';
import type { UploadedChunk } from '@madkarmaa/phodrive-core/files';
import { DriveFolderLocations } from '#browser/drive/folder-locations.svelte';
import { DriveLibrary } from '#browser/drive/library.svelte';

afterEach(() => vi.unstubAllGlobals());

const ACCOUNT = { id: 'account', email: 'owner@example.com' };

function driveWith(...folders: (string | [folder: string, options: Partial<UploadedChunk>])[]) {
    const context = { kind: 'account', account: ACCOUNT } as const;
    const feedback = vi.fn();
    const library = new DriveLibrary(
        () => context,
        () => false,
        () => FileSort.NameAscending,
        vi.fn()
    );
    library.appendChunks(
        folders.map((entry, index) => {
            const [folder, options] = typeof entry === 'string' ? [entry, {}] : entry;

            return {
                accountId: ACCOUNT.id,
                email: ACCOUNT.email,
                fileId: `${index}`.repeat(64),
                fileHash: 'f'.repeat(64),
                mediaKey: `key-${index}`,
                sha1: 'f'.repeat(40),
                chunkIndex: 0,
                isLast: true,
                originalName: `${index}.bin`,
                ...(folder ? { folder } : {}),
                size: 4,
                at: 1,
                ...options
            };
        })
    );
    const locations = new DriveFolderLocations(
        library,
        () => false,
        () => context,
        feedback
    );
    const fetch = vi.fn(async (_path: string, _init: RequestInit) =>
        Response.json({ updated: true })
    );
    vi.stubGlobal('fetch', fetch);
    const sent = () => fetch.mock.calls.map(([, init]) => JSON.parse(String(init.body)));

    return { library, locations, feedback, fetch, sent };
}

test('a rename moves the whole folder, in Trash too, once the server has saved it', async () => {
    const { library, locations, fetch, sent } = driveWith(
        'Trip',
        'Trip/Day 1',
        'Trips',
        ['Old', { displayFolder: 'Trip' }],
        ['Trip', { trashed: true }]
    );
    fetch.mockResolvedValueOnce(Response.json({ error: 'Try again' }, { status: 503 }));

    locations.startRename('Trip');
    await locations.rename('Tour');
    expect(locations.error).toBe('Try again');
    expect(locations.isRenaming('Trip')).toBe(true);
    expect(library.files[0].folder).toBe('Trip');

    await locations.rename('Tour');
    expect(locations.isRenaming('Trip')).toBe(false);
    expect(library.files.map((file) => file.folder)).toEqual([
        'Tour',
        'Tour/Day 1',
        'Trips',
        'Tour'
    ]);
    expect(library.trashFiles[0].folder).toBe('Tour');
    expect(sent()[1]).toEqual({
        context: { kind: 'account', id: ACCOUNT.id },
        from: 'Trip',
        to: 'Tour'
    });
});

test('a rename keeps the parent folder, and an unchanged name saves nothing', async () => {
    const { library, locations, fetch, sent } = driveWith('Photos/Photos');
    library.openFolder('Photos');

    locations.startRename('Photos/Photos');
    await locations.rename('Photos');
    expect(fetch).not.toHaveBeenCalled();
    expect(locations.isRenaming('Photos/Photos')).toBe(false);

    locations.startRename('Photos/Photos');
    await locations.rename('2026');
    expect(sent()[0]).toMatchObject({ from: 'Photos/Photos', to: 'Photos/2026' });
    expect(library.folders.map((folder) => folder.path)).toEqual(['Photos/2026']);
});

test('a folder moves into the open folder or a new one there', async () => {
    const { library, locations, feedback } = driveWith('Trip/Day 1', 'Archive');
    locations.startMove('Trip');
    expect(locations.movesHere).toBe(false);
    library.openFolder('Trip');
    expect(locations.movesHere).toBe(false);
    library.openFolder('Archive');
    expect(locations.movesHere).toBe(true);

    await locations.move();
    expect(locations.moving).toBe(false);
    expect(library.files[0].folder).toBe('Archive/Trip/Day 1');
    expect(feedback).toHaveBeenLastCalledWith('Moved folder Trip to Archive.');

    locations.startMove('Archive/Trip');
    await locations.move('2026');
    expect(library.files[0].folder).toBe('Archive/2026/Trip/Day 1');
    expect(library.folder).toBe('Archive/2026');
});

test('moves that would mix or lose folders are refused before anything is sent', async () => {
    const { library, locations, fetch } = driveWith('Trip/Trip', 'Tour', 'Archive/Trip/Day 1');

    locations.startRename('Trip');
    await locations.rename('Tour');
    expect(locations.error).toBe('A folder named Tour already exists there.');
    await locations.rename(' Tour ');
    expect(locations.error).toBe('A folder named Tour already exists there.');
    for (const name of ['Tour/Trip', '..', '  ']) {
        await locations.rename(name);
        expect(locations.error).toBe('Enter a valid folder name.');
    }

    locations.startMove('Trip');
    library.openFolder('Archive');
    await locations.move();
    expect(locations.error).toBe('A folder named Trip already exists there.');
    library.openFolder('Trip/Trip');
    await locations.move('Deeper');
    expect(locations.error).toBe('A folder cannot be moved into itself.');
    expect(fetch).not.toHaveBeenCalled();

    // The folder that seems to be in the way is the one that moves out of it.
    locations.startMove('Trip/Trip');
    library.openFolder('');
    await locations.move();
    expect(library.files[0].folder).toBe('Trip');
});
