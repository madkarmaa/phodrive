import { getTableConfig } from 'drizzle-orm/pg-core';
import { expect, test } from 'vitest';
import { share, shareChunk, shareFile } from '../src/db/schema';

function columnNames(table: Parameters<typeof getTableConfig>[0]) {
    return getTableConfig(table).columns.map((column) => column.name);
}

test('share tables hold only the snapshot, with no provider state', () => {
    expect(columnNames(share)).toEqual([
        'id',
        'user_id',
        'request_key',
        'request_fingerprint',
        'kind',
        'name',
        'status',
        'public_token',
        'created_at',
        'revoked_at'
    ]);
    expect(columnNames(shareFile)).toEqual([
        'id',
        'share_id',
        'user_id',
        'google_account_email',
        'file_id',
        'file_hash',
        'name',
        'original_name',
        'folder',
        'relative_folder',
        'chunk_count',
        'size'
    ]);
    expect(columnNames(shareChunk)).toEqual([
        'share_id',
        'user_id',
        'google_account_email',
        'file_id',
        'chunk_index',
        'media_key',
        'sha1',
        'payload_size',
        'is_last'
    ]);
    expect(
        getTableConfig(share).uniqueConstraints.map((unique) =>
            unique.columns.map((column) => column.name)
        )
    ).toEqual(expect.arrayContaining([['user_id', 'request_key'], ['public_token']]));
});
