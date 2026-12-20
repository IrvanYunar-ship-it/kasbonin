/**
 * Utilitas rate-limiter in-memory ringan per IP untuk endpoint autentikasi Vercel Functions.
 * Memprioritaskan header IP yang diset langsung oleh edge Vercel agar tidak mudah di-spoof.
 */

export interface RateLimitEntry {
  count: number;
  resetAt: number;
}

export interface IpRateLimiter {
  isLimited: (key: string, nowMs?: number) => boolean;
  recordAttempt: (key: string, nowMs?: number) => void;
  reset: () => void;
}

export function getClientIp(req: Request): string {
  const realIp = req.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;

  const vercelForwarded = req.headers.get('x-vercel-forwarded-for');
  if (vercelForwarded) {
    const first = vercelForwarded.split(',')[0]?.trim();
    if (first) return first;
  }

  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }

  return 'unknown';
}

export function createIpRateLimiter(options: {
  windowMs: number;
  maxAttempts: number;
  maxTrackedKeys?: number;
}): IpRateLimiter {
  const { windowMs, maxAttempts, maxTrackedKeys = 500 } = options;
  const attemptsByKey = new Map<string, RateLimitEntry>();

  const pruneExpired = (nowMs: number): void => {
    if (attemptsByKey.size <= maxTrackedKeys) {
      return;
    }
    for (const [key, entry] of attemptsByKey.entries()) {
      if (nowMs >= entry.resetAt) {
        attemptsByKey.delete(key);
      }
    }
  };

  return {
    isLimited(key: string, nowMs = Date.now()): boolean {
      pruneExpired(nowMs);
      const entry = attemptsByKey.get(key);
      if (!entry) return false;
      if (nowMs >= entry.resetAt) {
        attemptsByKey.delete(key);
        return false;
      }
      return entry.count >= maxAttempts;
    },

    recordAttempt(key: string, nowMs = Date.now()): void {
      pruneExpired(nowMs);
      const current = attemptsByKey.get(key);
      if (!current || nowMs >= current.resetAt) {
        attemptsByKey.set(key, {
          count: 1,
          resetAt: nowMs + windowMs,
        });
        return;
      }
      current.count += 1;
    },

    reset(): void {
      attemptsByKey.clear();
    },
  };
}
