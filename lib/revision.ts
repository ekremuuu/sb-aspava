import { redis } from './redis';

// Küçük "versiyon" sayaçları. Polling yapan istemciler önce sadece bu
// minik anahtarları okur; değer değişmediyse büyük veri hiç çekilmez.
// Upstash bandwidth'i yanıt boyutu üzerinden hesapladığı için bu, asıl
// kazancı sağlayan mekanizmadır.

export const ADMIN_REV_KEY = 'aspava:rev:admin';
export const TABLES_REV_KEY = 'aspava:rev:tables';
export const FEEDBACKS_REV_KEY = 'aspava:rev:feedbacks';

export async function getAdminRev(): Promise<number> {
    const value = await redis.get<number | string>(ADMIN_REV_KEY);
    return Number(value) || 0;
}

export async function getTablesRev(): Promise<number> {
    const value = await redis.get<number | string>(TABLES_REV_KEY);
    return Number(value) || 0;
}

export async function getFeedbacksRev(): Promise<number> {
    const value = await redis.get<number | string>(FEEDBACKS_REV_KEY);
    return Number(value) || 0;
}

/**
 * Masa (tablo) verisi değiştiğinde çağrılır.
 * Hem QR istemcilerinin hem admin panelinin görmesi gereken bir değişikliktir.
 * Güncel tables rev değerini döner.
 */
export async function bumpTableRevisions(): Promise<number> {
    const [tablesRev] = await Promise.all([
        redis.incr(TABLES_REV_KEY),
        redis.incr(ADMIN_REV_KEY),
    ]);
    return Number(tablesRev) || 0;
}

/**
 * Sadece admin panelini ilgilendiren (masa verisi dışındaki) değişiklikler.
 */
export async function bumpAdminRevision(): Promise<number> {
    const rev = await redis.incr(ADMIN_REV_KEY);
    return Number(rev) || 0;
}

/**
 * Feedback yazıldığında çağrılır.
 */
export async function bumpFeedbackRevisions(): Promise<number> {
    const [feedbacksRev] = await Promise.all([
        redis.incr(FEEDBACKS_REV_KEY),
        redis.incr(ADMIN_REV_KEY),
    ]);
    return Number(feedbacksRev) || 0;
}
