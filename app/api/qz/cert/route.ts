export const runtime = 'edge';
export const dynamic = 'force-dynamic';
export async function GET() {
    if (process.env.NEXT_PUBLIC_MOBILE_ENABLED !== '1') return new Response(null, {status: 503});
    const response = await fetch('https://api.sbaspava.com/api/printer/certificate', {redirect:'manual'});
    return new Response(response.body, {status:response.status, headers:{'Content-Type':'text/plain', 'Cache-Control':'no-store'}});
}
