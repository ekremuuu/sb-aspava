/**
 * Panel oturum çerezi için imzalı jeton.
 *
 * Eski sürümde çerez değeri düz `true` idi; bu, çerezi elle yazarak girişin
 * atlanabilmesi anlamına geliyordu. Artık jeton HMAC ile imzalanır ve son
 * kullanma zamanı içerir. Yönetim paneli müşteri kişisel verisi gösterdiği
 * için bu kontrol KVKK açısından yetkisiz erişimi engeller.
 */

import { cookies } from 'next/headers';

const COOKIE_NAME = 'admin_auth';

function secret(): string {
  // Panel şifresi zaten sunucuda tanımlı; ayrı bir sır verilirse o kullanılır.
  return process.env.PANEL_SESSION_SECRET || process.env.PANEL_PASSWORD || 'sbaspava-panel-dev-secret';
}

function toBase64Url(bytes: ArrayBuffer | Uint8Array): string {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = '';
  for (const byte of view) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function sign(payload: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret()),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  return toBase64Url(signature);
}

export async function safeEqual(a: string, b: string): Promise<boolean> {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let index = 0; index < a.length; index += 1) diff |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return diff === 0;
}

export function clientIp(request: Request): string {
  const cfIp = request.headers.get('cf-connecting-ip');
  if (cfIp && cfIp.trim()) return cfIp.trim();
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return request.headers.get('x-real-ip') || 'unknown';
}

/** Yeni oturum jetonu üretir. `ttlSeconds` varsayılan 12 saat. */
export async function createSessionToken(ttlSeconds = 60 * 60 * 12): Promise<string> {
  const expiresAt = String(Date.now() + ttlSeconds * 1000);
  const signature = await sign(expiresAt);
  return `${expiresAt}.${signature}`;
}

export async function isValidSessionToken(token: string | undefined | null): Promise<boolean> {
  if (!token) return false;
  const [expiresAt, signature] = token.split('.');
  if (!expiresAt || !signature) return false;
  if (!/^\d+$/.test(expiresAt)) return false;
  if (Number(expiresAt) <= Date.now()) return false;
  const expected = await sign(expiresAt);
  return safeEqual(expected, signature);
}

export const SESSION_COOKIE = COOKIE_NAME;
export const SESSION_TTL_SECONDS = 60 * 60 * 12;

/** Panel API rotalarının kullandığı ortak oturum kontrolü. */
export async function isPanelAuthenticated(): Promise<boolean> {
  const cookieStore = await cookies();
  return isValidSessionToken(cookieStore.get(SESSION_COOKIE)?.value);
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'strict' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  };
}

/** Basit bellek içi giriş denemesi sınırlayıcı (kaba kuvvet koruması). */
const attempts = new Map<string, { count: number; resetAt: number }>();
const MAX_ATTEMPT_BUCKETS = 2000;

export function checkLoginRate(ip: string, limit = 8, windowMs = 10 * 60_000): { ok: boolean; retryAfter: number } {
  const now = Date.now();
  if (attempts.size >= MAX_ATTEMPT_BUCKETS) {
    for (const [key, item] of attempts) {
      if (item.resetAt <= now) attempts.delete(key);
    }
  }
  const entry = attempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    attempts.set(ip, { count: 1, resetAt: now + windowMs });
    return { ok: true, retryAfter: 0 };
  }
  entry.count += 1;
  if (entry.count > limit) {
    return { ok: false, retryAfter: Math.ceil((entry.resetAt - now) / 1000) };
  }
  return { ok: true, retryAfter: 0 };
}

export function resetLoginRate(ip: string): void {
  attempts.delete(ip);
}
