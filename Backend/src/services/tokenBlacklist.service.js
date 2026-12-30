const crypto = require("crypto");
const tokenBlacklistModel = require("../models/blacklist.model");
const { getRedisClient, isRedisReady } = require("../config/redis");

const localTokenVersionFloor = new Map();
const localBlockedUsers = new Set();

function blockedUserRedisKey(userId) {
  return `rprep:blocked:${String(userId)}`;
}

function tokenRedisKey(token) {
  const hash = crypto.createHash("sha256").update(String(token)).digest("hex");
  return `rprep:bl:${hash}`;
}

function tokenVersionRedisKey(userId) {
  return `rprep:tver:${String(userId)}`;
}

async function blacklistToken(token, expiresAt) {
  if (!token) return;

  const expiryDate = expiresAt instanceof Date ? expiresAt : new Date(Date.now() + 24 * 60 * 60 * 1000);
  const ttlSeconds = Math.max(60, Math.ceil((expiryDate.getTime() - Date.now()) / 1000));

  if (isRedisReady()) {
    try {
      const redis = getRedisClient();
      await redis.set(tokenRedisKey(token), "1", "EX", ttlSeconds);
    } catch {
      // MongoDB persistence below remains authoritative fallback.
    }
  }

  await tokenBlacklistModel.updateOne(
    { token },
    { $setOnInsert: { token, expiresAt: expiryDate } },
    { upsert: true }
  );
}

async function isTokenBlacklisted(token) {
  if (!token) return false;

  if (isRedisReady()) {
    try {
      const redis = getRedisClient();
      const hit = await redis.get(tokenRedisKey(token));
      if (hit === "1") {
        return true;
      }
      // Check MongoDB as well in case the token was blacklisted while Redis was offline.
    } catch {
      // Fallback to MongoDB below.
    }
  }

  const found = await tokenBlacklistModel.findOne({ token }).lean();
  return Boolean(found);
}

async function revokeAllUserSessions(userId, minValidVersion, ttlSeconds = 15 * 60) {
  if (!userId) return;
  const normalizedVersion = Number(minValidVersion) || 1;
  const key = String(userId);
  localTokenVersionFloor.set(key, {
    minVersion: normalizedVersion,
    expiresAt: Date.now() + ttlSeconds * 1000,
  });

  if (isRedisReady()) {
    try {
      const redis = getRedisClient();
      await redis.set(
        tokenVersionRedisKey(key),
        String(normalizedVersion),
        "EX",
        Math.max(60, ttlSeconds)
      );
    } catch {
      // In-memory floor still tracks revocations for this instance.
    }
  }
}

async function isUserTokenVersionRevoked(userId, tokenVersion) {
  if (!userId || typeof tokenVersion !== "number") return false;
  const key = String(userId);

  if (isRedisReady()) {
    try {
      const redis = getRedisClient();
      const rawFloor = await redis.get(tokenVersionRedisKey(key));
      if (rawFloor !== null) {
        const minVersion = Number.parseInt(rawFloor, 10);
        if (Number.isFinite(minVersion) && tokenVersion < minVersion) {
          return true;
        }
      }
    } catch {
      // Fall back to in-memory floor below.
    }
  }

  const localEntry = localTokenVersionFloor.get(key);
  if (!localEntry) return false;
  if (localEntry.expiresAt <= Date.now()) {
    localTokenVersionFloor.delete(key);
    return false;
  }
  return tokenVersion < localEntry.minVersion;
}

async function setUserBlockedCache(userId, isBlocked) {
  if (!userId) return;
  const key = String(userId);
  if (isBlocked) {
    localBlockedUsers.add(key);
  } else {
    localBlockedUsers.delete(key);
  }

  if (isRedisReady()) {
    try {
      const redis = getRedisClient();
      if (isBlocked) {
        await redis.set(blockedUserRedisKey(key), "1", "EX", 30 * 24 * 60 * 60);
      } else {
        await redis.del(blockedUserRedisKey(key));
      }
    } catch {
      // Fall back cleanly to local set & DB check.
    }
  }
}

async function isUserBlockedCached(userId) {
  if (!userId) return false;
  const key = String(userId);
  if (localBlockedUsers.has(key)) {
    return true;
  }

  if (isRedisReady()) {
    try {
      const redis = getRedisClient();
      const hit = await redis.get(blockedUserRedisKey(key));
      if (hit === "1") {
        localBlockedUsers.add(key);
        return true;
      }
    } catch {
      // Ignore Redis cache error.
    }
  }

  return false;
}

module.exports = {
  blacklistToken,
  isTokenBlacklisted,
  revokeAllUserSessions,
  isUserTokenVersionRevoked,
  setUserBlockedCache,
  isUserBlockedCached,
};
