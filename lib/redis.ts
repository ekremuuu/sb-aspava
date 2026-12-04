import { Redis } from '@upstash/redis';

export const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL || '',
  token: process.env.UPSTASH_REDIS_REST_TOKEN || '',
});

/**
 * Canlı veritabanı paylaşımlı olduğu için, paneli sadece GÖRÜNTÜLEME modunda
 * çalıştırmak istediğimizde `REDIS_READONLY=1` verilir. Bu modda yalnızca
 * okuma uçları kullanılmalı; yazma yapan yollar erken çıkar.
 */
export const REDIS_READONLY = process.env.REDIS_READONLY === '1';

/**
 * Pasif masaları temizler.
 * Sonucu tableStore sürüm kontrolüyle Redis'e yazar.
 */
export const TABLE_IDLE_SECONDS = 2 * 60 * 60;
export const TABLE_SESSION_COOKIE = 'aspava_session';

export const cleanInactiveTablesDetail = (db: any, now = Date.now()) => {
    if (!db || !db.tables) return { changed: false, closed: false, initialized: false };
    let closed = false;
    let initialized = false;

    for (const tId in db.tables) {
        const table = db.tables[tId];
        if (table.sessionId) {
            if (!table.lastActivity) {
                // Mevcut masaların kapanmaması için şu anki zamanı ata
                table.lastActivity = now;
                initialized = true;
            } else if (now - table.lastActivity >= TABLE_IDLE_SECONDS * 1000) {
                table.sessionId = null;
                table.orders = [];
                table.lastActivity = null;
                if (db.pendingOrders) {
                    db.pendingOrders = db.pendingOrders.filter((o: any) => String(o.tableId) !== tId);
                }
                closed = true;
            }
        }
    }
    return { changed: closed || initialized, closed, initialized };
};
