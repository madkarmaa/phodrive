import { beforeEach, describe, expect, test, vi } from 'vitest';
import { Ok } from 'results-ts';
import type { FolderMoveRequest } from '@madkarmaa/phodrive-core/models';
import { requireSessionUser } from '../src/auth';
import { chunkMetadata, fileLocation } from '../src/db/schema';
import { commitLocations } from '../src/file-location-writes';
import { addGoogleAccountGroupMember, createGoogleAccountGroup } from '../src/groups';
import { callWith, resolved } from './helpers/api';
import { connectedAccount, createUser, deferred, shareDatabase } from './helpers/shares';

vi.mock('../src/auth', async (original) => ({
    ...(await original<typeof import('../src/auth')>()),
    requireSessionUser: vi.fn()
}));

const databaseUrl = process.env.TEST_DATABASE_URL ?? '';

describe.skipIf(!databaseUrl)('folder moves', () => {
    const state = shareDatabase(databaseUrl);

    /** Two accounts, of which only the first is in the group; files are listed as key and folder. */
    async function fixtures(files: [key: string, folder: string | null][]) {
        const userId = await createUser(state.db, 'owner');
        const first = await connectedAccount(state.context, userId, 'first');
        const second = await connectedAccount(state.context, userId, 'second');
        const group = (await createGoogleAccountGroup(state.context, userId, 'Archive')).unwrap();
        const member = await addGoogleAccountGroupMember(state.context, userId, group.id, first.id);
        expect(member.isOk()).toBe(true);

        await state.db.insert(chunkMetadata).values(
            [first, second].flatMap((account) =>
                files.map(([key, folder]) => ({
                    userId,
                    googleAccountId: account.id,
                    mediaKey: key,
                    fileId: key.repeat(64),
                    storedBmpSize: 3126,
                    sha1: 'b'.repeat(40),
                    fileHash: 'c'.repeat(64),
                    chunkIndex: 0,
                    isLast: true,
                    originalName: `${key}.bin`,
                    folder,
                    size: 10
                }))
            )
        );
        signIn(userId);

        return { userId, group, first, second };
    }

    function signIn(id: string) {
        vi.mocked(requireSessionUser).mockReturnValue(resolved({ id, email: `${id}@example.com` }));
    }

    function move(context: FolderMoveRequest['context'], from: string, to: string) {
        return callWith(state.context, '/api/folders', {
            method: 'PATCH',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ context, from, to })
        });
    }

    const locations = () => state.db.select().from(fileLocation);

    beforeEach(() => vi.clearAllMocks());

    test('a folder and everything below it moves, in this account only', async () => {
        const { first } = await fixtures([
            ['a', 'Trip'],
            ['b', 'Trip/Day 1'],
            ['c', 'Trips'],
            ['d', null]
        ]);

        const moved = await move({ kind: 'account', id: first.id }, 'Trip', 'Photos/Trip');
        expect(moved.status).toBe(200);
        expect(await moved.json()).toEqual({ updated: true });

        const rows = await locations();
        expect(
            rows.map((row) => [row.googleAccountEmail, row.mediaKey, row.folder]).sort()
        ).toEqual([
            [first.email, 'a', 'Photos/Trip'],
            [first.email, 'b', 'Photos/Trip/Day 1']
        ]);
        const stored = await state.db.select().from(chunkMetadata);
        expect(stored.filter((chunk) => chunk.folder === 'Trip')).toHaveLength(2);
    });

    test('earlier file moves decide what is in the folder, and names are kept', async () => {
        const { userId, group, first } = await fixtures([
            ['a', 'Trip'],
            ['b', 'Other']
        ]);
        const base = { userId, googleAccountEmail: first.email };
        await state.db.insert(fileLocation).values([
            { ...base, mediaKey: 'a', fileId: 'a'.repeat(64), folder: '' },
            { ...base, mediaKey: 'b', fileId: 'b'.repeat(64), folder: 'Trip', name: 'new.bin' }
        ]);

        expect((await move({ kind: 'group', id: group.id }, 'Trip', 'Tour')).status).toBe(200);

        const rows = await locations();
        expect(rows.map(({ mediaKey, folder, name }) => [mediaKey, folder, name]).sort()).toEqual([
            ['a', '', null],
            ['b', 'Tour', 'new.bin']
        ]);
    });

    test('a wildcard in a folder name is only a character', async () => {
        const { first } = await fixtures([
            ['a', '100%'],
            ['b', '1000'],
            ['c', '100%/x_y']
        ]);

        expect((await move({ kind: 'account', id: first.id }, '100%', 'All')).status).toBe(200);
        expect((await locations()).map((row) => row.folder).sort()).toEqual(['All', 'All/x_y']);
    });

    test('a folder never merges into another one, even one only the server knows', async () => {
        const { first } = await fixtures([
            ['a', 'Trip'],
            ['b', 'Tour/Day 1'],
            ['c', 'Trip/Trip']
        ]);
        const account = { kind: 'account', id: first.id } as const;

        expect((await move(account, 'Trip', 'Tour')).status).toBe(409);
        expect((await move(account, 'Trip/Trip', 'Trip')).status).toBe(409);
        expect(await locations()).toHaveLength(0);
    });

    test('a folder move waits for a file move that is being saved, and keeps its result', async () => {
        const { userId, first } = await fixtures([
            ['a', 'Trip'],
            ['b', 'Trip']
        ]);
        const { promise, resolve } = deferred();
        const fileMove = commitLocations(state.db, userId, async (tx) => {
            await promise;
            await tx.insert(fileLocation).values({
                userId,
                googleAccountEmail: first.email,
                mediaKey: 'a',
                fileId: 'a'.repeat(64),
                folder: 'Other'
            });

            return Ok(undefined);
        });
        // Give the file move time to take its place first.
        await new Promise((done) => setTimeout(done, 200));
        const folderMove = move({ kind: 'account', id: first.id }, 'Trip', 'Tour');
        await new Promise((done) => setTimeout(done, 200));
        resolve();

        expect((await fileMove).isOk()).toBe(true);
        expect((await folderMove).status).toBe(200);
        expect((await locations()).map((row) => [row.mediaKey, row.folder]).sort()).toEqual([
            ['a', 'Other'],
            ['b', 'Tour']
        ]);
    });

    test('nothing moves when one path would become too long', async () => {
        const { first } = await fixtures([
            ['a', 'Trip'],
            ['b', `Trip/${'x'.repeat(250)}/${'y'.repeat(200)}`]
        ]);

        const moved = await move({ kind: 'account', id: first.id }, 'Trip', 'z'.repeat(100));
        expect(moved.status).toBe(400);
        expect(await locations()).toHaveLength(0);
    });

    test('unknown folders, other users and moves into itself are refused', async () => {
        const { group, first } = await fixtures([['a', 'Trip']]);
        const account = { kind: 'account', id: first.id } as const;

        expect((await move(account, 'Missing', 'Tour')).status).toBe(404);
        expect((await move(account, 'Trip', 'Trip/Inside')).status).toBe(400);
        expect((await move(account, 'Trip', '../Tour')).status).toBe(400);

        signIn(await createUser(state.db, 'outsider'));
        expect((await move(account, 'Trip', 'Tour')).status).toBe(404);
        expect((await move({ kind: 'group', id: group.id }, 'Trip', 'Tour')).status).toBe(404);
        expect(await locations()).toHaveLength(0);
    });
});
