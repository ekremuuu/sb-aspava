export const runtime = 'edge';
import { NextResponse } from 'next/server';
import { adminApi, COOKIE_NAME } from '@/lib/adminApi';
import { checkLoginRate, resetLoginRate, clientIp, isPanelAuthenticated } from '@/lib/panelAuth';

export async function POST(request: Request) {
    const ip = clientIp(request);
    const limit = checkLoginRate(ip);
    if (!limit.ok) return rateLimited(limit.retryAfter);

    const body = await request.json().catch(() => null);
    if (typeof body?.password !== 'string' || !body.password || body.password.length > 256) {
        return NextResponse.json({ error: 'Geçerli bir şifre girin.' }, { status: 400 });
    }

    try {
        const upstream = await adminApi('/api/admin/login', {
            method: 'POST',
            body: JSON.stringify({ password: body.password }),
        });
        const data = await upstream.json().catch(() => null);
        if (upstream.status === 429) return rateLimited(Number(data?.retryAfter));
        if (upstream.status === 401) {
            return NextResponse.json({ error: 'Şifre hatalı.' }, { status: 401 });
        }
        const expires = new Date(data?.expiresAt);
        if (!upstream.ok || typeof data?.token !== 'string' || !/^[a-f0-9]{64}$/.test(data.token)
            || !(expires.getTime() > Date.now())) {
            return NextResponse.json({ error: 'Giriş servisi geçerli bir oturum oluşturamadı.' }, { status: 502 });
        }
        const response = NextResponse.json({ success: true }, { headers: { 'Cache-Control': 'no-store' } });
        response.cookies.set(COOKIE_NAME, data.token, {
            httpOnly: true, secure: true, sameSite: 'strict', path: '/', expires,
        });
        resetLoginRate(ip);
        return response;
    } catch {
        return NextResponse.json({ error: 'Giriş servisine ulaşılamadı.' }, { status: 502 });
    }
}

function rateLimited(seconds: number) {
    const headers = new Headers();
    if (Number.isFinite(seconds) && seconds > 0) headers.set('Retry-After', String(Math.ceil(seconds)));
    return NextResponse.json({ error: 'Çok fazla deneme. Lütfen daha sonra tekrar deneyin.' }, { status: 429, headers });
}


export async function GET() {
    return NextResponse.json({authenticated:await isPanelAuthenticated()}, {headers:{'Cache-Control':'no-store'}});
}
export async function DELETE() {
    await adminApi('/api/admin/logout', {method:'POST'});
    const response = NextResponse.json({success:true});
    response.cookies.delete(COOKIE_NAME);
    return response;
}
