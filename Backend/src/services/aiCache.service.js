const crypto = require("crypto");
const aiCacheModel = require("../models/aiCache.model");
const reportJobModel = require("../models/reportJob.model");
const { getRedisClient, isRedisReady } = require("../config/redis");
const { getRuntimeLimits, getRuntimeLimitsSync } = require("./systemConfig.service");
const { checkAndNotifyQuotaThreshold } = require("./quotaAlert.service");

const configuredCacheDays = Number.parseInt(process.env.AI_CACHE_DAYS || "7", 10);
const cacheDays =
  Number.isFinite(configuredCacheDays) && configuredCacheDays > 0
    ? configuredCacheDays
    : 7;
const CACHE_TTL_SECONDS = cacheDays * 24 * 60 * 60;

function getDailyAiLimit() {
  return getRuntimeLimitsSync().dailyAiReportLimit;
}

function normalizeText(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function hashReportInputs({
  resume,
  selfDescription,
  jobDescription,
  experienceLevel = "fresher",
  focusMode = "full",
}) {
  const canonical = JSON.stringify([
    normalizeText(resume),
    normalizeText(selfDescription),
    normalizeText(jobDescription),
    String(experienceLevel || "fresher"),
    String(focusMode || "full"),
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
  const limits = await getRuntimeLimits();
  const limit = limits.dailyAiReportLimit;
  const todayKey = new Date().toISOString().slice(0, 10);

  let usedCount = 0;

  if (isRedisReady()) {
    try {
      const redis = getRedisClient();
      const key = `rprep:quota:${userId}:${todayKey}`;
      const count = await redis.incr(key);
      if (count === 1) {
        await redis.expire(key, 86_400);
      }
      usedCount = count;
    } catch {
      // Fall back to MongoDB count below.
    }
  }

  if (usedCount === 0) {
    const startOfDay = new Date(`${todayKey}T00:00:00.000Z`);
    const count = await reportJobModel.countDocuments({
      user: userId,
      createdAt: { $gte: startOfDay },
      cacheHit: false,
      status: { $in: ["generating_ai", "saving", "completed"] },
    });
    usedCount = count + 1;
  }

  if (limit > 0 && Math.round((usedCount / limit) * 100) >= (limits.alertThresholdPct || 90)) {
    checkAndNotifyQuotaThreshold({
      metricKey: `user_daily_ai_${userId}`,
      resourceName: `Daily User AI Quota (User ${String(userId).slice(-6)})`,
      usedValue: usedCount,
      limitValue: limit,
      usedLabel: `${usedCount} uncached reports today`,
      limitLabel: `${limit} reports / day`,
      recommendation: `Verify if this user is spamming reports in /admin or raise Daily AI Limit if intended.`,
      limitsOverride: limits,
    }).catch(() => {});
  }

  return {
    allowed: usedCount <= limit,
    used: usedCount,
    limit,
  };
}

async function refundDailyAiQuota(userId) {
  if (!userId || !isRedisReady()) return;
  try {
    const redis = getRedisClient();
    const todayKey = new Date().toISOString().slice(0, 10);
    const key = `rprep:quota:${userId}:${todayKey}`;
    const current = Number.parseInt((await redis.get(key)) || "0", 10);
    if (current > 0) {
      await redis.decr(key);
    }
  } catch {
    // Best-effort quota rollback on failed generation.
  }
}

module.exports = {
  hashReportInputs,
  getCachedReport,
  setCachedReport,
  consumeDailyAiQuota,
  refundDailyAiQuota,
  getDailyAiLimit,
};
