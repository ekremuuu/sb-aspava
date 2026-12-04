export const runtime = 'edge';
export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { isPanelAuthenticated } from '@/lib/panelAuth';
import { redis, REDIS_READONLY } from '@/lib/redis';
import { readActiveTables, saveTables } from '@/lib/tableStore';
import menuData from '../../../data/menu.json';

export async function GET() {
    if (!(await isPanelAuthenticated())) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (REDIS_READONLY) {
        return NextResponse.json({ error: true, message: 'Panel salt okunur modda.' }, { status: 503 });
    }
    try {
        const existingMenu = await redis.get('aspava:menu');
        if (!existingMenu) {
            await redis.set('aspava:menu', menuData);
        }

        const { db: existingTables, revision } = await readActiveTables();
        if (!existingTables) {
            let tablesData = { tables: {} as any, pendingOrders: [], settings: { autoApprove: false } };
            for(let i=1; i<=10; i++) tablesData.tables[i.toString()] = { sessionId: null, orders: [], lastActivity: null };
            await saveTables(tablesData, revision);
        }

        return NextResponse.json({ success: true, message: 'Eksik veriler Redis e aktarıldı (Varolan veriler korundu)!' });
    } catch (error: any) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}
