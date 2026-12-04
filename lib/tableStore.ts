import { cleanInactiveTablesDetail, redis, REDIS_READONLY, TABLE_IDLE_SECONDS } from './redis';
import { ADMIN_REV_KEY, TABLES_REV_KEY } from './revision';

const DATA_KEY = 'aspava:tables';
const EXPIRY_KEY = 'aspava:tables:next-expiry';

export async function saveTables(db: any, revision: number): Promise<number> {
    const deadlines = Object.values<{ sessionId?: string; lastActivity?: number }>(db.tables ?? {})
        .filter((table) => table.sessionId && table.lastActivity)
        .map((table) => Number(table.lastActivity) + TABLE_IDLE_SECONDS * 1000);
    const nextExpiry = deadlines.length ? Math.min(...deadlines) : 0;

    // İki istek aynı sürümü okuduysa yalnızca birinin değişikliği kabul edilir.
    return Number(await redis.eval(`
        if (redis.call('GET', KEYS[2]) or '0') ~= ARGV[1] then return 0 end
        redis.call('SET', KEYS[1], ARGV[2])
        redis.call('SET', KEYS[3], ARGV[3])
        redis.call('INCR', KEYS[4])
        return redis.call('INCR', KEYS[2])
    `, [DATA_KEY, TABLES_REV_KEY, EXPIRY_KEY, ADMIN_REV_KEY], [String(revision), JSON.stringify(db), String(nextExpiry)]));
}

export async function readActiveTables() {
    for (let attempt = 0; attempt < 3; attempt += 1) {
        const [db, storedRevision, expiry] = await redis.mget<[any, number | null, number | null]>(DATA_KEY, TABLES_REV_KEY, EXPIRY_KEY);
        const revision = Number(storedRevision) || 0;
        if (!db) return { db, revision };
        const { changed } = cleanInactiveTablesDetail(db);
        if (REDIS_READONLY || (!changed && expiry !== null)) return { db, revision };
        const updatedRevision = await saveTables(db, revision);
        if (updatedRevision) return { db, revision: updatedRevision };
    }
    throw new Error('Masa verisi güncelleniyor.');
}

export async function getActiveTableRevision(revisionKey: string): Promise<number> {
    const [revision, expiry] = await redis.mget<[number | null, number | null]>(revisionKey, EXPIRY_KEY);
    if (!REDIS_READONLY && (expiry === null || (expiry > 0 && expiry <= Date.now()))) {
        await readActiveTables();
        return Number(await redis.get(revisionKey)) || 0;
    }
    return Number(revision) || 0;
}
