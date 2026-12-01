import { NextResponse } from 'next/server';
import { isPanelAuthenticated } from '@/lib/panelAuth';

export const runtime = 'edge';
export const dynamic = 'force-dynamic';

const APP_API_URL = process.env.APP_API_URL || 'http://127.0.0.1:4000';
const APP_API_KEY = process.env.ADMIN_API_KEY || 'aspava-panel-key';

function upstream(path: string, init: RequestInit = {}) {
    return fetch(`${APP_API_URL}${path}`, {
        ...init,
        cache: 'no-store',
        headers: {
            'Content-Type': 'application/json',
            'x-admin-key': APP_API_KEY,
            ...(init.headers || {}),
        },
    });
}

/** Mobil uygulamadan gelen siparişler (Express API) — masa siparişlerinden ayrı listelenir. */
export async function GET(request: Request) {
    if (!(await isPanelAuthenticated())) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    // Panel değişiklik yoksa gövde indirmesin: ?rev= ile koşullu istek yapılır.
    const rev = new URL(request.url).searchParams.get('rev');
    try {
        const res = await upstream(`/api/admin/orders?limit=200${rev ? `&rev=${encodeURIComponent(rev)}` : ''}`);
        if (res.status === 204) {
            return new NextResponse(null, {
                status: 204,
                headers: { 'Cache-Control': 'no-store', 'X-Store-Rev': res.headers.get('x-store-rev') ?? '' },
            });
        }
        if (!res.ok) {
            const detailText = await res.text();
            let detailMsg = detailText.slice(0, 200);
            try {
                const parsed = JSON.parse(detailText);
                if (parsed?.message) detailMsg = String(parsed.message);
            } catch {
                // ham metin kalsın
            }
            return NextResponse.json(
                { error: 'Uygulama sunucusundan yanıt alınamadı.', detail: detailMsg },
                { status: 502 },
            );
        }
        const data = await res.json();
        // Panelin ihtiyacı olmayan hassas alanları istemciye gönderme.
        const orders = (Array.isArray(data.orders) ? data.orders : []).map((order: any) => {
            const { statusToken, ipHash, verificationId, pushToken, ...safe } = order;
            return safe;
        });
        return NextResponse.json(
            { orders, stats: data.stats, serverTime: data.serverTime, rev: res.headers.get('x-store-rev') ?? '' },
            { headers: { 'Cache-Control': 'no-store', 'X-Store-Rev': res.headers.get('x-store-rev') ?? '' } },
        );
    } catch (error: any) {
        return NextResponse.json(
            {
                error: 'Uygulama sunucusu kapalı görünüyor.',
                detail: `${APP_API_URL} adresine bağlanılamadı. "npm run server" komutunu çalıştırın.`,
            },
            { status: 502 },
        );
    }
}

/** Durum güncelle / kişisel verileri sil. */
export async function PATCH(request: Request) {
    if (!(await isPanelAuthenticated())) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    try {
        const body = await request.json();
        const { id, status, action } = body || {};
        if (!id) return NextResponse.json({ error: 'Sipariş kimliği gerekli.' }, { status: 400 });

        const target = action === 'anonymize'
            ? `/api/admin/orders/${encodeURIComponent(id)}/anonymize`
            : `/api/admin/orders/${encodeURIComponent(id)}/status`;

        const res = await upstream(target, {
            method: action === 'anonymize' ? 'POST' : 'PATCH',
            body: JSON.stringify(action === 'anonymize' ? {} : { status }),
        });

        const data = await res.json().catch(() => ({}));
        return NextResponse.json(data, { status: res.status });
    } catch {
        return NextResponse.json({ error: 'Sunucuya ulaşılamadı.' }, { status: 502 });
    }
}

/** Geçmiş/anonimleşmiş uygulama siparişini kalıcı olarak sil. */
export async function DELETE(request: Request) {
    if (!(await isPanelAuthenticated())) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    try {
        const url = new URL(request.url);
        const id = url.searchParams.get('id');
        const scope = url.searchParams.get('scope');
        const target = id
            ? `/api/admin/orders/${encodeURIComponent(id)}`
            : `/api/admin/orders?scope=${encodeURIComponent(scope || 'finished')}`;
        const res = await upstream(target, { method: 'DELETE' });
        const data = await res.json().catch(() => ({}));
        return NextResponse.json(data, { status: res.status });
    } catch {
        return NextResponse.json({ error: 'Sunucuya ulaşılamadı.' }, { status: 502 });
    }
}
