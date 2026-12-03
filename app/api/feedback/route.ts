export const runtime = 'edge';
import { NextResponse } from 'next/server';
import { checkLoginRate, clientIp } from '@/lib/panelAuth';
import { redis, REDIS_READONLY } from '@/lib/redis';
import { bumpFeedbackRevisions } from '@/lib/revision';

export async function POST(request: Request) {
    if (REDIS_READONLY) {
        return NextResponse.json({ error: true, message: 'Salt okunur mod.' }, { status: 503 });
    }
    try {
        const ip = clientIp(request);
        const limit = checkLoginRate(`fb:${ip}`, 10, 15 * 60_000);
        if (!limit.ok) {
            return NextResponse.json(
                { error: 'Çok fazla değerlendirme gönderildi. Lütfen biraz bekleyin.' },
                { status: 429, headers: { 'Retry-After': String(limit.retryAfter) } },
            );
        }

        const body = await request.json();
        const rating = Number(body?.rating);
        if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
            return NextResponse.json({ error: 'Geçerli bir puan gerekli (1-5)' }, { status: 400 });
        }

        const comment = typeof body?.comment === 'string'
            ? body.comment.replace(/\s+/g, ' ').trim().slice(0, 300)
            : '';
        const tableId = typeof body?.tableId === 'string' || typeof body?.tableId === 'number'
            ? String(body.tableId).replace(/\s+/g, ' ').trim().slice(0, 20) || 'Bilinmiyor'
            : 'Bilinmiyor';

        const rawLog: any = await redis.get('aspava:feedbacks');
        const feedbacks: any[] = Array.isArray(rawLog) ? rawLog : [];
        
        feedbacks.unshift({
            rating,
            comment,
            tableId,
            timestamp: new Date().toISOString()
        });

        // Keep last 100 feedbacks
        if (feedbacks.length > 100) feedbacks.length = 100;
        
        await redis.set('aspava:feedbacks', feedbacks);
        await bumpFeedbackRevisions();

        return NextResponse.json({ success: true });
    } catch (error) {
        return NextResponse.json({ error: 'Server error' }, { status: 500 });
    }
}
