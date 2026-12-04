import { redis, REDIS_READONLY } from './redis';
import { FEEDBACKS_REV_KEY } from './revision';

const FEEDBACK_KEY = 'aspava:feedbacks';
const RETENTION_SECONDS = 30 * 24 * 60 * 60;

type Feedback = { rating: number; comment: string; timestamp: string; tableId?: string };

export async function retainedFeedback(entry?: Feedback) {
    for (let attempt = 0; attempt < 3; attempt += 1) {
        const [stored, version] = await redis.mget<[Feedback[] | null, number | null]>(FEEDBACK_KEY, FEEDBACKS_REV_KEY);
        const rows = Array.isArray(stored) ? stored : [];
        const now = Date.now();
        const cutoff = now - RETENTION_SECONDS * 1000;
        const feedbacks = rows.filter(({ timestamp }) => Date.parse(timestamp) > cutoff)
            .map(({ rating, comment, timestamp }) => ({ rating, comment, timestamp }));
        const changed = rows.length > 100 || rows.length !== feedbacks.length || rows.some((row) => 'tableId' in row);
        if (entry) feedbacks.unshift(entry);
        feedbacks.length = Math.min(100, feedbacks.length);

        const rev = Number(version) || 0;
        if (REDIS_READONLY || (!entry && !changed)) return { feedbacks, rev };

        const remaining = Math.max(0, ...feedbacks.map(({ timestamp }) => Date.parse(timestamp) - cutoff));
        const updated = Number(await redis.eval(`
            if (redis.call('GET', KEYS[2]) or '0') ~= ARGV[1] then return 0 end
            if tonumber(ARGV[3]) > 0 then
                redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[3])
            else
                redis.call('DEL', KEYS[1])
            end
            return redis.call('INCR', KEYS[2])
        `, [FEEDBACK_KEY, FEEDBACKS_REV_KEY], [String(rev), JSON.stringify(feedbacks), String(Math.ceil(remaining / 1000))]));
        if (updated) return { feedbacks, rev: updated };
    }
    throw new Error('Değerlendirmeler güncelleniyor.');
}
