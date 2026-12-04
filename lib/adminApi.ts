import { cookies } from 'next/headers';
export const COOKIE_NAME = 'aspava_admin_session';

export async function adminApi(path: string, init: RequestInit = {}) {
    const token = (await cookies()).get(COOKIE_NAME)?.value;
    const headers = new Headers(init.headers);
    headers.set('Content-Type', 'application/json');
    if (token && /^[a-f0-9]{64}$/.test(token)) headers.set('Authorization', 'Bearer ' + token);
    return fetch('https://api.sbaspava.com' + path, { ...init, headers, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(8000) });
}
