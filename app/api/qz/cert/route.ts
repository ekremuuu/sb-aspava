import { isPanelAuthenticated } from '@/lib/panelAuth';

export const runtime = 'edge';
export const dynamic = 'force-dynamic';

export async function GET() {
    const headers = { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain' };
    if (!await isPanelAuthenticated()) return new Response(null, { status: 401, headers });
    const cert = process.env.QZ_CERTIFICATE?.replace(/\\n/g, '\n').trim();
    const key = process.env.QZ_PRIVATE_KEY;
    if (!cert && !key) return new Response(null, { status: 204, headers });
    if (!key || !cert?.startsWith('-----BEGIN CERTIFICATE-----')) {
        return new Response(null, { status: 503, headers });
    }
    return new Response(cert, { headers });
}
