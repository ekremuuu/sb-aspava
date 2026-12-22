import { redis } from './redis';

const decode = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const utf8 = new TextEncoder();
type Envelope = { salt: string; iv: string; data: string };

export async function printerCredentials() {
    const cert = process.env.QZ_CERTIFICATE?.replace(/\\n/g, '\n').trim();
    const key = process.env.QZ_PRIVATE_KEY;
    if (cert && key) return { cert, key };
    if (cert || key) throw new Error('Incomplete QZ configuration');
    const box = await redis.get<Envelope>('aspava:web:qz:v2');
    if (!box) return null;
    // Re-provision before rotating either deployment secret.
    const secret = process.env.PUSHER_SECRET;
    const token = process.env.UPSTASH_REDIS_REST_TOKEN;
    if (!secret || !token) throw new Error('Missing deployment secrets');
    const material = await crypto.subtle.importKey('raw', utf8.encode(secret + ':' + token), 'HKDF', false, ['deriveKey']);
    const kek = await crypto.subtle.deriveKey({
        name: 'HKDF', hash: 'SHA-256', salt: decode(box.salt), info: utf8.encode('aspava:web:qz:v2'),
    }, material, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    const bytes = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: decode(box.iv) }, kek, decode(box.data));
    return JSON.parse(new TextDecoder().decode(bytes)) as { cert: string; key: string };
}
