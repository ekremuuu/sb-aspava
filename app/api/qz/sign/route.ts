import { printerCredentials } from '@/lib/printerCredentials';
import { isPanelAuthenticated } from '@/lib/panelAuth';

export const runtime = 'edge';

export async function POST(request: Request) {
    if (!await isPanelAuthenticated()) return new Response(null, { status: 401 });
    if (!request.headers.get('content-type')?.startsWith('application/json')) return new Response(null, { status: 415 });
    const body = await request.json().catch(() => null);
    if (typeof body?.request !== 'string' || !/^[a-f0-9]{64}$/i.test(body.request)) return new Response(null, { status: 400 });
    try {
        const pem = (await printerCredentials())?.key;
        if (!pem) return new Response(null, { status: 503 });
        const base64 = pem.replace(/\\n/g, '').replace(/-----(BEGIN|END) PRIVATE KEY-----|\s/g, '');
        const key = await crypto.subtle.importKey('pkcs8', Uint8Array.from(atob(base64), c => c.charCodeAt(0)),
            { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-512' }, false, ['sign']);
        const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(body.request));
        return new Response(btoa(String.fromCharCode(...new Uint8Array(signature))), {
            headers: { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' },
        });
    } catch {
        return new Response(null, { status: 503 });
    }
}
