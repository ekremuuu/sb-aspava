export const runtime = 'edge';
import { NextResponse } from 'next/server';
import { isPanelAuthenticated } from '@/lib/panelAuth';
import { retainedFeedback } from '@/lib/feedbackStore';

export async function GET() {
    if (!(await isPanelAuthenticated())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    try {
        const { feedbacks, rev } = await retainedFeedback();
        return NextResponse.json({ feedbacks, rev }, {
            headers: { 'Cache-Control': 'no-store' },
        });
    } catch (error) {
        return NextResponse.json({ error: 'Server error' }, { status: 500 });
    }
}
