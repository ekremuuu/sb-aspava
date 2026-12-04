export const runtime = 'edge';
import { NextResponse } from 'next/server';
import { adminApi, COOKIE_NAME } from '@/lib/adminApi';
import { checkLoginRate, clientIp, isPanelAuthenticated } from '@/lib/panelAuth';

export async function POST(request: Request) {
    const limit = checkLoginRate(clientIp(request));
    if (!limit.ok) return NextResponse.json({error: 'Çok fazla deneme.'}, {status:429});
    const body = await request.json().catch(() => ({}));
    if (typeof body?.password !== 'string' || body.password.length > 256) return new Response(null, {status:400});
    const upstream = await adminApi('/api/admin/login', {method:'POST', body:JSON.stringify({password:body.password})});
    if (!upstream.ok) return NextResponse.json({error:'Giriş başarısız.'}, {status:upstream.status});
    const {token, expiresAt} = await upstream.json();
    const response = NextResponse.json({success:true}, {headers:{'Cache-Control':'no-store'}});
    response.cookies.set(COOKIE_NAME, token, {httpOnly:true, secure:true, sameSite:'strict', path:'/', expires:new Date(expiresAt)});
    return response;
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
