export const runtime = 'edge';
import { NextResponse } from 'next/server';
import { isPanelAuthenticated } from '@/lib/panelAuth';
import { redis, REDIS_READONLY } from '@/lib/redis';
import { ADMIN_REV_KEY, TABLES_REV_KEY, FEEDBACKS_REV_KEY } from '@/lib/revision';

/**
 * Additive, idempotent migrasyon.
 * - Eksik rev anahtarlarını başlatır (varsa dokunmaz).
 * - `aspava:stats:v1` hash'i boşsa mevcut orderLog'dan bir kez üretir.
 * - Mevcut orderLog / feedbacks / tables verisine DOKUNMAZ.
 * Birden Fazla kez çalıştırılabilir.
 */
export async function POST() {
    if (!(await isPanelAuthenticated())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    if (REDIS_READONLY) return NextResponse.json({ error: 'Salt okunur mod.' }, { status: 503 });
    try {
        const created: string[] = [];

        for (const key of [ADMIN_REV_KEY, TABLES_REV_KEY, FEEDBACKS_REV_KEY]) {
            const result = await redis.set(key, 1, { nx: true });
            if (result !== null) created.push(key);
        }

        let statsWritten = false;
        const existingCount = await redis.hlen('aspava:stats:v1');
        if (Number(existingCount) === 0) {
            const rawLog: any = await redis.get('aspava:orderLog');
            const log = Array.isArray(rawLog) ? rawLog : [];
            const counts: Record<string, number> = {};
            for (const entry of log) {
                for (const item of (entry.items || [])) {
                    if (!item?.name) continue;
                    counts[item.name] = (counts[item.name] || 0) + (Number(item.qty) || 1);
                }
            }
            if (Object.keys(counts).length > 0) {
                await redis.hset('aspava:stats:v1', counts);
                statsWritten = true;
            }
        }

        return NextResponse.json({
            success: true,
            revKeysCreated: created,
            statsWritten,
            message: 'Migrasyon tamamlandı. Mevcut veriler korundu.',
        });
    } catch (error: any) {
        return NextResponse.json({ error: error?.message || 'Server error' }, { status: 500 });
    }
}
