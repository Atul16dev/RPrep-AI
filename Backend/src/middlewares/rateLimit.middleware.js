const { getRedisClient, isRedisReady } = require("../config/redis");
const { getRuntimeLimitsSync } = require("../services/systemConfig.service");
const { checkAndNotifyQuotaThreshold } = require("../services/quotaAlert.service");

const REDIS_FIXED_WINDOW_SCRIPT = `
local current = redis.call("INCR", KEYS[1])
if current == 1 then
  redis.call("PEXPIRE", KEYS[1], ARGV[1])
end
local ttl = redis.call("PTTL", KEYS[1])
return { current, ttl }
`;

const registeredLimiters = new Map();

/**
 * Create a distributed rate limiter middleware backed by Redis when available,
 * with automatic fallback to an in-memory fixed-window store.
 */
function createRateLimiter({ windowMs, max, message, keyGenerator, namespace = "global" }) {
  const store = new Map();
  const metrics = {
    namespace,
    windowMs,
    max,
    totalRequests: 0,
    blockedRequests: 0,
    peakCount: 0,
    lastBlockedAt: null,
  };
  registeredLimiters.set(namespace, { metrics, store });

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

  function recordCountAndCheckAlert(count) {
    if (count > metrics.peakCount) {
      metrics.peakCount = count;
    }
    const limits = getRuntimeLimitsSync();
    const threshold = Number(limits?.alertThresholdPct) || 90;
    const pct = max > 0 ? Math.round((Math.min(count, max) / max) * 100) : 0;
    if (pct >= threshold) {
      checkAndNotifyQuotaThreshold({
        metricKey: `rate_limit_${namespace}`,
        resourceName: `Endpoint Rate Limit (${namespace})`,
        usedValue: Math.min(count, max),
        limitValue: max,
        usedLabel: `${count} requests / ${Math.round(windowMs / 60000)}m`,
        limitLabel: `${max} requests / ${Math.round(windowMs / 60000)}m`,
        recommendation: `Inspect user activity in /admin and consider blocking spamming accounts or adjusting limits.`,
        limitsOverride: limits,
      }).catch(() => {});
    }
  }

  return async function rateLimitMiddleware(req, res, next) {
    const rawKey = keyGenerator
      ? keyGenerator(req)
      : req.ip || req.socket?.remoteAddress || "unknown";

    metrics.totalRequests += 1;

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
        recordCountAndCheckAlert(count);

        if (count > max) {
          metrics.blockedRequests += 1;
          metrics.lastBlockedAt = new Date().toISOString();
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
      recordCountAndCheckAlert(1);
      return next();
    }

    existing.count += 1;
    const remainingMs = Math.max(1, existing.resetAt - now);
    applyHeaders(res, existing.count, remainingMs);
    recordCountAndCheckAlert(existing.count);

    if (existing.count > max) {
      metrics.blockedRequests += 1;
      metrics.lastBlockedAt = new Date().toISOString();
      return res.status(429).json({
        message: message || "Too many requests. Please try again later.",
      });
    }

    return next();
  };
}

function getRateLimitMetrics() {
  return Array.from(registeredLimiters.values()).map(({ metrics, store }) => {
    const clampedPeak = Math.min(metrics.peakCount, metrics.max);
    const peakUsagePct =
      metrics.max > 0 ? Math.round((clampedPeak / metrics.max) * 100) : 0;
    return {
      namespace: metrics.namespace,
      windowMinutes: Math.round(metrics.windowMs / 60000),
      maxRequestsPerWindow: metrics.max,
      totalRequests: metrics.totalRequests,
      blockedRequests: metrics.blockedRequests,
      peakCount: clampedPeak,
      peakUsagePct,
      activeWindows: store.size,
      lastBlockedAt: metrics.lastBlockedAt,
    };
  });
}

module.exports = { createRateLimiter, getRateLimitMetrics };
