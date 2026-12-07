const Redis = require("ioredis");

let primaryClient = null;
let redisReady = false;
let warnedInvalidUrl = false;
const activeSubscribers = new Set();

function isRedisConfigured() {
  return Boolean(process.env.REDIS_URL && process.env.REDIS_URL.trim());
}

function getValidatedRedisUrl() {
  const raw = process.env.REDIS_URL ? process.env.REDIS_URL.trim() : "";
  if (!raw) return null;

  try {
    const parsed = new URL(raw);
    if (
      (parsed.protocol === "redis:" || parsed.protocol === "rediss:") &&
      parsed.hostname
    ) {
      warnedInvalidUrl = false;
      return raw;
    }
  } catch {
    // Fall through to invalid URL warning
  }

  if (!warnedInvalidUrl && process.env.NODE_ENV !== "test") {
    warnedInvalidUrl = true;
    console.warn(
      "Invalid REDIS_URL format (expected redis:// or rediss:// URL). Falling back to in-memory/MongoDB mode."
    );
  }
  return null;
}

function getRedisClient() {
  const redisUrl = getValidatedRedisUrl();
  if (!redisUrl) {
    return null;
  }

  if (!primaryClient) {
    primaryClient = new Redis(redisUrl, {
      maxRetriesPerRequest: 2,
      enableOfflineQueue: false,
      lazyConnect: true,
      retryStrategy(times) {
        if (times > 5) return null;
        return Math.min(times * 400, 3000);
      },
    });

    primaryClient.on("ready", () => {
      redisReady = true;
      console.log("Connected to Redis");
    });

    primaryClient.on("error", (err) => {
      redisReady = false;
      if (process.env.NODE_ENV !== "test") {
        console.warn("Redis connection degraded (using fallback):", err.message);
      }
    });

    primaryClient.on("close", () => {
      redisReady = false;
    });

    primaryClient.connect().catch(() => {});
  }

  return primaryClient;
}

function isRedisReady() {
  if (!isRedisConfigured()) return false;
  if (!primaryClient) {
    getRedisClient();
  }
  return Boolean(primaryClient && (redisReady || primaryClient.status === "ready"));
}

function createRedisSubscriber() {
  const redisUrl = getValidatedRedisUrl();
  if (!redisUrl) {
    return null;
  }

  const sub = new Redis(redisUrl, {
    maxRetriesPerRequest: 2,
    enableOfflineQueue: false,
    retryStrategy(times) {
      if (times > 3) return null;
      return Math.min(times * 400, 2000);
    },
  });

  sub.on("error", () => {});
  activeSubscribers.add(sub);
  return sub;
}

async function releaseRedisSubscriber(sub) {
  if (!sub) return;
  activeSubscribers.delete(sub);
  try {
    await sub.quit();
  } catch {
    sub.disconnect();
  }
}

function getRedisStatus() {
  if (!isRedisConfigured()) return "disabled";
  return isRedisReady() ? "connected" : "degraded";
}

async function closeRedisClients() {
  const closers = [];

  for (const sub of activeSubscribers) {
    closers.push(releaseRedisSubscriber(sub));
  }

  if (primaryClient) {
    const client = primaryClient;
    primaryClient = null;
    redisReady = false;
    closers.push(
      client.quit().catch(() => {
        client.disconnect();
      })
    );
  }

  await Promise.all(closers);
}

module.exports = {
  isRedisConfigured,
  isRedisReady,
  getRedisClient,
  createRedisSubscriber,
  releaseRedisSubscriber,
  getRedisStatus,
  closeRedisClients,
};
