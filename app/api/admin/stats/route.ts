export const runtime = 'edge';
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { redis } from '@/lib/redis';

/**
 * Popüler ürün istatistikleri.
 * Büyük `aspava:orderLog` dizisini her seferinde okumak yerine küçük
 * `aspava:stats:v1` hash'inden okunur. Hash boşsa (migrasyon çalışmamışsa)
 * bir kereliğine orderLog'dan hesaplanır ve hash'e yazılır.
 */
export async function GET() {
    const cookieStore = await cookies();
    const auth = cookieStore.get('admin_auth');
    if (!auth || auth.value !== 'true') return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    try {
        let counts: Record<string, number> = {};

        const raw = await redis.hgetall<Record<string, number | string>>('aspava:stats:v1');
        if (raw && Object.keys(raw).length > 0) {
            for (const name in raw) counts[name] = Number(raw[name]) || 0;
        } else {
            // Tek seferlik fallback: büyük logdan hesapla ve küçük hash'e yaz.
            const rawLog: any = await redis.get('aspava:orderLog');
            const log = Array.isArray(rawLog) ? rawLog : [];
            for (const entry of log) {
                for (const item of (entry.items || [])) {
                    if (!item?.name) continue;
                    counts[item.name] = (counts[item.name] || 0) + (Number(item.qty) || 1);
                }
            }
            if (Object.keys(counts).length > 0) {
                try {
                    await redis.hset('aspava:stats:v1', counts);
                } catch {}
            }
        }

        return NextResponse.json({ counts }, {
            headers: { 'Cache-Control': 'no-store' },
        });
    } catch (error) {
        return NextResponse.json({ error: 'Server error' }, { status: 500 });
    }
}
