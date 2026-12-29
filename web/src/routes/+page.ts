import { error } from '@sveltejs/kit';
import { readSession } from '#browser/auth';
import type { PageLoad } from './$types';

export const load: PageLoad = async () => {
    const session = await readSession();

    return session.match({
        Ok: (data) => data,
        Err: (failure) => error(503, failure.message)
    });
};
