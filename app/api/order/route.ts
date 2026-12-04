import { resolveCart } from '@/lib/qrCatalog';
export const runtime = 'edge';
import { NextRequest, NextResponse } from 'next/server';
import { redis, REDIS_READONLY, TABLE_SESSION_COOKIE } from '@/lib/redis';
import { sendRefreshSignal } from '@/lib/pusher';
import { readActiveTables, saveTables } from '@/lib/tableStore';

export async function POST(request: NextRequest) {
    if (REDIS_READONLY) {
        return NextResponse.json({ error: true, message: 'Salt okunur mod.' }, { status: 503 });
    }
    try {
        const { tableId, items: cart, note } = await request.json();
        const sessionId = request.cookies.get(TABLE_SESSION_COOKIE)?.value;
        const { db, revision } = await readActiveTables();

        if (!db || !db.tables) return NextResponse.json({ error: 'DB error' }, { status: 500 });

        if (typeof tableId !== 'string' || !Array.isArray(cart) || cart.length === 0 || cart.length > 30 || (note != null && (typeof note !== 'string' || note.length > 300))) {
            return NextResponse.json({ error: 'Sipariş boş olamaz' }, { status: 400 });
        }

        if (!sessionId || !Object.hasOwn(db.tables, tableId) || db.tables[tableId].sessionId !== sessionId) {
            return NextResponse.json({ error: 'Yetkisiz erişim veya masa kapanmış' }, { status: 403 });
        }

        if (db.tables[tableId].orders.length >= 100) return NextResponse.json({ error: 'Bu masa için şube görevlisine başvurun.' }, { status: 429 });
        const menu = await redis.get<Record<string, any>>('aspava:menu');
        const items = resolveCart(menu || {}, cart);
        if (!items) return NextResponse.json({ code: 'MENU_CHANGED', error: 'Ürün, seçenek veya fiyat değişti. Güncel menüden sepetinizi yeniden oluşturun.' }, { status: 409 });

        if (typeof db.orderCounter !== 'number') db.orderCounter = 0;
        db.orderCounter++;

        const isAutoApprove = db.settings?.autoApprove === true;
        const newOrder = {
            id: db.orderCounter.toString(),
            tableId,
            items,
            note: note || '',
            status: isAutoApprove ? 'onaylandi' : 'bekliyor', // bekliyor, onaylandi, iptal
            timestamp: new Date().toISOString()
        };

        if (!db.pendingOrders) db.pendingOrders = [];

        db.tables[tableId].orders.push(newOrder);
        db.tables[tableId].lastActivity = Date.now();
        if (!isAutoApprove) {
            db.pendingOrders.push(newOrder);
        }

        if (!await saveTables(db, revision)) {
            return NextResponse.json({ error: 'Masa güncelleniyor. Siparişi tekrar gönderin.' }, { status: 409 });
        }

        // Popüler ürün istatistiklerini (küçük hash) güncelle.
        // Büyük orderLog'u okumadan tek tek HINCRBY yapıyoruz (Redis bandwidth tasarrufu).
        try {
            const batch = redis.pipeline();
            for (const item of items) batch.hincrby('aspava:stats:v1', item.name, item.qty);
            await batch.exec();
        } catch {}

        // Trigger real-time push to admin panel
        await sendRefreshSignal('admin');

        return NextResponse.json({ success: true, orderId: newOrder.id });

    } catch (error) {
        return NextResponse.json({ error: 'Server error' }, { status: 500 });
    }
}
