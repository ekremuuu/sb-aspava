import { tableCodes } from '@/lib/tableEntry';
import { safeEqual } from '@/lib/panelAuth';
export const runtime = 'edge';
import { NextRequest, NextResponse } from 'next/server';
import { REDIS_READONLY, TABLE_IDLE_SECONDS, TABLE_SESSION_COOKIE } from '@/lib/redis';
import { sendRefreshSignal } from '@/lib/pusher';
import { TABLES_REV_KEY } from '@/lib/revision';
import { getActiveTableRevision, readActiveTables, saveTables } from '@/lib/tableStore';

function orderSummaries(orders: any[]) {
    return orders.map(({ status, timestamp, items }) => ({
        status, timestamp,
        items: items.map(({ name, qty, price }: any) => ({ name, qty, price })),
    }));
}

export async function POST(request: NextRequest) {
    if (REDIS_READONLY) {
        return NextResponse.json({ error: true, message: 'Salt okunur mod.' }, { status: 503 });
    }
    try {
        const { tableId, urlSessionId, rev, entryCode } = await request.json();
        const sessionId = request.cookies.get(TABLE_SESSION_COOKIE)?.value;

        // Versiyon kontrolü: istemci zaten güncelse büyük veriyi gönderme.
        // rev yoksa (ilk yükleme) her zaman tam veri döneriz.
        let currentRev = await getActiveTableRevision(TABLES_REV_KEY);
        if (sessionId && rev !== undefined && rev !== null && Number(rev) === currentRev) {
            return new Response(null, {
                status: 204,
                headers: { 'x-tables-rev': String(currentRev), 'Cache-Control': 'no-store' },
            });
        }

        let { db, revision } = await readActiveTables();
        currentRev = revision;

        if (!db || !db.tables) {
            db = { tables: {} };
            for(let i=1; i<=10; i++) db.tables[i.toString()] = { sessionId: null, orders: [], lastActivity: null };
        }

        const respond = (payload: any, status = 200, ownerSession?: string, maxAge = TABLE_IDLE_SECONDS) => {
            const response = NextResponse.json({ ...payload, rev: currentRev }, {
                status,
                headers: { 'Cache-Control': 'no-store' },
            });
            if (ownerSession !== undefined) {
                response.cookies.set(TABLE_SESSION_COOKIE, ownerSession, {
                    httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production',
                    path: '/', maxAge,
                });
            }
            return response;
        };

        const ownerResponse = (id: string, token: string) => {
            const table = db.tables[id];
            const idleFor = Math.floor((Date.now() - table.lastActivity) / 1000);
            return respond({ success: true, tableId: id, orders: orderSummaries(table.orders), isOwner: true },
                200, token, Math.min(TABLE_IDLE_SECONDS, Math.max(0, TABLE_IDLE_SECONDS - idleFor)));
        };

        if (!tableId) {
            const targetSession = urlSessionId || sessionId;
            if (!targetSession) {
                return respond({ error: 'Bu oturum kapatılmış veya geçersiz.' }, 404);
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
                    return ownerResponse(foundTableId, targetSession);
                }

                // Eğer kişi linkten geliyorsa ve sahibi değilse (Sadece İnceleme modu)
                return respond({ success: true, tableId: foundTableId, orders: [], isOwner: false });
            } else {
                return respond({ error: 'Bu oturum kapatılmış veya geçersiz.' }, 404, targetSession === sessionId ? '' : undefined, 0);
            }
        }

        if (typeof tableId !== 'string' || !Object.hasOwn(db.tables, tableId)) {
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
                return ownerResponse(movedToTableId, sessionId);
            }
        }

        // Eğer masa boşsa: İlk giren kişi masa sahibi olur
        if (!db.tables[tableId].sessionId) {
            const expected = (await tableCodes([tableId]))[tableId];
            if (!expected || typeof entryCode !== 'string' || !await safeEqual(entryCode, expected)) {
                return respond({ success: true, tableId, orders: [], isOwner: false });
            }
            const newSession = crypto.randomUUID();
            db.tables[tableId].sessionId = newSession;
            db.tables[tableId].orders = [];
            db.tables[tableId].lastActivity = Date.now();
            const updatedRevision = await saveTables(db, revision);
            if (!updatedRevision) {
                return NextResponse.json({ error: 'Masa güncelleniyor. Tekrar deneyin.' }, { status: 409 });
            }
            currentRev = updatedRevision;

            // Masaya ilk giris yapildi, admini bilgilendir
            await sendRefreshSignal('admin');

            return ownerResponse(tableId, newSession);
        }

        // Eğer masa doluysa ve gelen kişinin çerezi (cookie) eşleşiyorsa (Masa sahibi)
        if (db.tables[tableId].sessionId === sessionId) {
            return ownerResponse(tableId, sessionId);
        }

        // Eğer masa doluysa ama gelen kişinin cookie'si farklıysa/yoksa (Sadece inceleme modu)
        return respond({ success: true, tableId, orders: [], isOwner: false });

    } catch (error) {
        return NextResponse.json({ error: 'Server error' }, { status: 500 });
    }
}
