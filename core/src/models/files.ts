import { z } from 'zod';
import { AccountRequestSchema } from './accounts';

export enum FileActionKind {
    Download = 'download',
    Delete = 'delete',
    Restore = 'restore',
    DeleteForever = 'delete-forever'
}

/**
 * Names become path segments and multipart filenames, so separators, controls, `.` and `..` are
 * unsafe.
 */
export const FileNameSchema = z
    .string()
    .min(1)
    .refine((name) => name !== '.' && name !== '..' && !/[\\/\r\n\0]/.test(name));

export const MAX_FOLDER_PATH_LENGTH = 512;
export const MAX_FOLDER_SEGMENT_LENGTH = 255;

/** A relative slash-separated folder path. Root is the empty string and is stored by omission. */
export const FolderPathSchema = z
    .string()
    .min(1)
    .max(MAX_FOLDER_PATH_LENGTH)
    .refine((path) =>
        path
            .split('/')
            .every(
                (segment) =>
                    segment.length > 0 &&
                    segment.length <= MAX_FOLDER_SEGMENT_LENGTH &&
                    segment !== '.' &&
                    segment !== '..' &&
                    !/[\\\r\n\0]/.test(segment)
            )
    );

export const FileSizeSchema = z.int().nonnegative();

export const Sha1HexSchema = z.string().regex(/^[a-f0-9]{40}$/);

export const Sha256HexSchema = z.string().regex(/^[a-f0-9]{64}$/);

const DisplayFolderSchema = z.union([z.literal(''), FolderPathSchema]);

const FileLocationEditSchema = z
    .object({
        fileId: Sha256HexSchema,
        mediaKey: z.string().min(1),
        name: FileNameSchema.max(255).optional(),
        folder: DisplayFolderSchema.optional()
    })
    .refine(({ name, folder }) => name !== undefined || folder !== undefined);

export const MAX_FILE_LOCATION_EDITS = 200;
export const FileLocationsResponseSchema = z.object({ updated: z.literal(true) });

export const FileLocationsRequestSchema = z.object({
    files: z
        .array(FileLocationEditSchema)
        .min(1)
        .max(MAX_FILE_LOCATION_EDITS)
        .refine((files) => new Set(files.map((file) => file.fileId)).size === files.length)
});

const GroupMoveFileSchema = z.object({
    accountId: z.string().min(1),
    fileId: Sha256HexSchema,
    mediaKey: z.string().min(1)
});

export const GroupMoveRequestSchema = z.object({
    folder: DisplayFolderSchema,
    files: z
        .array(GroupMoveFileSchema)
        .min(1)
        .max(MAX_FILE_LOCATION_EDITS)
        .refine((files) => {
            const keys = files.map(({ accountId, fileId }) => accountId + ':' + fileId);
            return new Set(keys).size === files.length;
        })
});

/** The library an action applies to: one Google account, or every account in a group. */
export const LibraryContextSchema = z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('account'), id: z.string().min(1) }),
    z.object({ kind: z.literal('group'), id: z.string().min(1) })
]);

/** Renaming a folder is a move too: both give the folder a new path. */
export const FolderMoveRequestSchema = z
    .object({ context: LibraryContextSchema, from: FolderPathSchema, to: FolderPathSchema })
    .refine(({ from, to }) => to !== from && !to.startsWith(`${from}/`));

export type FolderMoveRequest = z.infer<typeof FolderMoveRequestSchema>;
export type FileLocationEdit = z.infer<typeof FileLocationEditSchema>;
export type AccountFileLocationEdit = FileLocationEdit & { accountId: string };
export type GroupMoveRequest = z.infer<typeof GroupMoveRequestSchema>;

export const SplitHeaderSchema = z
    .object({
        fileHash: Sha256HexSchema,
        fileId: Sha256HexSchema,
        chunkIndex: z.int().nonnegative(),
        flags: z.union([z.literal(0), z.literal(1)]),
        payloadSize: z.int().nonnegative(),
        fileName: z.string().min(1).optional(),
        folder: FolderPathSchema.optional()
    })
    .refine((header) => header.chunkIndex !== 0 || header.fileName !== undefined)
    .refine((header) => header.chunkIndex === 0 || header.folder === undefined);

const RemoteBmpObjectSchema = z.object({
    fileHash: Sha256HexSchema,
    fileId: Sha256HexSchema,
    chunkIndex: z.int().nonnegative(),
    isLast: z.boolean(),
    originalName: z.string().min(1).optional(),
    displayName: FileNameSchema.optional(),
    displayFolder: DisplayFolderSchema.optional(),
    folder: FolderPathSchema.optional(),
    size: z.number().nonnegative(),
    at: z.int().nonnegative(),
    mediaKey: z.string().min(1),
    sha1: Sha1HexSchema,
    accountId: z.string().min(1).optional(),
    /** Google reports this media item as trashed. Absent means active. */
    trashed: z.boolean().optional()
});

export const RemoteBmpSchema = RemoteBmpObjectSchema.refine(
    (chunk) => chunk.chunkIndex === 0 || chunk.folder === undefined
);

export const LibraryWarningCodeSchema = z.enum([
    'ENTRY_PARSE_FAILED',
    'METADATA_LOAD_FAILED',
    'METADATA_SAVE_FAILED'
]);

export const LibraryWarningSchema = z.object({
    code: LibraryWarningCodeSchema,
    count: z.int().positive().optional()
});

export const LibraryResponseSchema = z.object({
    items: z.array(RemoteBmpSchema),
    nextPageToken: z.string(),
    providerPages: z.int().nonnegative().optional(),
    partial: z.boolean().optional(),
    warnings: z.array(LibraryWarningSchema).optional()
});

export const ErrorResponseSchema = z.object({ error: z.string() });

export const MAX_LIBRARY_BATCH_PAGES = 5;
const LibraryBatchDepthSchema = z.int().min(1).max(MAX_LIBRARY_BATCH_PAGES);

export const LibraryBatchResponseSchema = LibraryResponseSchema.extend({
    pageTokens: z.array(z.string()).min(1).max(MAX_LIBRARY_BATCH_PAGES)
});

/** HTTP clients send no credentials; the server adds the signed-in user's account. */
export const LibraryPageRequestSchema = z.object({
    pageToken: z.string().optional(),
    pageCount: LibraryBatchDepthSchema.optional()
});

export const FileActionRequestSchema = z.object({
    action: z.enum(FileActionKind),
    name: z.string().min(1),
    fileHash: Sha256HexSchema,
    fileId: Sha256HexSchema,
    chunks: z.array(RemoteBmpSchema).nonempty()
});

export const FileRequestSchema = AccountRequestSchema.extend(FileActionRequestSchema.shape);

export const FileMutationResponseSchema = z.object({
    applied: z.array(RemoteBmpSchema),
    error: z.string().optional(),
    retryAfterSeconds: z.int().positive().optional()
});

/** Identifies one stored chunk for a raw download. */
export const ChunkReferenceSchema = RemoteBmpObjectSchema.pick({ mediaKey: true, sha1: true });

export type RemoteBmp = z.infer<typeof RemoteBmpSchema>;

export type LibraryResponse = z.infer<typeof LibraryResponseSchema>;

export type LibraryWarning = z.infer<typeof LibraryWarningSchema>;

export type SplitHeader = z.infer<typeof SplitHeaderSchema>;

export type FileActionRequest = z.infer<typeof FileActionRequestSchema>;

export type FileRequest = z.infer<typeof FileRequestSchema>;
