export const runtime = 'edge';
import { NextResponse } from 'next/server';
import { isPanelAuthenticated } from '@/lib/panelAuth';
import { redis, cleanInactiveTablesDetail, REDIS_READONLY } from '@/lib/redis';
import { triggerPusherEdge } from '@/lib/pusherEdge';
import { getAdminRev, bumpAdminRevision, bumpTableRevisions } from '@/lib/revision';

export async function GET(request: Request) {
    if (!(await isPanelAuthenticated())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    try {
        const url = new URL(request.url);
        const clientRevRaw = url.searchParams.get('rev');
        let rev = await getAdminRev();

        // İstemci aynı rev'e sahipse büyük payload'ı hiç gönderme.
        if (clientRevRaw !== null && Number(clientRevRaw) === rev) {
            return new Response(null, {
                status: 204,
                headers: { 'x-admin-rev': String(rev), 'Cache-Control': 'no-store' },
            });
        }

        let db: any = await redis.get('aspava:tables');
        if (!db) db = { tables: {}, pendingOrders: [], settings: { autoApprove: false } };
        if (!db.pendingOrders) db.pendingOrders = [];
        if (!db.settings) db.settings = { autoApprove: false };
        if (!db.tables) db.tables = {};
        for (let i = 1; i <= 6; i++) {
            if (!db.tables[i.toString()]) db.tables[i.toString()] = { sessionId: null, orders: [], lastActivity: null };
        }

        // Okuma isteğinde temizliği sadece bellekte uygula, Redis'e YAZMA.
        // (Yazmak, eşzamanlı "masaya ekle" işlemini ezebilir.)
        cleanInactiveTablesDetail(db);

        // NOT: orderLog ve feedbacks artık burada dönmez.
        // - feedbacks  -> /api/admin/feedbacks
        // - popülerler -> /api/admin/stats
        return NextResponse.json({
            tables: db.tables,
            pendingOrders: db.pendingOrders,
            settings: db.settings,
            orderCounter: db.orderCounter,
            rev,
            readOnly: REDIS_READONLY,
        }, {
            headers: { 'Cache-Control': 'no-store' },
        });
    } catch (error) {
        return NextResponse.json({ error: 'Server error' }, { status: 500 });
    }
}

export async function POST(request: Request) {
    if (!(await isPanelAuthenticated())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (REDIS_READONLY) return NextResponse.json({ error: true, message: 'Panel salt okunur modda.' }, { status: 503 });

    try {
        const { action, tableId, orderId, status, fromTableId, toTableId, items, settings } = await request.json();
        let db: any = await redis.get('aspava:tables');
        if (!db) return NextResponse.json({ error: 'DB error' }, { status: 500 });
        if (!db.pendingOrders) db.pendingOrders = [];
        if (!db.settings) db.settings = { autoApprove: false };
        if (!db.tables) db.tables = {};
        for (let i = 1; i <= 6; i++) {
            if (!db.tables[i.toString()]) db.tables[i.toString()] = { sessionId: null, orders: [], lastActivity: null };
        }

        // orderLog erişimi masalar kaydedildikten SONRA yapılır (yazma penceresini kısaltmak için).
        let logEdit: { orderId: string; items: any } | null = null;
        let logAppend: any | null = null;

        if (action === 'open_table' && tableId) {
            if (db.tables[tableId] && !db.tables[tableId].sessionId) {
                db.tables[tableId].sessionId = 'panel_' + Math.random().toString(36).substring(2, 9);
                db.tables[tableId].lastActivity = Date.now();
            }
        } else if (action === 'close_table' && tableId) {
            if (db.tables[tableId]) {
                db.tables[tableId].sessionId = null;
                db.tables[tableId].orders = [];
                db.tables[tableId].lastActivity = null;
            }
            // Remove pending orders for this table
            db.pendingOrders = db.pendingOrders.filter((o: any) => o.tableId !== tableId);
        } else if (action === 'move_table' && fromTableId && toTableId) {
            if (db.tables[fromTableId] && db.tables[toTableId]) {
                if (db.tables[toTableId].sessionId) {
                    return NextResponse.json({ error: 'Hedef masa şu anda dolu! Önce hedef masayı kapatın.' }, { status: 400 });
                }
                // Copy session, orders and lastActivity
                db.tables[toTableId].sessionId = db.tables[fromTableId].sessionId;
                db.tables[toTableId].orders = [...db.tables[fromTableId].orders];
                db.tables[toTableId].lastActivity = Date.now();
                
                // Clear old table
                db.tables[fromTableId].sessionId = null;
                db.tables[fromTableId].orders = [];
                db.tables[fromTableId].lastActivity = null;
                
                // Update pending orders tableId
                db.pendingOrders = db.pendingOrders.map((o: any) => {
                    if (o.tableId === fromTableId) {
                        return { ...o, tableId: toTableId };
                    }
                    return o;
                });
            } else {
                return NextResponse.json({ error: 'Geçersiz masa numarası.' }, { status: 400 });
            }
        } else if (action === 'approve_order' && orderId) {
            const po = db.pendingOrders.find((o: any) => o.id === orderId);
            if (po) po.status = 'onaylandi';
            
            // Also update in table orders
            for (const tId in db.tables) {
                const to = db.tables[tId].orders.find((o: any) => o.id === orderId);
                if (to) to.status = 'onaylandi';
            }
            // Remove from pending
            db.pendingOrders = db.pendingOrders.filter((o: any) => o.id !== orderId);
        } else if (action === 'cancel_order' && orderId) {
            const po = db.pendingOrders.find((o: any) => o.id === orderId);
            if (po) po.status = 'iptal';
            
            for (const tId in db.tables) {
                const to = db.tables[tId].orders.find((o: any) => o.id === orderId);
                if (to) to.status = 'iptal';
            }
            db.pendingOrders = db.pendingOrders.filter((o: any) => o.id !== orderId);
        } else if (action === 'update_table_order' && tableId && orderId && status) {
            if (db.tables[tableId]) {
                const to = db.tables[tableId].orders.find((o: any) => o.id === orderId);
                if (to) {
                    to.status = status;
                    // Eğer iptal edildiyse siparişin timestamp'ini de güncelleyebiliriz (opsiyonel, genelde dokunmayız)
                }
            }
        } else if (action === 'edit_order_item' && tableId && orderId && items) {
            if (db.tables[tableId]) {
                const to = db.tables[tableId].orders.find((o: any) => o.id === orderId);
                if (to) {
                    to.items = items;
                    db.tables[tableId].lastActivity = Date.now();
                    // Log güncellemesi masalar kaydedildikten SONRA yapılır (aşağıda).
                    logEdit = { orderId, items };
                }
            }
        } else if (action === 'add_to_table' && tableId && items) {
            if (db.tables[tableId]) {
                const now = Date.now();
                const tableOrders = db.tables[tableId].orders;
                const lastOrder = tableOrders.length > 0 ? tableOrders[tableOrders.length - 1] : null;
                
                // Son 5 dakika içindeyse ve iptal edilmemişse birleştir
                if (lastOrder && lastOrder.status !== 'iptal' && (now - new Date(lastOrder.timestamp).getTime() < 5 * 60 * 1000)) {
                    items.forEach((newItem: any) => {
                        const existingItem = lastOrder.items.find((i: any) => i.name === newItem.name && (i.note || '') === (newItem.note || ''));
                        if (existingItem) {
                            existingItem.qty += newItem.qty;
                        } else {
                            lastOrder.items.push(newItem);
                        }
                    });
                    
                    db.tables[tableId].lastActivity = now;
                    
                    // Log güncellemesi masalar kaydedildikten SONRA yapılır (aşağıda).
                    logEdit = { orderId: lastOrder.id, items: lastOrder.items };
                } else {
                    // Yeni sipariş oluştur
                    if (typeof db.orderCounter !== 'number') db.orderCounter = 0;
                    db.orderCounter++;
                    const newOrder = {
                        id: db.orderCounter.toString(),
                        tableId,
                        items,
                        status: 'hazir',
                        isManual: true,
                        source: 'admin',
                        timestamp: new Date().toISOString()
                    };
                    db.tables[tableId].orders.push(newOrder);
                    db.tables[tableId].lastActivity = now;
                    // Log'a eklenecek kayıt (masalar kaydedildikten sonra).
                    logAppend = { id: newOrder.id, tableId: newOrder.tableId, items: newOrder.items, timestamp: newOrder.timestamp };
                }

                // Popüler ürün istatistiklerini (küçük hash) güncelle
                try {
                    await Promise.all(items.map((item: any) =>
                        redis.hincrby('aspava:stats:v1', item.name, Number(item.qty) || 1)
                    ));
                } catch {}
            }
        } else if (action === 'update_settings' && settings) {
            db.settings = { ...db.settings, ...settings };
        } else if (action === 'add_table') {
            const currentTables = Object.keys(db.tables).map(Number).filter(n => !isNaN(n));
            const maxTable = currentTables.length > 0 ? Math.max(...currentTables) : 6;
            const newTableId = (maxTable + 1).toString();
            db.tables[newTableId] = { sessionId: null, orders: [], lastActivity: null };
        } else if (action === 'remove_table' && tableId) {
            const tIdNum = Number(tableId);
            if (tIdNum > 6 && db.tables[tableId]) {
                if (db.tables[tableId].sessionId) {
                    return NextResponse.json({ error: 'Masa dolu olduğu için silinemez. Önce masayı kapatın.' }, { status: 400 });
                }
                delete db.tables[tableId];
            } else {
                return NextResponse.json({ error: 'Bu masa silinemez.' }, { status: 400 });
            }
        }

        await redis.set('aspava:tables', db);

        // Masalar artık güvende. orderLog güncellemelerini şimdi yap.
        if (logEdit || logAppend) {
            try {
                const rawLog: any = await redis.get('aspava:orderLog');
                const orderLog: any[] = Array.isArray(rawLog) ? rawLog : [];
                if (logEdit) {
                    const entry = orderLog.find(e => e.id === logEdit!.orderId);
                    if (entry) entry.items = logEdit.items;
                }
                if (logAppend) {
                    orderLog.push(logAppend);
                }
                const ninetyDaysAgo = Date.now() - 90 * 24 * 60 * 60 * 1000;
                const cleanedLog = orderLog.filter((e: any) => new Date(e.timestamp).getTime() > ninetyDaysAgo);
                await redis.set('aspava:orderLog', cleanedLog);
            } catch {}
        }

        // Sadece ayarlar değiştiyse masa verisi değişmedi; aksi halde QR istemcilerini de uyar.
        if (action === 'update_settings') {
            await bumpAdminRevision();
        } else {
            await bumpTableRevisions();
        }

        // Notify clients about table updates via Pusher
        if (action !== 'update_settings') {
            await triggerPusherEdge('qr-channel', 'update-table', {
                tableId: tableId || fromTableId || toTableId,
                action: action
            });
            
            // Also notify admin panel to refresh if needed
            await triggerPusherEdge('admin-channel', 'refresh-admin', {
                action: action
            });
        }

        return NextResponse.json({ success: true });

    } catch (error) {
        return NextResponse.json({ error: 'Server error' }, { status: 500 });
    }
}
