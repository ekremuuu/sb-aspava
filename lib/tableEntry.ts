import { redis } from './redis';

async function entrySecret() {
    const configured = process.env.PANEL_SESSION_SECRET?.trim();
    if (configured && configured.length >= 32) return configured;
    const key = 'aspava:qr:entry-key:v1';
    const stored = await redis.get<string>(key);
    if (stored) return stored;
    const candidate = crypto.randomUUID() + crypto.randomUUID();
    if (await redis.set(key, candidate, { nx: true })) return candidate;
    const winner = await redis.get<string>(key);
    if (!winner) throw new Error('Masa anahtarı alınamadı.');
    return winner;
}

export async function tableCodes(ids: string[]) {
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey('raw', encoder.encode(await entrySecret()), {name:'HMAC', hash:'SHA-256'}, false, ['sign']);
    return Object.fromEntries(await Promise.all(ids.map(async id => {
        const bytes = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode('qr-entry-v1:' + id)));
        return [id, btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')];
    })));
}
