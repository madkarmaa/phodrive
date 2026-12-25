import { movedFolder } from '@madkarmaa/phodrive-core/files';
import {
    FileLocationsResponseSchema,
    FileNameSchema,
    FolderMoveRequestSchema
} from '@madkarmaa/phodrive-core/models';
import { apiJson } from '@madkarmaa/phodrive-core/browser/api';
import { schemaResult } from '@madkarmaa/phodrive-core/validation';
import type { DriveContext } from '#browser/drive/context.svelte';
import { folderExists } from '#browser/drive/folder-navigation';
import type { DriveLibrary } from '#browser/drive/library.svelte';

/** What the move bar needs, whether it moves files or a folder. */
export interface MoveControls {
    readonly moving: boolean;
    readonly moveLabel: string;
    readonly movesHere: boolean;
    readonly disabled: boolean;
    readonly saving: boolean;
    readonly error: string;
    move(newFolder?: string): Promise<void>;
    closeMove(): void;
}

const INVALID_NAME = 'Enter a valid folder name.';

export function folderName(path: string): string {
    return path.slice(path.lastIndexOf('/') + 1);
}

function inside(folder: string, name: string): string {
    return folder ? `${folder}/${name}` : name;
}

/** Rename one folder, or move it into the folder that the files view shows. */
export class DriveFolderLocations implements MoveControls {
    /** The folder being renamed or moved. */
    path = $state('');
    private mode = $state<'rename' | 'move' | null>(null);
    saving = $state(false);
    error = $state('');
    readonly moving = $derived(this.mode === 'move');
    readonly moveLabel = $derived(`Moving folder ${folderName(this.path)}`);
    readonly movesHere = $derived.by(() => {
        const target = inside(this.library.folder, folderName(this.path));

        return target !== this.path && movedFolder(this.library.folder, this.path, '') === null;
    });

    constructor(
        private readonly library: DriveLibrary,
        private readonly blocked: () => boolean,
        private readonly context: () => DriveContext | null,
        private readonly feedback: (message: string) => void
    ) {}

    get disabled() {
        return this.saving || this.blocked() || this.library.loading;
    }

    isRenaming(path: string) {
        return this.mode === 'rename' && this.path === path;
    }

    startRename(path: string) {
        this.start('rename', path);
    }

    startMove(path: string) {
        this.start('move', path);
    }

    close() {
        if (this.saving) return;
        this.mode = null;
        this.error = '';
    }

    closeRename() {
        if (this.mode === 'rename') this.close();
    }

    closeMove() {
        this.close();
    }

    async rename(newName: string) {
        const { path } = this;
        const name = newName.trim();
        if (this.mode !== 'rename') return;
        // A slash would move the folder instead.
        if (!FileNameSchema.safeParse(name).success) {
            this.error = INVALID_NAME;

            return;
        }
        if (name === folderName(path)) {
            this.close();

            return;
        }

        await this.save(path.slice(0, -folderName(path).length) + name);
    }

    /** Move the folder into the open folder, or into a new subfolder of it. */
    async move(newFolder = '') {
        if (!this.moving) return;

        const { path } = this;
        const parent = newFolder.trim()
            ? inside(this.library.folder, newFolder.trim())
            : this.library.folder;
        if (!(await this.save(inside(parent, folderName(path))))) return;

        // A new folder exists only once something is in it, so open it after the move.
        if (parent !== this.library.folder) this.library.openFolder(parent);
        if (!this.library.incomplete)
            this.feedback(
                `Moved folder ${folderName(path)} to ${folderName(parent) || 'My files'}.`
            );
    }

    private start(mode: 'rename' | 'move', path: string) {
        if (this.disabled) return;
        this.mode = mode;
        this.path = path;
        this.error = '';
    }

    private async save(to: string) {
        const from = this.path;
        const context = this.context();
        if (this.disabled || !context) return false;

        const request = FolderMoveRequestSchema.safeParse({
            context: {
                kind: context.kind,
                id: context.kind === 'account' ? context.account.id : context.group.id
            },
            from,
            to
        });
        if (!request.success) {
            this.error =
                movedFolder(to, from, '') === null
                    ? INVALID_NAME
                    : 'A folder cannot be moved into itself.';

            return false;
        }
        // The server checks this again for files that are not loaded.
        const others = this.library.files.filter(
            ({ folder }) => movedFolder(folder, from, to) === null
        );
        if (folderExists(others, to)) {
            this.error = `A folder named ${folderName(to)} already exists there.`;

            return false;
        }

        this.saving = true;
        this.error = '';
        try {
            const fallback = 'Could not move the folder.';
            const saved = await apiJson(
                '/api/folders',
                {
                    method: 'PATCH',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify(request.data)
                },
                fallback
            ).andThen((data) => schemaResult(FileLocationsResponseSchema, data, fallback));

            return saved.match({
                Ok: () => {
                    this.library.applyFolderMove(from, to);
                    this.mode = null;
                    if (this.library.incomplete)
                        this.feedback(
                            'Not all files are loaded. Any that Phodrive has not indexed yet stay in the old folder.'
                        );

                    return true;
                },
                Err: (error) => {
                    this.error = error.message;

                    return false;
                }
            });
        } finally {
            this.saving = false;
        }
    }
}
