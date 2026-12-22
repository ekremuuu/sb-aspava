import { printerCredentials, provisionPrinter } from '@/lib/printerCredentials';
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

export async function PUT(request: Request) {
    if (!await isPanelAuthenticated()) return new Response(null, {status:401});
    if (request.headers.get('content-type') !== 'application/octet-stream' || Number(request.headers.get('content-length')) > 10000) return new Response(null, {status:400});
    const data = new Uint8Array(await request.arrayBuffer());
    return new Response(null, { status: await provisionPrinter(data) });
}

