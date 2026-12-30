const userModel = require("../models/user.model");
const interviewReportModel = require("../models/interviewReport.model");
const reportJobModel = require("../models/reportJob.model");
const aiCacheModel = require("../models/aiCache.model");
const refreshSessionModel = require("../models/refreshSession.model");
const reviewModel = require("../models/review.model");
const bugReportModel = require("../models/bugReport.model");
const cloudinary = require("../config/cloudinary");
const { getRedisClient, isRedisReady } = require("../config/redis");
const { getDailyAiLimit } = require("../services/aiCache.service");
const { collectSystemUsageSnapshot } = require("../services/systemUsage.service");
const { revokeAllUserSessions, setUserBlockedCache } = require("../services/tokenBlacklist.service");
const { resolveEffectiveRole } = require("../utils/admin.util");
const { destroyCloudinaryAttachments } = require("./feedback.controller");

function escapeRegex(value) {
  return String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function getTodayDateKeyAndStart() {
  const todayKey = new Date().toISOString().slice(0, 10);
  const startOfDay = new Date(`${todayKey}T00:00:00.000Z`);
  return { todayKey, startOfDay };
}

async function getRedisQuotaMap(userIds, todayKey) {
  const map = new Map();
  if (!isRedisReady() || !Array.isArray(userIds) || userIds.length === 0) {
    return map;
  }
  try {
    const redis = getRedisClient();
    const keys = userIds.map((id) => `rprep:quota:${id}:${todayKey}`);
    const values = await redis.mget(keys);
    userIds.forEach((id, idx) => {
      const parsed = Number.parseInt(values?.[idx] || "0", 10);
      if (Number.isFinite(parsed) && parsed > 0) {
        map.set(String(id), parsed);
      }
    });
  } catch {
    // Fall back to MongoDB job counts cleanly.
  }
  return map;
}

/**
 * GET /api/admin/overview
 */
async function getAdminOverviewController(req, res) {
  try {
    const { startOfDay } = getTodayDateKeyAndStart();
    const [
      totalUsers,
      blockedUsers,
      totalReports,
      openBugReports,
      totalReviews,
      todayJobs,
    ] = await Promise.all([
      userModel.countDocuments({}),
      userModel.countDocuments({ isBlocked: true }),
      interviewReportModel.countDocuments({}),
      bugReportModel.countDocuments({ status: { $ne: "resolved" } }),
      reviewModel.countDocuments({}),
      reportJobModel
        .find({ createdAt: { $gte: startOfDay } })
        .select("cacheHit status")
        .lean(),
    ]);

    const safeJobs = Array.isArray(todayJobs) ? todayJobs : [];
    const reportsToday = safeJobs.filter((j) => j.status === "completed").length;
    const cacheHitsToday = safeJobs.filter((j) => j.status === "completed" && j.cacheHit).length;
    const uncachedReportsToday = safeJobs.filter(
      (j) => !j.cacheHit && ["generating_ai", "saving", "completed"].includes(j.status)
    ).length;

    return res.status(200).json({
      overview: {
        totalUsers,
        blockedUsers,
        activeUsers: Math.max(0, totalUsers - blockedUsers),
        totalReports,
        openBugReports,
        totalReviews,
        reportsToday,
        cacheHitsToday,
        uncachedReportsToday,
        dailyAiLimit: getDailyAiLimit(),
      },
    });
  } catch (error) {
    console.error("Admin overview error:", error.message);
    return res.status(503).json({ message: "Unable to load admin overview metrics." });
  }
}

/**
 * GET /api/admin/users
 */
async function listAdminUsersController(req, res) {
  try {
    const page = Math.max(1, parseInt(req.query?.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query?.limit, 10) || 15));
    const skip = (page - 1) * limit;
    const rawQ = typeof req.query?.q === "string" ? req.query.q.trim() : "";
    const statusFilter = String(req.query?.status || "all").toLowerCase();

    const queryFilter = {};
    if (rawQ) {
      const rx = new RegExp(escapeRegex(rawQ.slice(0, 80)), "i");
      queryFilter.$or = [{ email: rx }, { username: rx }, { displayName: rx }];
    }
    if (statusFilter === "blocked") {
      queryFilter.isBlocked = true;
    } else if (statusFilter === "active") {
      queryFilter.isBlocked = { $ne: true };
    } else if (statusFilter === "google") {
      queryFilter.authProvider = "google";
    } else if (statusFilter === "local") {
      queryFilter.authProvider = "local";
    }

    const { todayKey, startOfDay } = getTodayDateKeyAndStart();
    const dailyLimit = getDailyAiLimit();

    const [users, total] = await Promise.all([
      userModel
        .find(queryFilter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .select(
          "username email displayName photoURL authProvider role isBlocked blockedReason blockedAt createdAt preferredExperienceLevel savedResumeName"
        )
        .lean(),
      userModel.countDocuments(queryFilter),
    ]);

    const userIds = users.map((u) => u._id);

    const [reportCounts, mongoTodayQuota, redisQuotaMap] = await Promise.all([
      userIds.length
        ? interviewReportModel.aggregate([
            { $match: { user: { $in: userIds } } },
            { $group: { _id: "$user", count: { $sum: 1 } } },
          ])
        : [],
      userIds.length
        ? reportJobModel.aggregate([
            {
              $match: {
                user: { $in: userIds },
                createdAt: { $gte: startOfDay },
                cacheHit: false,
                status: { $in: ["generating_ai", "saving", "completed"] },
              },
            },
            { $group: { _id: "$user", count: { $sum: 1 } } },
          ])
        : [],
      getRedisQuotaMap(userIds, todayKey),
    ]);

    const reportsByUser = new Map(reportCounts.map((row) => [String(row._id), row.count]));
    const mongoQuotaByUser = new Map(mongoTodayQuota.map((row) => [String(row._id), row.count]));

    const formattedUsers = users.map((u) => {
      const uid = String(u._id);
      const effectiveRole = resolveEffectiveRole(u);
      const todayQuotaUsed = Math.max(
        redisQuotaMap.get(uid) || 0,
        mongoQuotaByUser.get(uid) || 0
      );

      return {
        id: uid,
        username: u.username,
        email: u.email,
        displayName: u.displayName || u.username,
        photoURL: u.photoURL || "",
        authProvider: u.authProvider || "local",
        role: effectiveRole,
        isBlocked: Boolean(u.isBlocked),
        blockedReason: u.blockedReason || "",
        blockedAt: u.blockedAt || null,
        reportsCount: reportsByUser.get(uid) || 0,
        todayQuotaUsed,
        dailyQuotaLimit: dailyLimit,
        createdAt: u.createdAt || null,
      };
    });

    return res.status(200).json({
      users: formattedUsers,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (error) {
    console.error("Admin users list error:", error.message);
    return res.status(503).json({ message: "Unable to load users right now." });
  }
}

/**
 * PATCH /api/admin/users/:userId/block
 */
async function toggleUserBlockController(req, res) {
  try {
    const { userId } = req.params;
    const { isBlocked, reason = "" } = req.body;

    if (String(userId) === String(req.user.id)) {
      return res.status(400).json({ message: "You cannot block your own administrator account." });
    }

    const target = await userModel.findById(userId).select("email role tokenVersion isBlocked").lean();
    if (!target) {
      return res.status(404).json({ message: "User account not found." });
    }

    if (resolveEffectiveRole(target) === "admin") {
      return res.status(400).json({ message: "Administrator accounts cannot be blocked here." });
    }

    const nextVersion = (target.tokenVersion || 0) + (isBlocked ? 1 : 0);
    const updateDoc = isBlocked
      ? {
          isBlocked: true,
          blockedReason: reason || "Suspended due to spam or policy violation",
          blockedAt: new Date(),
          tokenVersion: nextVersion,
        }
      : {
          isBlocked: false,
          blockedReason: "",
          blockedAt: null,
        };

    const updated = await userModel
      .findByIdAndUpdate(userId, updateDoc, { returnDocument: "after" })
      .select("username email displayName isBlocked blockedReason blockedAt role")
      .lean();

    await setUserBlockedCache(userId, Boolean(isBlocked));
    if (isBlocked) {
      await Promise.all([
        refreshSessionModel.deleteMany({ user: userId }),
        revokeAllUserSessions(userId, nextVersion, 30 * 60),
      ]);
    }

    return res.status(200).json({
      message: isBlocked ? "User blocked and sessions revoked immediately." : "User access restored.",
      user: {
        id: String(updated._id),
        username: updated.username,
        email: updated.email,
        displayName: updated.displayName || updated.username,
        role: resolveEffectiveRole(updated),
        isBlocked: Boolean(updated.isBlocked),
        blockedReason: updated.blockedReason || "",
        blockedAt: updated.blockedAt || null,
      },
    });
  } catch (error) {
    console.error("Admin block toggle error:", error.message);
    return res.status(503).json({ message: "Unable to update user status right now." });
  }
}

/**
 * POST /api/admin/users/:userId/reset-quota
 */
async function resetUserQuotaController(req, res) {
  try {
    const { userId } = req.params;
    const target = await userModel.findById(userId).select("_id").lean();
    if (!target) {
      return res.status(404).json({ message: "User account not found." });
    }

    const { todayKey } = getTodayDateKeyAndStart();
    if (isRedisReady()) {
      const redis = getRedisClient();
      await redis.del(`rprep:quota:${userId}:${todayKey}`).catch(() => {});
    }

    return res.status(200).json({
      message: isRedisReady()
        ? "Today's Redis AI quota counter reset for this user."
        : "User quota reset acknowledged (Redis inactive; MongoDB job history tracks uncached runs).",
    });
  } catch (error) {
    console.error("Admin reset quota error:", error.message);
    return res.status(503).json({ message: "Unable to reset quota right now." });
  }
}

/**
 * DELETE /api/admin/users/:userId
 */
async function deleteAdminUserController(req, res) {
  try {
    const { userId } = req.params;

    if (String(userId) === String(req.user.id)) {
      return res.status(400).json({ message: "You cannot delete your own active administrator account." });
    }

    const target = await userModel.findById(userId).select("email role photoURL tokenVersion").lean();
    if (!target) {
      return res.status(404).json({ message: "User account not found." });
    }

    if (resolveEffectiveRole(target) === "admin") {
      return res.status(400).json({ message: "Administrator accounts cannot be removed here." });
    }

    const nextVersion = (target.tokenVersion || 0) + 1;
    const bugReports = await bugReportModel.find({ user: userId }).select("attachments").lean();
    const bugAttachments = bugReports.flatMap((rep) =>
      Array.isArray(rep.attachments) ? rep.attachments : []
    );

    await Promise.all([
      interviewReportModel.deleteMany({ user: userId }),
      reportJobModel.deleteMany({ user: userId }),
      refreshSessionModel.deleteMany({ user: userId }),
      reviewModel.deleteMany({ user: userId }),
      bugReportModel.deleteMany({ user: userId }),
    ]);

    if (
      target.photoURL &&
      target.photoURL.includes("res.cloudinary.com") &&
      process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET
    ) {
      await cloudinary.uploader
        .destroy(`rprep-ai/profiles/profile_${userId}`, { resource_type: "image" })
        .catch(() => {});
    }

    if (bugAttachments.length > 0) {
      await destroyCloudinaryAttachments(bugAttachments);
    }

    await userModel.deleteOne({ _id: userId });
    await Promise.all([
      setUserBlockedCache(userId, true),
      revokeAllUserSessions(userId, nextVersion, 30 * 60),
    ]);

    return res.status(200).json({ message: "User and all associated data deleted permanently." });
  } catch (error) {
    console.error("Admin delete user error:", error.message);
    return res.status(503).json({ message: "Unable to delete user right now." });
  }
}

/**
 * GET /api/admin/usage
 * Live API limits, multi-storage usage meters, rate limiters, and automatic threshold status.
 */
async function getAdminSystemUsageController(req, res) {
  try {
    const snapshot = await collectSystemUsageSnapshot();
    return res.status(200).json(snapshot);
  } catch (error) {
    console.error("Admin system usage error:", error.message);
    return res.status(503).json({ message: "Unable to collect system usage metrics right now." });
  }
}

/**
 * POST /api/admin/usage/purge-cache
 */
async function purgeStaleCacheAndJobsController(req, res) {
  try {
    const [cacheRes, jobsRes] = await Promise.all([
      aiCacheModel.deleteMany({}),
      reportJobModel.deleteMany({ status: "failed" }),
    ]);

    return res.status(200).json({
      message: `Cleared ${cacheRes?.deletedCount || 0} cached AI entries and ${jobsRes?.deletedCount || 0} failed queue jobs.`,
      deletedCaches: cacheRes?.deletedCount || 0,
      deletedFailedJobs: jobsRes?.deletedCount || 0,
    });
  } catch (error) {
    console.error("Admin cache purge error:", error.message);
    return res.status(503).json({ message: "Unable to clear cached entries right now." });
  }
}

/**
 * GET /api/admin/feedback
 */
async function listAdminFeedbackController(req, res) {
  try {
    const [bugReports, reviews] = await Promise.all([
      bugReportModel.find({}).sort({ createdAt: -1 }).limit(40).lean(),
      reviewModel.find({}).sort({ createdAt: -1 }).limit(40).lean(),
    ]);

    return res.status(200).json({ bugReports, reviews });
  } catch (error) {
    console.error("Admin feedback list error:", error.message);
    return res.status(503).json({ message: "Unable to load moderation queue right now." });
  }
}

/**
 * PATCH /api/admin/bugs/:bugId/status
 */
async function updateBugStatusController(req, res) {
  try {
    const updated = await bugReportModel
      .findByIdAndUpdate(
        req.params.bugId,
        { status: req.body.status },
        { returnDocument: "after" }
      )
      .lean();

    if (!updated) {
      return res.status(404).json({ message: "Bug report not found." });
    }

    return res.status(200).json({ message: "Bug status updated.", bugReport: updated });
  } catch (error) {
    console.error("Admin bug status update error:", error.message);
    return res.status(503).json({ message: "Unable to update bug status right now." });
  }
}

/**
 * DELETE /api/admin/bugs/:bugId
 */
async function deleteAdminBugController(req, res) {
  try {
    const deleted = await bugReportModel.findByIdAndDelete(req.params.bugId);
    if (!deleted) {
      return res.status(404).json({ message: "Bug report not found." });
    }
    await destroyCloudinaryAttachments(deleted.attachments);
    return res.status(200).json({ message: "Bug report deleted." });
  } catch (error) {
    console.error("Admin bug delete error:", error.message);
    return res.status(503).json({ message: "Unable to delete bug report right now." });
  }
}

/**
 * PATCH /api/admin/reviews/:reviewId/visibility
 */
async function toggleReviewVisibilityController(req, res) {
  try {
    const updated = await reviewModel
      .findByIdAndUpdate(
        req.params.reviewId,
        { isPublic: Boolean(req.body.isPublic) },
        { returnDocument: "after" }
      )
      .lean();

    if (!updated) {
      return res.status(404).json({ message: "Review not found." });
    }

    return res.status(200).json({ message: "Review visibility updated.", review: updated });
  } catch (error) {
    console.error("Admin review toggle error:", error.message);
    return res.status(503).json({ message: "Unable to update review visibility right now." });
  }
}

/**
 * DELETE /api/admin/reviews/:reviewId
 */
async function deleteAdminReviewController(req, res) {
  try {
    const deleted = await reviewModel.findByIdAndDelete(req.params.reviewId);
    if (!deleted) {
      return res.status(404).json({ message: "Review not found." });
    }
    return res.status(200).json({ message: "Review removed." });
  } catch (error) {
    console.error("Admin review delete error:", error.message);
    return res.status(503).json({ message: "Unable to delete review right now." });
  }
}

module.exports = {
  getAdminOverviewController,
  listAdminUsersController,
  toggleUserBlockController,
  resetUserQuotaController,
  deleteAdminUserController,
  getAdminSystemUsageController,
  purgeStaleCacheAndJobsController,
  listAdminFeedbackController,
  updateBugStatusController,
  deleteAdminBugController,
  toggleReviewVisibilityController,
  deleteAdminReviewController,
};
