export const runtime = 'edge';
import { NextResponse } from 'next/server';
import { isPanelAuthenticated } from '@/lib/panelAuth';
import { redis } from '@/lib/redis';
import { getFeedbacksRev } from '@/lib/revision';

export async function GET() {
    if (!(await isPanelAuthenticated())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    try {
        const rawFeedbacks: any = await redis.get('aspava:feedbacks');
        const feedbacks = Array.isArray(rawFeedbacks) ? rawFeedbacks : [];
        const rev = await getFeedbacksRev();
        return NextResponse.json({ feedbacks, rev }, {
            headers: { 'Cache-Control': 'no-store' },
        });
    } catch (error) {
        return NextResponse.json({ error: 'Server error' }, { status: 500 });
    }
}
