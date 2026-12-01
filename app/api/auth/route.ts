export const runtime = 'edge';
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';

import {
  SESSION_COOKIE,
  checkLoginRate,
  createSessionToken,
  isValidSessionToken,
  resetLoginRate,
  sessionCookieOptions,
} from '@/lib/panelAuth';

function clientIp(request: Request): string {
    const forwarded = request.headers.get('x-forwarded-for');
    if (forwarded) return forwarded.split(',')[0].trim();
    return request.headers.get('x-real-ip') || 'unknown';
}

export async function POST(request: Request) {
    try {
        const ip = clientIp(request);
        const limit = checkLoginRate(ip);
        if (!limit.ok) {
            return NextResponse.json(
                { error: 'Çok fazla giriş denemesi. Lütfen biraz sonra tekrar deneyin.' },
                { status: 429, headers: { 'Retry-After': String(limit.retryAfter) } },
            );
        }

        const { password } = await request.json();
        const correctPassword = process.env.PANEL_PASSWORD || '123456';

        if (typeof password === 'string' && password === correctPassword) {
            resetLoginRate(ip);
            const cookieStore = await cookies();
            const token = await createSessionToken();
            cookieStore.set(SESSION_COOKIE, token, sessionCookieOptions());
            return NextResponse.json({ success: true });
        }

        return NextResponse.json({ error: 'Yanlış şifre' }, { status: 401 });
    } catch (e) {
        return NextResponse.json({ error: 'Server error' }, { status: 500 });
    }
}

export async function GET() {
    const cookieStore = await cookies();
    const authenticated = await isValidSessionToken(cookieStore.get(SESSION_COOKIE)?.value);
    return NextResponse.json({ authenticated });
}

/** Panelden çıkış: oturum çerezini siler. */
export async function DELETE() {
    const cookieStore = await cookies();
    cookieStore.delete(SESSION_COOKIE);
    return NextResponse.json({ success: true });
}
