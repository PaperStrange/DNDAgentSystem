// Separate from the per-socket gameplay rate limit: attackers must not be able
// to fill an unbounded password-hashing queue by opening additional sockets.
export class AuthLimiter {
  constructor({ now = Date.now, windowMs = 60_000, ipLimit = 30, accountLimit = 15, maxConcurrent = 4, maxBuckets = 4096 } = {}) {
    this.now = now;
    this.windowMs = windowMs;
    this.ipLimit = ipLimit;
    this.accountLimit = accountLimit;
    this.maxConcurrent = maxConcurrent;
    this.maxBuckets = maxBuckets;
    this.ips = new Map();
    this.accounts = new Map();
    this.active = 0;
  }

  begin({ ip, account }) {
    const now = this.now();
    for (const map of [this.ips, this.accounts]) {
      for (const [key, bucket] of map) if (now >= bucket.expiresAt) map.delete(key);
    }
    const limits = [[this.ips, String(ip || 'unknown').slice(0, 128), this.ipLimit], [this.accounts, String(account || '').trim().slice(0, 20), this.accountLimit]];
    for (const [map, key, limit] of limits) {
      const bucket = map.get(key);
      if (bucket && bucket.count >= limit) return { err: '登录尝试过于频繁，请稍后重试', code: 'AUTH_RATE_LIMIT', retryAfterMs: bucket.expiresAt - now };
      if (!bucket && map.size >= this.maxBuckets) return { err: '登录服务繁忙，请稍后重试', code: 'AUTH_BUSY', retryAfterMs: this.windowMs };
    }
    if (this.active >= this.maxConcurrent) return { err: '登录服务繁忙，请稍后重试', code: 'AUTH_BUSY', retryAfterMs: 1000 };
    for (const [map, key] of limits) {
      const bucket = map.get(key) || { count: 0, expiresAt: now + this.windowMs };
      bucket.count++;
      map.set(key, bucket);
    }
    this.active++;
    let released = false;
    return { release: () => { if (!released) { released = true; this.active--; } } };
  }
}
