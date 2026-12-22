import { cookies } from 'next/headers';
export const COOKIE_NAME = 'aspava_admin_session';

export async function adminApi(path: string, init: RequestInit = {}) {
    if (process.env.NEXT_PUBLIC_MOBILE_ENABLED !== '1') return new Response(null, {status: 503});
    const token = (await cookies()).get(COOKIE_NAME)?.value;
    const headers = new Headers(init.headers);
    headers.set('Content-Type', 'application/json');
    if (token && /^[a-f0-9]{64}$/.test(token)) headers.set('Authorization', 'Bearer ' + token);
    const response = await fetch('https://api.sbaspava.com' + path, { ...init, headers, redirect: 'manual' });
    return new Response(response.body, {
        status: response.status,
        headers: {
            'Content-Type': response.headers.get('Content-Type') || 'application/json',
            'Cache-Control': 'no-store',
            'X-Store-Rev': response.headers.get('X-Store-Rev') || '',
        },
    });
}
