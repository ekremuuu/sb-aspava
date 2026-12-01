export const runtime = 'edge';
import { NextResponse } from 'next/server';
import { redis, REDIS_READONLY } from '@/lib/redis';
import { bumpFeedbackRevisions } from '@/lib/revision';

export async function POST(request: Request) {
    if (REDIS_READONLY) {
        return NextResponse.json({ error: true, message: 'Salt okunur mod.' }, { status: 503 });
    }
    try {
        const { rating, comment, tableId } = await request.json();
        if (!rating || typeof rating !== 'number' || rating < 1 || rating > 5) {
            return NextResponse.json({ error: 'Geçerli bir puan gerekli (1-5)' }, { status: 400 });
        }

        const rawLog: any = await redis.get('aspava:feedbacks');
        const feedbacks: any[] = Array.isArray(rawLog) ? rawLog : [];
        
        feedbacks.unshift({
            rating,
            comment,
            tableId: tableId || 'Bilinmiyor',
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
