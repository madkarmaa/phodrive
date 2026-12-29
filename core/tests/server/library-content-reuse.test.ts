import type { RemoteBmp } from '@madkarmaa/phodrive-core/models';
import { listBmps } from '@madkarmaa/phodrive-core/server/photos';
import { createThrottleCoordinator } from '@madkarmaa/phodrive-core/server/photos/throttle';
import type { Fetcher } from '@madkarmaa/phodrive-core/server/fetcher';
import { expect, test } from 'vitest';
import { fileChunk, listingPage, type BudgetItem } from '../helpers/library-budget';
import { budgetFetcher, emptyCounts } from '../helpers/library-budget-fetcher';
import { memoryStore, type MemoryStore } from '../helpers/library-budget-store';

const EMAIL = 'copies@example.com';
const TOKEN = 'aas_et/copies';

async function readAll(store: MemoryStore, fetcher: Fetcher): Promise<RemoteBmp[]> {
    const items = new Map<string, RemoteBmp>();
    const coordinator = createThrottleCoordinator(() => 0);
    let token = '';

    do {
        const page = (
            await listBmps(EMAIL, TOKEN, token, fetcher, store, {
                key: 'account-a',
                coordinator
            })
        ).unwrap();
        for (const item of page.items) items.set(item.mediaKey, item);
        token = page.nextPageToken;
    } while (token);

    return [...items.values()];
}

function copies(): BudgetItem[] {
    return [
        fileChunk('copy-a', 0, true, Uint8Array.of(1, 2, 3, 4), {
            at: 1,
            name: 'copy.bin'
        }),
        fileChunk('copy-b', 0, true, Uint8Array.of(1, 2, 3, 4), {
            at: 2,
            name: 'copy.bin'
        }),
        fileChunk('copy-c', 0, true, Uint8Array.of(1, 2, 3, 4), {
            at: 3,
            name: 'copy.bin'
        })
    ];
}

test('three identical stored copies share one PrepareDownload and one range GET', async () => {
    const items = copies();
    const counts = emptyCounts();
    const store = memoryStore();
    const result = await listBmps(
        EMAIL,
        TOKEN,
        '',
        budgetFetcher(new Map([['', listingPage(items)]]), items, counts),
        store,
        { key: 'account-a', coordinator: createThrottleCoordinator(() => 0) }
    );
    const returned = result.unwrap().items;

    expect(returned).toHaveLength(3);
    expect(new Set(returned.map((item) => item.mediaKey))).toEqual(
        new Set(['copy-a', 'copy-b', 'copy-c'])
    );
    expect(returned.map((item) => item.at)).toEqual([1, 2, 3]);
    expect(new Set(returned.map((item) => item.fileId)).size).toBe(1);
    expect(returned.every((item) => item.originalName === 'copy.bin')).toBe(true);
    expect(counts).toEqual({ auth: 1, library: 1, prepare: 1, media: 1 });
    expect(store.rows.size).toBe(3);
});

test('an indexed copy lets an identical cold copy skip both Google requests', async () => {
    const [first, second] = copies();
    const store = memoryStore();
    await listBmps(
        EMAIL,
        TOKEN,
        '',
        budgetFetcher(new Map([['', listingPage([first])]]), [first], emptyCounts()),
        store,
        { key: 'account-a', coordinator: createThrottleCoordinator(() => 0) }
    );

    const counts = emptyCounts();
    const result = await listBmps(
        EMAIL,
        TOKEN,
        '',
        budgetFetcher(new Map([['', listingPage([first, second])]]), [first, second], counts),
        store,
        { key: 'account-a', coordinator: createThrottleCoordinator(() => 0) }
    );

    expect(result.unwrap().items).toHaveLength(2);
    expect(counts).toEqual({ auth: 1, library: 1, prepare: 0, media: 0 });
    expect(store.rows.size).toBe(2);
});

test('identical copies on separate pages probe once on each page', async () => {
    const [first, second] = copies();
    const counts = emptyCounts();
    const store = memoryStore();
    const pages = new Map([
        ['', listingPage([first], 'page-2')],
        ['page-2', listingPage([second])]
    ]);
    const result = await readAll(store, budgetFetcher(pages, [first, second], counts));

    expect(result).toHaveLength(2);
    expect(counts).toEqual({ auth: 2, library: 3, prepare: 2, media: 2 });
    expect(store.rows.size).toBe(2);
});
