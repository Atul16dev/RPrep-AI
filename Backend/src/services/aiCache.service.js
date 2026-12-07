const crypto = require("crypto");
const aiCacheModel = require("../models/aiCache.model");
const reportJobModel = require("../models/reportJob.model");
const { getRedisClient, isRedisReady } = require("../config/redis");

const configuredCacheDays = Number.parseInt(process.env.AI_CACHE_DAYS || "7", 10);
const cacheDays =
  Number.isFinite(configuredCacheDays) && configuredCacheDays > 0
    ? configuredCacheDays
    : 7;
const CACHE_TTL_SECONDS = cacheDays * 24 * 60 * 60;

function getDailyAiLimit() {
  const parsed = Number.parseInt(process.env.DAILY_AI_REPORT_LIMIT || "15", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 15;
}

function normalizeText(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function hashReportInputs({ resume, selfDescription, jobDescription }) {
  const canonical = JSON.stringify([
    normalizeText(resume),
    normalizeText(selfDescription),
    normalizeText(jobDescription),
  ]);
  return crypto.createHash("sha256").update(canonical).digest("hex");
}

function cacheRedisKey(inputHash) {
  return `rprep:ai_cache:${inputHash}`;
}

async function getCachedReport(inputHash) {
  if (!inputHash) return null;

  if (isRedisReady()) {
    try {
      const redis = getRedisClient();
      const raw = await redis.get(cacheRedisKey(inputHash));
      if (raw) {
        return JSON.parse(raw);
      }
    } catch {
      // Fall back to MongoDB cache.
    }
  }

  try {
    const doc = await aiCacheModel.findOne({ inputHash }).lean();
    if (!doc?.reportPayload) return null;

    if (isRedisReady()) {
      try {
        const redis = getRedisClient();
        await redis.set(
          cacheRedisKey(inputHash),
          JSON.stringify(doc.reportPayload),
          "EX",
          CACHE_TTL_SECONDS
        );
      } catch {
        // Ignore cache warm error.
      }
    }

    return doc.reportPayload;
  } catch {
    return null;
  }
}

async function setCachedReport(inputHash, reportPayload) {
  if (!inputHash || !reportPayload) return;

  if (isRedisReady()) {
    try {
      const redis = getRedisClient();
      await redis.set(
        cacheRedisKey(inputHash),
        JSON.stringify(reportPayload),
        "EX",
        CACHE_TTL_SECONDS
      );
    } catch {
      // Ignore Redis write error; MongoDB write follows.
    }
  }

  try {
    await aiCacheModel.updateOne(
      { inputHash },
      {
        $set: {
          reportPayload,
          expiresAt: new Date(Date.now() + CACHE_TTL_SECONDS * 1000),
        },
      },
      { upsert: true }
    );
  } catch {
    // Cache persistence failure should not abort report delivery.
  }
}

async function consumeDailyAiQuota(userId) {
  const limit = getDailyAiLimit();
  const todayKey = new Date().toISOString().slice(0, 10);

  if (isRedisReady()) {
    try {
      const redis = getRedisClient();
      const key = `rprep:quota:${userId}:${todayKey}`;
      const count = await redis.incr(key);
      if (count === 1) {
        await redis.expire(key, 86_400);
      }
      return {
        allowed: count <= limit,
        used: count,
        limit,
      };
    } catch {
      // Fall back to MongoDB count below.
    }
  }

  const startOfDay = new Date(`${todayKey}T00:00:00.000Z`);
  const count = await reportJobModel.countDocuments({
    user: userId,
    createdAt: { $gte: startOfDay },
    cacheHit: false,
    status: { $in: ["generating_ai", "saving", "completed"] },
  });

  // Note: the current job transitions into generating_ai right after this check.
  const nextCount = count + 1;
  return {
    allowed: nextCount <= limit,
    used: nextCount,
    limit,
  };
}

module.exports = {
  hashReportInputs,
  getCachedReport,
  setCachedReport,
  consumeDailyAiQuota,
  getDailyAiLimit,
};
