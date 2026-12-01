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
 * NOT: `changed` true olsa bile bu fonksiyon SADECE bellek üzerinde değişiklik yapar.
 * Okuma amaçlı isteklerde (polling) sonucu Redis'e yazmak, aynı anda yapılan
 * "masaya sipariş ekle" gibi yazmaların üzerine eski veriyi yazar (lost update).
 * Bu yüzden temizlik sonucunu yalnızca gerçek bir mutasyonla birlikte kaydedin.
 */
export const cleanInactiveTablesDetail = (db: any) => {
    if (!db || !db.tables) return { changed: false, closed: false, initialized: false };
    const TWO_HOURS_MS = 2 * 60 * 60 * 1000;
    const now = Date.now();
    let closed = false;
    let initialized = false;

    for (const tId in db.tables) {
        const table = db.tables[tId];
        if (table.sessionId) {
            if (!table.lastActivity) {
                // Mevcut masaların kapanmaması için şu anki zamanı ata
                table.lastActivity = now;
                initialized = true;
            } else if (now - table.lastActivity > TWO_HOURS_MS) {
                table.sessionId = null;
                table.orders = [];
                table.lastActivity = null;
                if (db.pendingOrders) {
                    db.pendingOrders = db.pendingOrders.filter((o: any) => o.tableId !== tId);
                }
                closed = true;
            }
        }
    }
    return { changed: closed || initialized, closed, initialized };
};

export const cleanInactiveTables = (db: any) => cleanInactiveTablesDetail(db).changed;
