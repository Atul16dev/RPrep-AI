const { getRedisClient, isRedisReady } = require("../config/redis");

const REDIS_FIXED_WINDOW_SCRIPT = `
local current = redis.call("INCR", KEYS[1])
if current == 1 then
  redis.call("PEXPIRE", KEYS[1], ARGV[1])
end
local ttl = redis.call("PTTL", KEYS[1])
return { current, ttl }
`;

/**
 * Create a distributed rate limiter middleware backed by Redis when available,
 * with automatic fallback to an in-memory fixed-window store.
 */
function createRateLimiter({ windowMs, max, message, keyGenerator, namespace = "global" }) {
  const store = new Map();

  const cleanupInterval = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of store.entries()) {
      if (entry.resetAt <= now) {
        store.delete(key);
      }
    }
  }, Math.max(windowMs, 60_000));

  if (typeof cleanupInterval.unref === "function") {
    cleanupInterval.unref();
  }

  function applyHeaders(res, count, resetMs) {
    const remaining = Math.max(0, max - count);
    res.setHeader("X-RateLimit-Limit", String(max));
    res.setHeader("X-RateLimit-Remaining", String(remaining));
    if (count > max) {
      const retryAfterSeconds = Math.max(1, Math.ceil(resetMs / 1000));
      res.setHeader("Retry-After", String(retryAfterSeconds));
    }
  }

  return async function rateLimitMiddleware(req, res, next) {
    const rawKey = keyGenerator
      ? keyGenerator(req)
      : req.ip || req.socket?.remoteAddress || "unknown";

    if (isRedisReady()) {
      try {
        const redis = getRedisClient();
        const redisKey = `rprep:rl:${namespace}:${rawKey}`;
        const result = await redis.eval(
          REDIS_FIXED_WINDOW_SCRIPT,
          1,
          redisKey,
          String(windowMs)
        );
        const count = Number(result?.[0] || 1);
        const ttlMs = Math.max(1, Number(result?.[1] || windowMs));

        applyHeaders(res, count, ttlMs);

        if (count > max) {
          return res.status(429).json({
            message: message || "Too many requests. Please try again later.",
          });
        }
        return next();
      } catch {
        // Fall through cleanly to local in-memory store.
      }
    }

    const now = Date.now();
    const existing = store.get(rawKey);

    if (!existing || existing.resetAt <= now) {
      store.set(rawKey, { count: 1, resetAt: now + windowMs });
      applyHeaders(res, 1, windowMs);
      return next();
    }

    existing.count += 1;
    const remainingMs = Math.max(1, existing.resetAt - now);
    applyHeaders(res, existing.count, remainingMs);

    if (existing.count > max) {
      return res.status(429).json({
        message: message || "Too many requests. Please try again later.",
      });
    }

    return next();
  };
}

module.exports = { createRateLimiter };
