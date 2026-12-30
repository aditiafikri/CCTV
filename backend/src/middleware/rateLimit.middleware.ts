import { NextFunction, Request, Response } from 'express';
import { env } from '../config/env';

interface BucketEntry {
  count: number;
  resetAt: number;
}

const MAX_KEYS = 10_000;

function getClientIp(req: Request): string {
  const cfIp = req.headers['cf-connecting-ip'];
  if (typeof cfIp === 'string' && cfIp.trim()) return cfIp.trim();
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

/**
 * Rate limiter sliding-window ringan tanpa setInterval (aman untuk Cloudflare Workers).
 * Entry kedaluwarsa dibersihkan secara lazy saat request masuk.
 */
function createEdgeRateLimiter(opts: {
  windowMs: () => number;
  max: () => number;
  message: string;
}) {
  const store = new Map<string, BucketEntry>();

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const windowMs = opts.windowMs();
    const max = opts.max();

    // Pembersihan lazy bila map mulai besar
    if (store.size > MAX_KEYS) {
      for (const [k, entry] of store.entries()) {
        if (entry.resetAt <= now) store.delete(k);
      }
      if (store.size > MAX_KEYS) {
        store.clear();
      }
    }

    const key = getClientIp(req);
    let entry = store.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      store.set(key, entry);
    }

    entry.count += 1;
    const remaining = Math.max(0, max - entry.count);
    res.setHeader('RateLimit-Limit', String(max));
    res.setHeader('RateLimit-Remaining', String(remaining));
    res.setHeader('RateLimit-Reset', String(Math.ceil((entry.resetAt - now) / 1000)));

    if (entry.count > max) {
      res.status(429).json({ message: opts.message });
      return;
    }

    next();
  };
}

export const apiLimiter = createEdgeRateLimiter({
  windowMs: () => env.rateLimitWindowMs,
  max: () => env.rateLimitMax,
  message: 'Terlalu banyak permintaan. Silakan coba beberapa saat lagi.',
});

export const authLimiter = createEdgeRateLimiter({
  windowMs: () => env.rateLimitWindowMs,
  max: () => env.authRateLimitMax,
  message: 'Terlalu banyak percobaan login. Silakan tunggu beberapa menit.',
});

export const publicLimiter = createEdgeRateLimiter({
  windowMs: () => env.rateLimitWindowMs,
  max: () => env.publicRateLimitMax,
  message: 'Batas akses halaman publik tercapai. Silakan coba lagi nanti.',
});
