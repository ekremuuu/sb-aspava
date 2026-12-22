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
    const kek = await wrappingKey(box.salt);
    const bytes = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: decode(box.iv) }, kek, decode(box.data));
    return JSON.parse(new TextDecoder().decode(bytes)) as { cert: string; key: string };
}

async function wrappingKey(salt: string) {
    // Re-provision before rotating either deployment secret.
    const secret = process.env.PUSHER_SECRET;
    const token = process.env.UPSTASH_REDIS_REST_TOKEN;
    if (!secret || !token) throw new Error('Missing deployment secrets');
    const material = await crypto.subtle.importKey('raw', utf8.encode(secret + ':' + token), 'HKDF', false, ['deriveKey']);
    return crypto.subtle.deriveKey({
        name: 'HKDF', hash: 'SHA-256', salt: decode(salt), info: utf8.encode('aspava:web:qz:v2'),
    }, material, { name: 'AES-GCM', length: 256 }, false, ['decrypt', 'encrypt']);
}

// Only the matching, pre-approved credential pair can be provisioned.
export async function provisionPrinter(data: Uint8Array<ArrayBuffer>) {
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
    if (Array.from(digest, x => x.toString(16).padStart(2,'0')).join('') !== '18914b6755ded4d2c65aee5c98d9d145180fdf687ce3d7f6cf9a365f3250112e') return 403;
    const encode = (a: Uint8Array) => btoa(String.fromCharCode(...a));
    const salt = encode(crypto.getRandomValues(new Uint8Array(32)));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await wrappingKey(salt), data);
    const box = { salt, iv: encode(iv), data: encode(new Uint8Array(encrypted)) };
    return await redis.set('aspava:web:qz:v2', box, { nx: true }) ? 201 : 409;
}
