const { getRedisClient, isRedisReady } = require("../config/redis");
const { sendQuotaThresholdAlertEmail } = require("./email.service");
const { getRuntimeLimitsSync } = require("./systemConfig.service");

const ALERT_COOLDOWN_MS = 6 * 60 * 60 * 1000;
const localAlertCooldowns = new Map();
const recentAlertLogs = [];

function recordAlertEvent(entry) {
  recentAlertLogs.unshift(entry);
  if (recentAlertLogs.length > 20) {
    recentAlertLogs.length = 20;
  }
}

async function shouldThrottleAlert(cooldownKey) {
  const localTs = localAlertCooldowns.get(cooldownKey);
  if (localTs && Date.now() - localTs < ALERT_COOLDOWN_MS) {
    return true;
  }

  if (isRedisReady()) {
    try {
      const redis = getRedisClient();
      const exists = await redis.get(`rprep:qalert:${cooldownKey}`);
      if (exists === "1") {
        localAlertCooldowns.set(cooldownKey, Date.now());
        return true;
      }
    } catch {
      // Fall through cleanly.
    }
  }

  return false;
}

async function markAlertSent(cooldownKey) {
  localAlertCooldowns.set(cooldownKey, Date.now());
  if (isRedisReady()) {
    try {
      const redis = getRedisClient();
      await redis.set(
        `rprep:qalert:${cooldownKey}`,
        "1",
        "EX",
        Math.round(ALERT_COOLDOWN_MS / 1000)
      );
    } catch {
      // Local map cooldown stays intact.
    }
  }
}

async function checkAndNotifyQuotaThreshold({
  metricKey,
  resourceName,
  usedValue,
  limitValue,
  usedLabel,
  limitLabel,
  recommendation = "",
  force = false,
  limitsOverride = null,
}) {
  const limits = limitsOverride || getRuntimeLimitsSync();
  const thresholdPct = Number(limits?.alertThresholdPct) || 90;
  const limitNum = Number(limitValue) || 0;
  const usedNum = Number(usedValue) || 0;

  if (limitNum <= 0) {
    return { triggered: false, sent: false, percentUsed: 0, thresholdPct };
  }

  const percentUsed = Math.round((usedNum / limitNum) * 100);
  if (percentUsed < thresholdPct) {
    return { triggered: false, sent: false, percentUsed, thresholdPct };
  }

  const todayKey = new Date().toISOString().slice(0, 10);
  const cooldownKey = `${metricKey}:${todayKey}`;

  if (!force && (await shouldThrottleAlert(cooldownKey))) {
    return {
      triggered: true,
      sent: false,
      throttled: true,
      percentUsed,
      thresholdPct,
      recipient: limits.alertEmail || "",
    };
  }

  const recipient = limits.alertEmail || "";
  let sent = false;
  try {
    sent = await sendQuotaThresholdAlertEmail({
      recipient,
      resourceName,
      usedLabel: usedLabel || String(usedNum),
      limitLabel: limitLabel || String(limitNum),
      percentUsed,
      thresholdPct,
      recommendation,
    });
    if (sent || !force) {
      await markAlertSent(cooldownKey);
    }
    recordAlertEvent({
      metricKey,
      resourceName,
      percentUsed,
      thresholdPct,
      recipient: recipient || "Not configured",
      sent,
      at: new Date().toISOString(),
    });
  } catch (error) {
    recordAlertEvent({
      metricKey,
      resourceName,
      percentUsed,
      thresholdPct,
      recipient: recipient || "Not configured",
      sent: false,
      error: error.message,
      at: new Date().toISOString(),
    });
  }

  return {
    triggered: true,
    sent,
    percentUsed,
    thresholdPct,
    recipient,
  };
}

function getRecentAlertLogs() {
  return [...recentAlertLogs];
}

function clearAlertLogsForTest() {
  localAlertCooldowns.clear();
  recentAlertLogs.length = 0;
}

module.exports = {
  checkAndNotifyQuotaThreshold,
  getRecentAlertLogs,
  clearAlertLogsForTest,
};
