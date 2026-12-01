import { NextResponse } from 'next/server';
import { isPanelAuthenticated } from '@/lib/panelAuth';

export const runtime = 'nodejs';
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

/** Mobil uygulamanın menü, şube ve KVKK ayarlarını Express sunucusundan okur. */
export async function GET() {
    if (!(await isPanelAuthenticated())) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    try {
        const [menuRes, settingsRes] = await Promise.all([
            upstream('/api/admin/menu'),
            upstream('/api/admin/settings'),
        ]);
        if (!menuRes.ok || !settingsRes.ok) {
            return NextResponse.json(
                { error: 'Uygulama sunucusundan yönetim bilgileri alınamadı.' },
                { status: 502 },
            );
        }
        const [menu, settingsData] = await Promise.all([menuRes.json(), settingsRes.json()]);
        return NextResponse.json(
            {
                menu,
                settings: settingsData.settings,
                system: settingsData.system,
            },
            { headers: { 'Cache-Control': 'no-store' } },
        );
    } catch {
        return NextResponse.json(
            {
                error: 'Uygulama sunucusu kapalı görünüyor.',
                detail: `${APP_API_URL} adresine bağlanılamadı. "npm run server" komutunu çalıştırın.`,
            },
            { status: 502 },
        );
    }
}

/** Şube ayarları, uygulama menüsü, KVKK saklama süresi ve manuel temizliği günceller. */
export async function POST(request: Request) {
    if (!(await isPanelAuthenticated())) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    try {
        const body = await request.json();
        const { action, payload } = body || {};

        let path = '';
        let method: 'PUT' | 'POST' = 'PUT';
        if (action === 'update_restaurant') {
            path = '/api/admin/restaurant';
            method = 'PUT';
        } else if (action === 'update_menu') {
            path = '/api/admin/menu';
            method = 'PUT';
        } else if (action === 'update_settings') {
            path = '/api/admin/settings';
            method = 'PUT';
        } else if (action === 'purge') {
            path = '/api/admin/purge';
            method = 'POST';
        } else {
            return NextResponse.json({ error: 'Geçersiz işlem.' }, { status: 400 });
        }

        const res = await upstream(path, {
            method,
            body: JSON.stringify(payload ?? {}),
        });
        const data = await res.json().catch(() => ({}));
        return NextResponse.json(data, { status: res.status });
    } catch {
        return NextResponse.json({ error: 'Uygulama sunucusuna ulaşılamadı.' }, { status: 502 });
    }
}
