export const runtime = 'edge';
export const dynamic = 'force-dynamic';
export function GET() {
    return fetch('https://api.sbaspava.com/api/printer/certificate', {cache:'no-store', redirect:'error'});
}
