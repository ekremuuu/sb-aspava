export const runtime = 'edge';
import { adminApi } from '@/lib/adminApi';
export async function POST(request: Request) {
    const body = await request.json().catch(() => null);
    if (typeof body?.request !== 'string' || !/^[a-f0-9]{64}$/i.test(body.request)) return new Response(null, {status:400});
    return adminApi('/api/admin/printer/sign', {method:'POST', body:JSON.stringify({request:body.request})});
}
