import { printerCredentials } from '@/lib/printerCredentials';
import { isPanelAuthenticated } from '@/lib/panelAuth';

export const runtime = 'edge';
export const dynamic = 'force-dynamic';

export async function GET() {
    const headers = { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain' };
    if (!await isPanelAuthenticated()) return new Response(null, { status: 401, headers });
    try {
        const pair = await printerCredentials();
        if (!pair) return new Response(null, { status: 204, headers });
        return new Response(pair.cert, { headers });
    } catch {
        return new Response(null, { status: 503, headers });
    }
}
