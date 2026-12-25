import type { FileGroup } from '@madkarmaa/phodrive-core/files';
import { FileActionKind } from '@madkarmaa/phodrive-core/models';
import { confirmedFile } from '#browser/drive/file-actions';
import type { DriveLibrary } from '#browser/drive/library.svelte';

/** Asks before deleting, and deletes only files that are still what the user confirmed. */
export class DriveDeletion {
    open = $state(false);
    targets = $state<readonly FileGroup[]>([]);
    permanent = $state(false);

    constructor(
        private readonly library: DriveLibrary,
        private readonly busy: () => boolean,
        private readonly run: (files: readonly FileGroup[], action: FileActionKind) => void,
        private readonly feedback: (message: string) => void
    ) {}

    request(targets: readonly FileGroup[], permanent = false) {
        this.permanent = permanent;
        this.targets = targets;
        this.open = true;
    }

    confirm() {
        const { targets, permanent } = this;
        this.open = false;
        this.targets = [];
        if (!targets.length) return;
        if (this.busy()) {
            this.feedback('Files are refreshing. Try again in a moment.');

            return;
        }

        const current = targets.flatMap(
            (file) => confirmedFile(this.library, file, permanent) ?? []
        );
        if (current.length !== targets.length) {
            this.feedback('The file changed. Review its current chunks before continuing.');

            return;
        }

        this.run(current, permanent ? FileActionKind.DeleteForever : FileActionKind.Delete);
    }
}
