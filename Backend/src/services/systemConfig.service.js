const { getConfiguredAdminEmails } = require("../utils/admin.util");

function parseEnvPositiveInt(name, fallback) {
  const parsed = Number.parseInt(process.env[name] || "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/**
 * Returns real configured infrastructure & rate limits from environment variables
 * and default provider free-tier caps.
 */
function getSystemLimits() {
  const adminEmails = [...getConfiguredAdminEmails()];
  const defaultAlertEmail =
    process.env.ADMIN_ALERT_EMAIL ||
    process.env.FEEDBACK_ALERT_EMAIL ||
    adminEmails.join(", ") ||
    process.env.SMTP_USER ||
    "";

  const alertThreshold = parseEnvPositiveInt("ALERT_THRESHOLD_PCT", 90);

  return {
    dailyAiReportLimit: parseEnvPositiveInt("DAILY_AI_REPORT_LIMIT", 15),
    dailyGeminiGlobalLimit: parseEnvPositiveInt("DAILY_GEMINI_GLOBAL_LIMIT", 250),
    mongoStorageLimitMb: parseEnvPositiveInt("MONGO_STORAGE_LIMIT_MB", 512),
    cloudinaryStorageLimitMb: parseEnvPositiveInt("CLOUDINARY_STORAGE_LIMIT_MB", 1024),
    cloudinaryBandwidthLimitMb: parseEnvPositiveInt("CLOUDINARY_BANDWIDTH_LIMIT_MB", 25600),
    redisMemoryLimitMb: parseEnvPositiveInt("REDIS_MEMORY_LIMIT_MB", 30),
    nodeMemoryLimitMb: parseEnvPositiveInt("NODE_MEMORY_LIMIT_MB", 0),
    alertThresholdPct: Math.min(99, Math.max(50, alertThreshold)),
    alertEmail: String(defaultAlertEmail).trim(),
  };
}

module.exports = {
  getSystemLimits,
  getRuntimeLimitsSync: getSystemLimits,
  getRuntimeLimits: async () => getSystemLimits(),
};
