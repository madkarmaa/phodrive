import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sql } from 'drizzle-orm';
import { expect, test } from 'vitest';
import { createDatabase } from '../src/db/client';
import { migrateDatabase } from '../src/db/migrate';
import { googleAccount } from '../src/db/schema';

const databaseUrl = process.env.TEST_DATABASE_URL ?? '';
const MIGRATIONS = fileURLToPath(new URL('../drizzle', import.meta.url));

/** The migrations as they were when each user had a single Google account. */
async function firstMigrationOnly(folder: string) {
    await cp(MIGRATIONS, folder, { recursive: true });
    const path = join(folder, 'meta', '_journal.json');
    const journal = JSON.parse(await readFile(path, 'utf8')) as { entries: unknown[] };
    await writeFile(path, JSON.stringify({ ...journal, entries: journal.entries.slice(0, 1) }));
}

test.skipIf(!databaseUrl)('upgrading keeps the connected Google account', async () => {
    const admin = createDatabase(databaseUrl);
    const name = `phodrive_upgrade_${Date.now()}`;
    const url = new URL(databaseUrl);
    url.pathname = `/${name}`;
    const folder = await mkdtemp(join(tmpdir(), 'phodrive-upgrade-'));
    await admin.execute(sql`create database ${sql.identifier(name)}`);
    const db = createDatabase(url.href);

    try {
        await firstMigrationOnly(folder);
        (await migrateDatabase(url.href, folder)).unwrap();
        await db.execute(
            sql`insert into "user" (id, name, email) values ('u', 'U', 'u@example.com')`
        );
        await db.execute(
            sql`insert into google_account (user_id, email, encrypted_token) values ('u', 'Me@Example.com', 'token')`
        );

        (await migrateDatabase(url.href, MIGRATIONS)).unwrap();

        expect(await db.select().from(googleAccount)).toMatchObject([
            {
                id: expect.any(String),
                userId: 'u',
                email: 'me@example.com',
                encryptedToken: 'token'
            }
        ]);
    } finally {
        await db.$client.end();
        await admin.execute(sql`drop database ${sql.identifier(name)}`);
        await admin.$client.end();
        await rm(folder, { recursive: true });
    }
});
