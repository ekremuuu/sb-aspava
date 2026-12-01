export const runtime = 'edge';
import { NextResponse } from 'next/server';
import { redis, cleanInactiveTablesDetail, REDIS_READONLY } from '@/lib/redis';
import { triggerPusherEdge } from '@/lib/pusherEdge';
import { getTablesRev, bumpTableRevisions } from '@/lib/revision';

function generateUUID() {
    return Math.random().toString(36).substr(2, 9) + Math.floor(Date.now() / 3).toString(36);
}

export async function POST(request: Request) {
    if (REDIS_READONLY) {
        return NextResponse.json({ error: true, message: 'Salt okunur mod.' }, { status: 503 });
    }
    try {
        const { tableId, sessionId, urlSessionId, locationVerified, pinCode, rev } = await request.json();

        // Versiyon kontrolü: istemci zaten güncelse büyük veriyi gönderme.
        // rev yoksa (ilk yükleme) her zaman tam veri döneriz.
        let currentRev = await getTablesRev();
        if (rev !== undefined && rev !== null && Number(rev) === currentRev) {
            return new Response(null, {
                status: 204,
                headers: { 'x-tables-rev': String(currentRev), 'Cache-Control': 'no-store' },
            });
        }

        let db: any = await redis.get('aspava:tables');
        
        if (!db || !db.tables) {
            db = { tables: {} };
            for(let i=1; i<=10; i++) db.tables[i.toString()] = { sessionId: null, orders: [], lastActivity: null };
        }
        
        // ÖNEMLİ: Burada sadece bellekte temizlik yapıyoruz.
        // Okuma amaçlı dallarda sonucu Redis'e YAZMIYORUZ; aksi halde aynı anda
        // yapılan "masaya sipariş ekle" yazmasının üzerine eski veri yazılır.
        cleanInactiveTablesDetail(db);

        const respond = async (payload: any, status = 200) => {
            return NextResponse.json({ ...payload, rev: currentRev }, {
                status,
                headers: { 'Cache-Control': 'no-store' },
            });
        };

        // Veriyi kalıcılaştır + revision'ı artır (yalnızca gerçek mutasyonlarda).
        const persist = async () => {
            await redis.set('aspava:tables', db);
            currentRev = await bumpTableRevisions();
        };

        if (!tableId) {
            const targetSession = urlSessionId || sessionId;
            if (!targetSession) {
                return respond({ error: 'Geçersiz oturum.' }, 400);
            }
            let foundTableId = null;
            for (const tId in db.tables) {
                if (db.tables[tId].sessionId === targetSession) {
                    foundTableId = tId;
                    break;
                }
            }
            if (foundTableId) {
                // Eğer kişinin cookie'si session ile aynıysa (zaten önceden doğrulanmış sahibi)
                if (sessionId === targetSession) {
                    return respond({
                        success: true,
                        tableId: foundTableId,
                        joinedSessionId: targetSession,
                        orders: db.tables[foundTableId].orders,
                        isOwner: true
                    });
                }
                
                // Eğer kişi linkten geliyorsa ve sahibi değilse (Sadece İnceleme modu)
                return respond({ success: true, tableId: foundTableId, orders: db.tables[foundTableId].orders, isOwner: false });
            } else {
                return respond({ error: 'Bu oturum kapatılmış veya geçersiz.' }, 404);
            }
        }

        if (!db.tables[tableId]) {
            return respond({ error: 'Masa bulunamadı' }, 404);
        }

        // Masa taşındıysa (eski masadan istek geliyorsa ama session başka masadaysa)
        if (sessionId) {
            let movedToTableId = null;
            for (const tId in db.tables) {
                if (tId !== tableId && db.tables[tId].sessionId === sessionId) {
                    movedToTableId = tId;
                    break;
                }
            }
            if (movedToTableId) {
                return respond({
                    success: true,
                    tableId: movedToTableId,
                    tableMoved: movedToTableId,
                    joinedSessionId: sessionId,
                    orders: db.tables[movedToTableId].orders,
                    isOwner: true
                });
            }
        }

        // Eğer masa boşsa: İlk giren kişi masa sahibi olur
        if (!db.tables[tableId].sessionId) {
            const newSession = generateUUID();
            db.tables[tableId].sessionId = newSession;
            db.tables[tableId].orders = [];
            db.tables[tableId].lastActivity = Date.now();
            await persist();
            
            // Masaya ilk giris yapildi, admini bilgilendir
            await triggerPusherEdge('admin-channel', 'refresh-admin', { action: 'table_opened', tableId });

            return respond({ success: true, tableId, joinedSessionId: newSession, orders: [], isOwner: true });
        }

        // Eğer masa doluysa ve gelen kişinin çerezi (cookie) eşleşiyorsa (Masa sahibi)
        if (db.tables[tableId].sessionId === sessionId) {
            return respond({ success: true, tableId, joinedSessionId: db.tables[tableId].sessionId, orders: db.tables[tableId].orders, isOwner: true });
        }

        // Eğer masa doluysa ama gelen kişinin cookie'si farklıysa/yoksa (Sadece inceleme modu)
        return respond({ success: true, tableId, orders: db.tables[tableId].orders, isOwner: false });

    } catch (error) {
        return NextResponse.json({ error: 'Server error' }, { status: 500 });
    }
}
