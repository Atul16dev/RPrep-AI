const v8 = require("v8");
const mongoose = require("mongoose");
const userModel = require("../models/user.model");
const interviewReportModel = require("../models/interviewReport.model");
const reportJobModel = require("../models/reportJob.model");
const aiCacheModel = require("../models/aiCache.model");
const refreshSessionModel = require("../models/refreshSession.model");
const reviewModel = require("../models/review.model");
const bugReportModel = require("../models/bugReport.model");
const cloudinary = require("../config/cloudinary");
const { getRedisClient, getRedisStatus, isRedisReady } = require("../config/redis");
const { getModelFallbackChain } = require("./ai.service");
const { getSystemLimits } = require("./systemConfig.service");
const { checkAndNotifyQuotaThreshold, getRecentAlertLogs } = require("./quotaAlert.service");
const { getRateLimitMetrics } = require("../middlewares/rateLimit.middleware");

const AUTO_CHECK_THROTTLE_MS = 5 * 60 * 1000;
const MONITOR_INTERVAL_MS = 10 * 60 * 1000;

let lastAutoCheckAt = 0;
let autoCheckInFlight = null;

function formatBytesSimple(bytes) {
  const num = Number(bytes) || 0;
  if (num >= 1024 * 1024 * 1024) return `${(num / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (num >= 1024 * 1024) return `${(num / (1024 * 1024)).toFixed(2)} MB`;
  if (num >= 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${num} B`;
}

function getTodayDateKeyAndStart() {
  const todayKey = new Date().toISOString().slice(0, 10);
  const startOfDay = new Date(`${todayKey}T00:00:00.000Z`);
  return { todayKey, startOfDay };
}

function buildStorageMeter({
  id,
  label,
  provider,
  usedValue,
  limitValue,
  unit = "bytes",
  source = "Live",
  details = [],
  thresholdPct = 90,
  recommendation = "",
}) {
  const safeUsed = Math.max(0, Number(usedValue) || 0);
  const safeLimit = Math.max(1, Number(limitValue) || 1);
  const percentUsed = Math.min(100, Math.round((safeUsed / safeLimit) * 100));
  const status =
    percentUsed >= thresholdPct ? "critical" : percentUsed >= Math.max(60, thresholdPct - 18) ? "warning" : "healthy";

  const usedLabel = unit === "bytes" ? formatBytesSimple(safeUsed) : String(safeUsed);
  const limitLabel = unit === "bytes" ? formatBytesSimple(safeLimit) : String(safeLimit);

  return {
    id,
    label,
    provider,
    usedValue: safeUsed,
    limitValue: safeLimit,
    usedLabel,
    limitLabel,
    unit,
    percentUsed,
    status,
    source,
    details,
    recommendation,
  };
}

async function fetchCloudinaryTelemetry(limits, bugFilesCount, bugFilesBytes) {
  const configured = Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET
  );

  const fallbackStorageLimit = limits.cloudinaryStorageLimitMb * 1024 * 1024;
  const fallbackBandwidthLimit = limits.cloudinaryBandwidthLimitMb * 1024 * 1024;

  const fallback = {
    configured,
    source: configured ? "DB Media Tracker" : "Not Configured",
    plan: "Standard",
    storageUsedBytes: bugFilesBytes,
    storageLimitBytes: fallbackStorageLimit,
    bandwidthUsedBytes: 0,
    bandwidthLimitBytes: fallbackBandwidthLimit,
    creditsUsed: 0,
    creditsLimit: 0,
    resourcesCount: bugFilesCount,
    transformationsUsed: 0,
    rateLimitAllowed: 500,
    rateLimitRemaining: 500,
    bugAttachmentFiles: bugFilesCount,
    bugAttachmentBytes: bugFilesBytes,
  };

  if (!configured || typeof cloudinary.api?.usage !== "function") {
    return fallback;
  }

  try {
    const raw = await cloudinary.api.usage();
    return {
      configured: true,
      source: "Cloudinary Live API",
      plan: raw?.plan || "Free",
      storageUsedBytes: Number(raw?.storage?.usage) ?? bugFilesBytes,
      storageLimitBytes: Number(raw?.storage?.limit) || fallbackStorageLimit,
      bandwidthUsedBytes: Number(raw?.bandwidth?.usage) || 0,
      bandwidthLimitBytes: Number(raw?.bandwidth?.limit) || fallbackBandwidthLimit,
      creditsUsed: Number(raw?.credits?.usage) || 0,
      creditsLimit: Number(raw?.credits?.limit) || 0,
      resourcesCount: Number(raw?.resources) ?? bugFilesCount,
      transformationsUsed: Number(raw?.transformations?.usage) || 0,
      rateLimitAllowed: Number(raw?.rate_limit_allowed) || 500,
      rateLimitRemaining: Number(raw?.rate_limit_remaining) ?? 500,
      bugAttachmentFiles: bugFilesCount,
      bugAttachmentBytes: bugFilesBytes,
    };
  } catch {
    return fallback;
  }
}

async function collectSystemUsageSnapshot() {
  const { startOfDay } = getTodayDateKeyAndStart();
  const limits = getSystemLimits();
  const dailyLimit = limits.dailyAiReportLimit;
  const thresholdPct = limits.alertThresholdPct || 90;
  const cacheDays = Number.parseInt(process.env.AI_CACHE_DAYS || "7", 10) || 7;

  const [
    todayJobs,
    topUsersRows,
    usersCount,
    reportsCount,
    jobsCount,
    aiCacheCount,
    reviewsCount,
    bugsCount,
    sessionsCount,
    mediaBytesRows,
    profilePhotosCount,
  ] = await Promise.all([
    reportJobModel.find({ createdAt: { $gte: startOfDay } }).select("cacheHit status user").lean(),
    reportJobModel.aggregate([
      {
        $match: {
          createdAt: { $gte: startOfDay },
          cacheHit: false,
          status: { $in: ["generating_ai", "saving", "completed"] },
        },
      },
      { $group: { _id: "$user", used: { $sum: 1 } } },
      { $sort: { used: -1 } },
      { $limit: 5 },
    ]),
    userModel.countDocuments({}),
    interviewReportModel.countDocuments({}),
    reportJobModel.countDocuments({}),
    aiCacheModel.countDocuments({}),
    reviewModel.countDocuments({}),
    bugReportModel.countDocuments({}),
    refreshSessionModel.countDocuments({}),
    bugReportModel.aggregate([
      { $unwind: { path: "$attachments", preserveNullAndEmptyArrays: false } },
      {
        $group: {
          _id: null,
          totalFiles: { $sum: 1 },
          totalBytes: { $sum: { $ifNull: ["$attachments.bytes", 0] } },
        },
      },
    ]),
    userModel.countDocuments({ photoURL: /res\.cloudinary\.com/ }),
  ]);

  const topIds = (topUsersRows || []).map((row) => row._id);
  const topUserDocs = topIds.length
    ? await userModel.find({ _id: { $in: topIds } }).select("username email displayName").lean()
    : [];
  const topUserMap = new Map(topUserDocs.map((u) => [String(u._id), u]));

  const topConsumersToday = (topUsersRows || []).map((row) => {
    const u = topUserMap.get(String(row._id));
    return {
      userId: String(row._id),
      name: u?.displayName || u?.username || "User",
      email: u?.email || "",
      used: row.used,
      limit: dailyLimit,
    };
  });

  const jobStats = {
    totalToday: todayJobs.length,
    completedToday: todayJobs.filter((j) => j.status === "completed").length,
    cachedHitsToday: todayJobs.filter((j) => j.status === "completed" && j.cacheHit).length,
    uncachedAiCallsToday: todayJobs.filter(
      (j) => !j.cacheHit && ["generating_ai", "saving", "completed"].includes(j.status)
    ).length,
    failedToday: todayJobs.filter((j) => j.status === "failed").length,
    inProgressNow: todayJobs.filter((j) =>
      ["queued", "parsing_pdf", "checking_cache", "generating_ai", "saving"].includes(j.status)
    ).length,
  };

  const mongoLimitBytes = limits.mongoStorageLimitMb * 1024 * 1024;
  let dbStats = {
    connected: mongoose.connection.readyState === 1,
    dataSizeBytes: 0,
    storageSizeBytes: 0,
    indexSizeBytes: 0,
    totalSizeBytes: 0,
    atlasFreeTierLimitBytes: mongoLimitBytes,
    objects: 0,
  };

  if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
    try {
      const rawStats = await mongoose.connection.db.stats();
      const dataSizeBytes = Number(rawStats?.dataSize) || 0;
      const storageSizeBytes = Number(rawStats?.storageSize) || 0;
      const indexSizeBytes = Number(rawStats?.indexSize) || 0;
      dbStats = {
        connected: true,
        dataSizeBytes,
        storageSizeBytes,
        indexSizeBytes,
        totalSizeBytes: dataSizeBytes + indexSizeBytes,
        atlasFreeTierLimitBytes: mongoLimitBytes,
        objects: Number(rawStats?.objects) || 0,
      };
    } catch {
      // Keep zero fallback on restricted DB tiers.
    }
  }

  const redisLimitBytes = limits.redisMemoryLimitMb * 1024 * 1024;
  let redisStats = {
    status: getRedisStatus(),
    totalKeys: 0,
    usedMemoryBytes: 0,
    usedMemoryHuman: "N/A",
    limitBytes: redisLimitBytes,
  };

  if (isRedisReady()) {
    try {
      const redis = getRedisClient();
      const [totalKeys, memoryInfo] = await Promise.all([redis.dbsize(), redis.info("memory")]);
      const rawInfo = String(memoryInfo || "");
      const memHumanMatch = rawInfo.match(/used_memory_human:([^\r\n]+)/);
      const memBytesMatch = rawInfo.match(/used_memory:(\d+)/);
      const maxMemMatch = rawInfo.match(/maxmemory:(\d+)/);
      const parsedMaxBytes = Number(maxMemMatch?.[1]) || 0;
      redisStats = {
        status: getRedisStatus(),
        totalKeys: Number(totalKeys) || 0,
        usedMemoryBytes: Number(memBytesMatch?.[1]) || 0,
        usedMemoryHuman: memHumanMatch?.[1]?.trim() || "Connected",
        limitBytes: parsedMaxBytes > 0 ? parsedMaxBytes : redisLimitBytes,
      };
    } catch {
      // Keep baseline Redis status.
    }
  }

  const mediaRow = mediaBytesRows?.[0] || null;
  const bugFilesCount = mediaRow ? Number(mediaRow.totalFiles) || 0 : 0;
  const bugFilesBytes = mediaRow ? Number(mediaRow.totalBytes) || 0 : 0;

  const cloudinaryStats = await fetchCloudinaryTelemetry(limits, bugFilesCount, bugFilesBytes);
  const rateLimiters = getRateLimitMetrics();

  const memUsage = process.memoryUsage();
  const heapStats = v8.getHeapStatistics();
  const useRssCap = limits.nodeMemoryLimitMb > 0;
  const serverMemUsed = useRssCap ? memUsage.rss : memUsage.heapUsed;
  const serverMemLimit = useRssCap
    ? limits.nodeMemoryLimitMb * 1024 * 1024
    : heapStats.heap_size_limit;

  const storageMeters = [
    buildStorageMeter({
      id: "mongo_storage",
      label: "MongoDB Storage",
      provider: "MongoDB Atlas",
      usedValue: dbStats.totalSizeBytes,
      limitValue: dbStats.atlasFreeTierLimitBytes,
      unit: "bytes",
      source: dbStats.connected ? "Live db.stats()" : "Disconnected",
      details: [
        `Data: ${formatBytesSimple(dbStats.dataSizeBytes)}`,
        `Indexes: ${formatBytesSimple(dbStats.indexSizeBytes)}`,
        `Objects: ${dbStats.objects.toLocaleString()}`,
      ],
      thresholdPct,
      recommendation: "Purge stale AI cache & failed jobs or upgrade your MongoDB Atlas tier.",
    }),
    buildStorageMeter({
      id: "cloudinary_storage",
      label: "Cloudinary Media Storage",
      provider: `Cloudinary (${cloudinaryStats.plan})`,
      usedValue: cloudinaryStats.storageUsedBytes,
      limitValue: cloudinaryStats.storageLimitBytes,
      unit: "bytes",
      source: cloudinaryStats.source,
      details: [
        `Resources: ${cloudinaryStats.resourcesCount}`,
        `Avatars: ${profilePhotosCount}`,
        `Bug Files: ${bugFilesCount}`,
      ],
      thresholdPct,
      recommendation: "Delete resolved bug media attachments or upgrade your Cloudinary plan.",
    }),
    buildStorageMeter({
      id: "cloudinary_bandwidth",
      label: "Cloudinary Bandwidth",
      provider: "Cloudinary CDN",
      usedValue: cloudinaryStats.bandwidthUsedBytes,
      limitValue: cloudinaryStats.bandwidthLimitBytes,
      unit: "bytes",
      source: cloudinaryStats.source,
      details: [
        `Transforms: ${cloudinaryStats.transformationsUsed}`,
        `API Left: ${cloudinaryStats.rateLimitRemaining}/${cloudinaryStats.rateLimitAllowed}`,
      ],
      thresholdPct,
      recommendation: "Upgrade your Cloudinary bandwidth tier or trim large media replays.",
    }),
    buildStorageMeter({
      id: "redis_memory",
      label: "Redis Cache Store",
      provider: "Redis",
      usedValue: redisStats.usedMemoryBytes,
      limitValue: redisStats.limitBytes,
      unit: "bytes",
      source: `Status: ${redisStats.status}`,
      details: [`Keys: ${redisStats.totalKeys}`, `Used: ${redisStats.usedMemoryHuman}`],
      thresholdPct,
      recommendation: "Shorten AI_CACHE_DAYS TTL or upgrade your Redis memory tier.",
    }),
    buildStorageMeter({
      id: "gemini_daily_global",
      label: "Daily Gemini AI Quota",
      provider: "Google Gemini API",
      usedValue: jobStats.uncachedAiCallsToday,
      limitValue: limits.dailyGeminiGlobalLimit,
      unit: "calls",
      source: "Live Report Queue",
      details: [
        `Cache Hits Saved: ${jobStats.cachedHitsToday}`,
        `Per-User Cap: ${limits.dailyAiReportLimit}/day`,
      ],
      thresholdPct,
      recommendation: "Check Top AI Consumers for spam or upgrade your Gemini API quota.",
    }),
    buildStorageMeter({
      id: "node_heap_memory",
      label: "Server Process Memory",
      provider: useRssCap ? "Node.js RSS" : "Node.js V8 Heap",
      usedValue: serverMemUsed,
      limitValue: serverMemLimit,
      unit: "bytes",
      source: "Live Process Health",
      details: [
        `RSS: ${formatBytesSimple(memUsage.rss)}`,
        `Heap: ${formatBytesSimple(memUsage.heapUsed)}`,
      ],
      thresholdPct,
      recommendation: "High server memory pressure — inspect active jobs or scale server RAM.",
    }),
  ];

  if (cloudinaryStats.creditsLimit > 0) {
    storageMeters.push(
      buildStorageMeter({
        id: "cloudinary_credits",
        label: "Cloudinary Monthly Credits",
        provider: `Cloudinary (${cloudinaryStats.plan})`,
        usedValue: cloudinaryStats.creditsUsed,
        limitValue: cloudinaryStats.creditsLimit,
        unit: "credits",
        source: cloudinaryStats.source,
        details: [
          `Resources: ${cloudinaryStats.resourcesCount}`,
          `Transforms: ${cloudinaryStats.transformationsUsed}`,
        ],
        thresholdPct,
        recommendation: "Cloudinary monthly credit pool is near capacity — trim media or upgrade plan.",
      })
    );
  }

  // Automatically notify author Gmail when any storage, quota, rate-limiter, or memory hits >= thresholdPct.
  const alertChecks = [];
  for (const meter of storageMeters) {
    if (meter.percentUsed >= thresholdPct) {
      alertChecks.push(
        checkAndNotifyQuotaThreshold({
          metricKey: meter.id,
          resourceName: meter.label,
          usedValue: meter.usedValue,
          limitValue: meter.limitValue,
          usedLabel: meter.usedLabel,
          limitLabel: meter.limitLabel,
          recommendation: meter.recommendation,
          limitsOverride: limits,
        })
      );
    }
  }

  for (const rl of rateLimiters) {
    if (rl.peakUsagePct >= thresholdPct) {
      alertChecks.push(
        checkAndNotifyQuotaThreshold({
          metricKey: `rate_limit_${rl.namespace}`,
          resourceName: `Endpoint Rate Limit (${rl.namespace})`,
          usedValue: rl.peakCount,
          limitValue: rl.maxRequestsPerWindow,
          usedLabel: `${rl.peakCount} req / ${rl.windowMinutes}m`,
          limitLabel: `${rl.maxRequestsPerWindow} req / ${rl.windowMinutes}m`,
          recommendation: "Check Users & Spam Control tab for abusive accounts.",
          limitsOverride: limits,
        })
      );
    }
  }

  const triggeredAlerts = (await Promise.all(alertChecks)).filter((res) => res?.triggered);

  return {
    limits,
    storageMeters,
    cloudinaryUsage: cloudinaryStats,
    alerts: {
      thresholdPct,
      recipient: limits.alertEmail,
      smtpConfigured: Boolean(process.env.SMTP_USER && process.env.SMTP_APP_PASSWORD),
      crossedCount:
        storageMeters.filter((m) => m.percentUsed >= thresholdPct).length +
        rateLimiters.filter((rl) => rl.peakUsagePct >= thresholdPct).length,
      triggeredThisCheck: triggeredAlerts,
      recentAlertLogs: getRecentAlertLogs(),
    },
    apiUsage: {
      dailyAiReportLimit: dailyLimit,
      dailyGeminiGlobalLimit: limits.dailyGeminiGlobalLimit,
      aiCacheDays: cacheDays,
      geminiModels: getModelFallbackChain(),
      jobStats,
      topConsumersToday,
      rateLimiters,
    },
    databaseUsage: {
      mongo: dbStats,
      redis: redisStats,
      cloudinaryMedia: cloudinaryStats,
      collections: [
        { name: "users", label: "Users", count: usersCount },
        { name: "interviewReports", label: "Interview Reports", count: reportsCount },
        { name: "reportJobs", label: "AI Queue Jobs", count: jobsCount },
        { name: "aiCaches", label: "Cached AI Payloads", count: aiCacheCount },
        { name: "reviews", label: "User Reviews", count: reviewsCount },
        { name: "bugReports", label: "Bug Reports", count: bugsCount },
        { name: "refreshSessions", label: "Refresh Sessions", count: sessionsCount },
      ],
    },
  };
}

/**
 * Runs a non-blocking, throttled background check (at most once per 5 minutes)
 * right after media uploads or heavy storage writes so 90%+ Gmail alerts
 * dispatch automatically even if no admin visits /admin.
 */
function scheduleAutoThresholdCheck() {
  if (mongoose.connection.readyState !== 1) return;
  const now = Date.now();
  if (autoCheckInFlight || now - lastAutoCheckAt < AUTO_CHECK_THROTTLE_MS) {
    return;
  }

  lastAutoCheckAt = now;
  autoCheckInFlight = collectSystemUsageSnapshot()
    .catch(() => {})
    .finally(() => {
      autoCheckInFlight = null;
    });
}

/**
 * Starts the automatic background monitor for storage, quota, and crash-risk memory.
 * Safe for graceful server shutdown via .unref().
 */
function startSystemQuotaMonitor() {
  const warmup = setTimeout(() => {
    collectSystemUsageSnapshot().catch(() => {});
  }, 30_000);
  if (typeof warmup.unref === "function") warmup.unref();

  const interval = setInterval(() => {
    if (mongoose.connection.readyState === 1) {
      lastAutoCheckAt = Date.now();
      collectSystemUsageSnapshot().catch(() => {});
    }
  }, MONITOR_INTERVAL_MS);
  if (typeof interval.unref === "function") interval.unref();

  return interval;
}

module.exports = {
  collectSystemUsageSnapshot,
  scheduleAutoThresholdCheck,
  startSystemQuotaMonitor,
};
