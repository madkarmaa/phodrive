import { render } from 'svelte/server';
import { expect, test, vi } from 'vitest';
import { FileLayout, FileSort } from '@madkarmaa/phodrive-core/models';
import { DriveFolderLocations } from '#browser/drive/folder-locations.svelte';
import { DriveLibrary } from '#browser/drive/library.svelte';
import FileGrid from '#components/FileGrid.svelte';

const library = new DriveLibrary(
    () => null,
    () => false,
    () => FileSort.ModifiedDescending,
    () => {}
);
const folderLocations = new DriveFolderLocations(
    library,
    () => false,
    () => null,
    () => {}
);

function folderTile(onsharefolder?: (path: string) => void, moving = false) {
    return render(FileGrid, {
        props: {
            files: [],
            folders: [{ path: 'Trips', name: 'Trips', files: 1, subfolders: 0 }],
            layout: FileLayout.List,
            sort: FileSort.ModifiedDescending,
            loading: false,
            loadFailed: false,
            filtered: false,
            hasFiles: true,
            hasMore: false,
            disabled: false,
            action: null,
            folderLocations,
            moving,
            onfolderrenamed: () => {},
            ondownload: () => {},
            ondelete: () => {},
            onmore: () => {},
            ...(onsharefolder ? { onsharefolder } : {})
        }
    }).body;
}

test('a folder tile offers Share only when sharing is available', () => {
    const shared = folderTile(vi.fn());
    for (const label of ['Rename', 'Move…', 'Share']) expect(shared).toContain(label);
    expect(folderTile()).toContain('Rename');
    expect(folderTile()).not.toContain('Share');
});

test('a folder has no actions while a destination is picked', () => {
    expect(folderTile(vi.fn(), true)).toContain('Open folder Trips');
    expect(folderTile(vi.fn(), true)).not.toContain('Rename');
});
