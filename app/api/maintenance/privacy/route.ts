export const runtime = 'edge';
export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { retainedFeedback } from '@/lib/feedbackStore';
import { safeEqual } from '@/lib/panelAuth';
import { REDIS_READONLY } from '@/lib/redis';
import { readActiveTables } from '@/lib/tableStore';

export async function GET(request: Request) {
    const secret = process.env.CRON_SECRET?.trim();
    const authorization = request.headers.get('authorization') || '';
    if (!secret || !await safeEqual(authorization, `Bearer ${secret}`)) {
        return new Response(null, { status: 401 });
    }
    if (REDIS_READONLY) return new Response(null, { status: 503 });

    const results = await Promise.allSettled([readActiveTables(), retainedFeedback()]);
    const ok = results.every((result) => result.status === 'fulfilled');
    return NextResponse.json({ ok }, { status: ok ? 200 : 503, headers: { 'Cache-Control': 'no-store' } });
}
