const crypto = require("crypto");
const tokenBlacklistModel = require("../models/blacklist.model");
const { getRedisClient, isRedisReady } = require("../config/redis");

function tokenRedisKey(token) {
  const hash = crypto.createHash("sha256").update(String(token)).digest("hex");
  return `rprep:bl:${hash}`;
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

module.exports = {
  blacklistToken,
  isTokenBlacklisted,
};
