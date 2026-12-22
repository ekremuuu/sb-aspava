export const runtime = 'edge';
import { NextResponse } from 'next/server';
import { redis } from '@/lib/redis';
import {
    COOKIE_NAME, SESSION_SECONDS, clientIp, currentSessionKey,
    isPanelAuthenticated, safeEqual, sessionKey,
} from '@/lib/panelAuth';

const headers = { 'Cache-Control': 'no-store' };
const cookieOptions = {
    httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict' as const, path: '/',
};

// Reserve each attempt atomically across Cloudflare instances, with a fixed ten-minute window.
const reserveAttempt = `
    local count = redis.call('INCR', KEYS[1])
    if count == 1 then redis.call('EXPIRE', KEYS[1], 600) end
    if count > 8 then return redis.call('TTL', KEYS[1]) end
    return -1
`;

export async function POST(request: Request) {
    const password = process.env.PANEL_PASSWORD;
    if (!password) return NextResponse.json({ error: 'Web paneli şifresi yapılandırılmamış.' }, { status: 503, headers });
    const body = await request.json().catch(() => null);
    if (typeof body?.password !== 'string' || !body.password || body.password.length > 256) {
        return NextResponse.json({ error: 'Geçerli bir şifre girin.' }, { status: 400, headers });
    }
    try {
        const rateKey = 'aspava:web:login:' + clientIp(request);
        const wait = Number(await redis.eval(reserveAttempt, [rateKey], []));
        if (wait >= 0) {
            return NextResponse.json({ error: 'Çok fazla deneme.' }, {
                status: 429, headers: { ...headers, 'Retry-After': String(Math.max(1, wait)) },
            });
        }
        if (!await safeEqual(body.password, password)) {
            return NextResponse.json({ error: 'Şifre hatalı.' }, { status: 401, headers });
        }
        const token = (crypto.randomUUID() + crypto.randomUUID()).replaceAll('-', '');
        const previous = await currentSessionKey();
        const transaction = redis.multi();
        transaction.set(await sessionKey(token), 1, { ex: SESSION_SECONDS });
        transaction.del(rateKey);
        if (previous) transaction.del(previous);
        await transaction.exec();
        const response = NextResponse.json({ success: true }, { headers });
        response.cookies.set(COOKIE_NAME, token, { ...cookieOptions, maxAge: SESSION_SECONDS });
        return response;
    } catch {
        return NextResponse.json({ error: 'Panel oturum deposuna ulaşılamadı.' }, { status: 503, headers });
    }
}

export async function GET() {
    return NextResponse.json({
        authenticated: await isPanelAuthenticated(),
        configured: Boolean(process.env.PANEL_PASSWORD),
    }, { headers });
}

export async function DELETE() {
    const key = await currentSessionKey();
    if (key) await redis.del(key);
    const response = NextResponse.json({ success: true }, { headers });
    response.cookies.set(COOKIE_NAME, '', { ...cookieOptions, maxAge: 0 });
    return response;
}
