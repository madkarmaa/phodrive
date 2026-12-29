import type { DownloadControls } from '@madkarmaa/phodrive-core/browser/download';
import type { ApplicationError } from '@madkarmaa/phodrive-core/errors';
import { FileActionKind, type ProcessingMode } from '@madkarmaa/phodrive-core/models';
import { fileKey, type FileGroup } from '@madkarmaa/phodrive-core/files';
import type { AsyncResult } from 'results-ts';
import { unchangedFile } from '#browser/drive/chunks';
import { deleteForeverFile, downloadAndSave, restoreFile, trashFile } from '#browser/drive/actions';
import type { DriveLibrary } from '#browser/drive/library.svelte';

export type FileActionContext = {
    library: DriveLibrary;
    processing: ProcessingMode;
};

/** The freshly loaded group matching a confirmation target, or null if it changed. */
export function confirmedFile(
    library: DriveLibrary,
    item: FileGroup,
    permanent: boolean
): FileGroup | null {
    const source = permanent ? library.trashFiles : library.files;
    const current = source.find((file) => fileKey(file) === fileKey(item));

    return unchangedFile(current, item) ? current : null;
}

/** Run one file action. The signal cancels it, and only downloads report progress. */
export function runFileAction(
    item: FileGroup,
    action: FileActionKind,
    { library, processing }: FileActionContext,
    controls: DownloadControls = {}
): AsyncResult<void, ApplicationError> {
    switch (action) {
        case FileActionKind.Download:
            return downloadAndSave(item, processing, controls);
        case FileActionKind.Restore:
            return restoreFile(library, item, controls.signal);
        case FileActionKind.DeleteForever:
            return deleteForeverFile(library, item, controls.signal);
        case FileActionKind.Delete:
            return trashFile(library, item, controls.signal);
    }
}
