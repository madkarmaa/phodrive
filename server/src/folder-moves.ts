import { and, eq, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import { unionAll } from 'drizzle-orm/pg-core';
import { Err, Ok } from 'results-ts';
import { movedFolder } from '@madkarmaa/phodrive-core/files';
import { FolderPathSchema, type FolderMoveRequest } from '@madkarmaa/phodrive-core/models';
import type { Database } from './db/client';
import { chunkMetadata, fileLocation, googleAccount, googleAccountGroupMember } from './db/schema';
import { AUTH_ERRORS } from './errors';
import {
    commitLocations,
    FOLDER_EXISTS,
    FOLDER_NOT_FOUND,
    FOLDER_PATH_TOO_LONG,
    type Transaction
} from './file-location-writes';

// PostgreSQL accepts 65,535 parameters in one statement, and a row takes six.
const ROWS_PER_INSERT = 5_000;

/** Lock the accounts of the library, so that none leaves a group halfway. */
function lockAccounts(tx: Transaction, userId: string, { kind, id }: FolderMoveRequest['context']) {
    const owned = eq(googleAccount.userId, userId);
    const accounts = tx.select({ id: googleAccount.id }).from(googleAccount).$dynamic();

    return kind === 'account'
        ? accounts.where(and(owned, eq(googleAccount.id, id))).for('share')
        : accounts
              .innerJoin(
                  googleAccountGroupMember,
                  and(
                      eq(googleAccountGroupMember.userId, googleAccount.userId),
                      eq(googleAccountGroupMember.googleAccountId, googleAccount.id)
                  )
              )
              .where(and(owned, eq(googleAccountGroupMember.groupId, id)))
              .for('share');
}

/**
 * Give a folder a new path, for every file in it or below it that this server knows. The browser
 * cannot do this, because it has only loaded some of them. Files in Trash follow, so restoring one
 * does not bring the old folder back.
 */
export function moveFolder(db: Database, userId: string, { context, from, to }: FolderMoveRequest) {
    return commitLocations(db, userId, async (tx) => {
        const accounts = await lockAccounts(tx, userId, context);
        if (!accounts.length)
            return Err(
                context.kind === 'account'
                    ? AUTH_ERRORS.GOOGLE_ACCOUNT_NOT_FOUND
                    : AUTH_ERRORS.GROUP_MEMBER_INVALID
            );

        const isNearby = (folder: typeof fileLocation.folder | typeof chunkMetadata.folder) =>
            or(
                ...[from, to].flatMap((path) => [
                    eq(folder, path),
                    sql`starts_with(${folder}, ${`${path}/`})`
                ])
            );
        const findFiles = (where: SQL | undefined) =>
            tx
                .select({
                    googleAccountEmail: googleAccount.email,
                    mediaKey: chunkMetadata.mediaKey,
                    fileId: chunkMetadata.fileId,
                    folder: sql<string>`coalesce(${fileLocation.folder}, ${chunkMetadata.folder})`
                })
                .from(chunkMetadata)
                .innerJoin(googleAccount, eq(googleAccount.id, chunkMetadata.googleAccountId))
                .leftJoin(
                    fileLocation,
                    and(
                        eq(fileLocation.userId, chunkMetadata.userId),
                        eq(fileLocation.googleAccountEmail, googleAccount.email),
                        eq(fileLocation.mediaKey, chunkMetadata.mediaKey),
                        eq(fileLocation.fileId, chunkMetadata.fileId)
                    )
                )
                .where(
                    and(
                        eq(chunkMetadata.userId, userId),
                        eq(chunkMetadata.chunkIndex, 0),
                        inArray(
                            chunkMetadata.googleAccountId,
                            accounts.map((account) => account.id)
                        ),
                        where
                    )
                );
        // Moved files and files still in their first folder, apart so that each can use its index.
        const nearby = await unionAll(
            findFiles(isNearby(fileLocation.folder)),
            findFiles(and(isNull(fileLocation.folder), isNearby(chunkMetadata.folder)))
        );
        const files = nearby.filter((file) => movedFolder(file.folder, from, to) !== null);
        if (!files.length) return Err(FOLDER_NOT_FOUND);
        // Merging two folders cannot be undone, because nothing records which file came from where.
        if (files.length !== nearby.length) return Err(FOLDER_EXISTS);

        const rows = files.map((file) => ({
            ...file,
            userId,
            folder: movedFolder(file.folder, from, to) ?? file.folder
        }));
        // The app refuses a library page with an invalid path, so one must never be stored.
        if (rows.some((row) => !FolderPathSchema.safeParse(row.folder).success))
            return Err(FOLDER_PATH_TOO_LONG);

        for (let start = 0; start < rows.length; start += ROWS_PER_INSERT)
            await tx
                .insert(fileLocation)
                .values(rows.slice(start, start + ROWS_PER_INSERT))
                .onConflictDoUpdate({
                    target: [
                        fileLocation.userId,
                        fileLocation.googleAccountEmail,
                        fileLocation.mediaKey,
                        fileLocation.fileId
                    ],
                    set: { folder: sql`excluded.folder` }
                });

        return Ok(undefined);
    });
}
