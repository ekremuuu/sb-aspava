import { cookies } from 'next/headers';
import { adminApi, COOKIE_NAME } from './adminApi';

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

export async function isPanelAuthenticated(): Promise<boolean> {
    if (!(await cookies()).get(COOKIE_NAME)?.value) return false;
    return (await adminApi('/api/admin/session')).ok;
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
