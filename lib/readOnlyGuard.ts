import { NextResponse } from 'next/server';

/**
 * Canlı Redis paylaşımlı olduğu için panel "salt okunur" modda çalıştırılabilir.
 * `REDIS_READONLY=1` iken tüm yazma uçları 503 döner; veri asla değişmez.
 */
export function readOnlyGuard() {
    if (process.env.REDIS_READONLY !== '1') return null;
    return NextResponse.json(
        { error: true, message: 'Panel salt okunur modda. Veri değişikliği kapalı.' },
        { status: 503 },
    );
}
