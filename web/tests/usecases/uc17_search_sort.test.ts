import { expect, test } from 'vitest';
import { FileSort } from '@madkarmaa/phodrive-core/models';
import {
    filterFiles,
    fileType,
    groupChunks,
    sortFiles,
    type FileGroup,
    type UploadedChunk
} from '@madkarmaa/phodrive-core/files';
import { DriveLibrary } from '#browser/drive/library.svelte';

function file(name: string, at: number): FileGroup {
    return {
        name,
        folder: '',
        at,
        email: 'test@example.com',
        fileHash: name,
        fileId: name,
        chunkCount: null,
        chunks: [],
        complete: false
    };
}

function chunk(
    fileHash: string,
    chunkIndex: number,
    values: Partial<UploadedChunk> = {}
): UploadedChunk {
    return {
        fileHash,
        fileId: fileHash,
        chunkIndex,
        isLast: false,
        size: 1,
        at: 100,
        mediaKey: `${fileHash}-${chunkIndex}`,
        sha1: '0'.repeat(40),
        email: 'test@example.com',
        ...values
    };
}

test('all sort orders handle case, Unicode and long names without mutating files', () => {
    const files = [
        file('z'.repeat(240) + '.zip', 10),
        file('Éclair.jpg', 30),
        file('alpha.txt', 10),
        file('Äther.png', 20)
    ];
    const originalNames = files.map(({ name }) => name);

    expect(sortFiles(files, FileSort.NameAscending).map(({ name }) => name)).toEqual(
        [...originalNames].sort((a, b) => a.localeCompare(b))
    );
    expect(sortFiles(files, FileSort.NameDescending).map(({ name }) => name)).toEqual(
        [...originalNames].sort((a, b) => b.localeCompare(a))
    );
    expect(sortFiles(files, FileSort.ModifiedAscending).map(({ name }) => name)).toEqual([
        'alpha.txt',
        'z'.repeat(240) + '.zip',
        'Äther.png',
        'Éclair.jpg'
    ]);
    expect(sortFiles(files, FileSort.ModifiedDescending).map(({ name }) => name)).toEqual([
        'Éclair.jpg',
        'Äther.png',
        'alpha.txt',
        'z'.repeat(240) + '.zip'
    ]);
    expect(files.map(({ name }) => name)).toEqual(originalNames);
});

test('search and filters match names case-insensitively and handle empty results', () => {
    const files = [
        file('Éclair Summer.PNG', Date.now()),
        file('notes.txt', Date.now() - 3 * 86_400_000)
    ];
    const search = (term: string, type: string, days: string) =>
        filterFiles(files, term, type, days);

    expect(search('summer', '', '')).toHaveLength(1);
    expect(search('ÉCLAIR', 'PNG', '')).toHaveLength(1);
    expect(search('', 'TXT', '')).toHaveLength(1);
    expect(search('', '', '1')).toHaveLength(1);
    expect(search('no such file', '', '')).toEqual([]);
});

test('grouped file becomes searchable and typed when its naming chunk arrives late', () => {
    const laterChunk = chunk('a'.repeat(64), 1);
    const beforeName = groupChunks([laterChunk]);
    expect(beforeName[0]?.name).toBe(`File ${'a'.repeat(12)}`);

    const afterName = groupChunks([
        laterChunk,
        chunk('a'.repeat(64), 0, { originalName: 'Late Photo.jpg', at: 101 })
    ]);
    expect(afterName[0]?.name).toBe('Late Photo.jpg');
    expect(
        afterName.filter(({ name }) => name.toLocaleLowerCase().includes('late photo'))
    ).toHaveLength(1);
    expect(fileType(afterName[0]?.name ?? '')).toBe('JPG');
});

test('UC17 file types never collide with the empty all-types filter', () => {
    expect(fileType('archive.tar.gz')).toBe('GZ');
    expect(fileType('notes')).toBe('FILE');
    expect(fileType('photo.')).toBe('FILE');
    expect(fileType('backup.verylongextension')).toBe('VERYL');
});

test('folder browsing scopes files while filtering searches the loaded library', () => {
    const library = new DriveLibrary(
        () => null,
        () => false,
        () => FileSort.NameAscending,
        () => {}
    );
    library.chunks = [
        chunk('1'.repeat(64), 0, { originalName: 'root.txt', at: 1, isLast: true }),
        chunk('2'.repeat(64), 0, {
            originalName: 'inside.txt',
            folder: 'Projects',
            at: 2,
            isLast: true
        }),
        chunk('3'.repeat(64), 0, {
            originalName: 'deep.ts',
            folder: 'Projects/2026',
            at: 3,
            isLast: true
        })
    ];
    library.folder = 'Projects';

    expect(library.visibleFiles.map((item) => item.name)).toEqual(['inside.txt']);
    expect(library.folders).toEqual([
        { path: 'Projects/2026', name: '2026', files: 1, subfolders: 0 }
    ]);

    library.searchTerm = 'deep';
    expect(library.visibleFiles.map((item) => item.name)).toEqual(['deep.ts']);
    expect(library.folders).toEqual([]);
});
