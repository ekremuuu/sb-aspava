export const runtime = 'edge';
import { menuWithResolvedPhotos, publicMenu } from '@/lib/menuView';
import { NextResponse } from 'next/server';
import { isPanelAuthenticated } from '@/lib/panelAuth';
import { redis, REDIS_READONLY } from '@/lib/redis';

export async function GET(request: Request) {
    try {
        const panel = new URL(request.url).searchParams.get('view') === 'panel';
        if (panel && !await isPanelAuthenticated()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        const menuData = await redis.get<Record<string, any>>('aspava:menu');
        return NextResponse.json(panel ? menuWithResolvedPhotos(menuData) : publicMenu(menuData), {
            headers: {
                'Cache-Control': panel || new URL(request.url).searchParams.has('refresh') ? 'private, no-store' : 'public, s-maxage=60, stale-while-revalidate=300',
            },
        });
    } catch (error) {
        return NextResponse.json({ error: 'Failed to read menu data' }, { status: 500 });
    }
}

export async function POST(request: Request) {
    if (!(await isPanelAuthenticated())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (REDIS_READONLY) return NextResponse.json({ error: true, message: 'Panel salt okunur modda.' }, { status: 503 });

    try {
        const newMenuData = await request.json();
        await redis.set('aspava:menu', menuWithResolvedPhotos(newMenuData));
        return NextResponse.json({ success: true });
    } catch (error) {
        return NextResponse.json({ error: 'Failed to write menu data' }, { status: 500 });
    }
}
