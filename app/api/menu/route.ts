export const runtime = 'edge';
export const revalidate = 60;
import { NextResponse } from 'next/server';
import { isPanelAuthenticated } from '@/lib/panelAuth';
import { redis, REDIS_READONLY } from '@/lib/redis';

export async function GET() {
    try {
        let menuData = await redis.get('aspava:menu');
        if (!menuData) menuData = {}; // Varsayılan boş veya seed data kullanabiliriz
        // Menü nadiren değişir: CDN/tarayıcı cache'i ile Redis okumalarını azalt.
        return NextResponse.json(menuData, {
            headers: {
                'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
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
        await redis.set('aspava:menu', newMenuData);
        return NextResponse.json({ success: true });
    } catch (error) {
        return NextResponse.json({ error: 'Failed to write menu data' }, { status: 500 });
    }
}
