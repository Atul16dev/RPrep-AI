const reviewModel = require("../models/review.model");
const bugReportModel = require("../models/bugReport.model");
const userModel = require("../models/user.model");
const cloudinary = require("../config/cloudinary");
const { IMAGE_MIMES, VIDEO_MIMES } = require("../middlewares/file.middleware");
const { sendFeedbackAlert } = require("../services/email.service");
const { scheduleAutoThresholdCheck } = require("../services/systemUsage.service");

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_VIDEO_BYTES = 25 * 1024 * 1024;
const MAX_ATTACHMENTS = 3;

function isCloudinaryConfigured() {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET
  );
}

function parseJsonField(value, fallback) {
  if (value === undefined || value === null || value === "") return fallback;
  if (typeof value === "object") return value;
  if (typeof value === "string") {
    try {
      return JSON.parse(value);
    } catch {
      return fallback;
    }
  }
  return fallback;
}

function sanitizeEnvironment(rawEnv) {
  const parsed = parseJsonField(rawEnv, {});
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {};
  }
  return {
    pageUrl: String(parsed.pageUrl || "").slice(0, 500),
    routePath: String(parsed.routePath || "").slice(0, 200),
    viewport: String(parsed.viewport || "").slice(0, 80),
    userAgent: String(parsed.userAgent || "").slice(0, 350),
    lastError: String(parsed.lastError || "").slice(0, 400),
  };
}

function validateAttachmentSizeAndType(file) {
  const cleanMime = String(file.mimetype || "").split(";")[0].trim().toLowerCase();
  const isImage = IMAGE_MIMES.has(cleanMime);
  const isVideo = VIDEO_MIMES.has(cleanMime);

  if (!isImage && !isVideo) {
    const err = new Error("Unsupported media format. Upload PNG/JPEG/WebP or MP4/WebM/MOV.");
    err.status = 400;
    throw err;
  }

  if (isImage && file.size > MAX_IMAGE_BYTES) {
    const err = new Error("Screenshot images must be 5 MB or smaller.");
    err.status = 400;
    throw err;
  }

  if (isVideo && file.size > MAX_VIDEO_BYTES) {
    const err = new Error("Screen recording videos must be 25 MB or smaller.");
    err.status = 400;
    throw err;
  }
}

async function uploadBugMediaBuffer(file, userId) {
  validateAttachmentSizeAndType(file);

  const cleanMime = String(file.mimetype || "").split(";")[0].trim().toLowerCase();
  const isVideo = VIDEO_MIMES.has(cleanMime);

  const result = await new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: `rprep-ai/bug-reports/${userId}`,
        resource_type: isVideo ? "video" : "image",
      },
      (error, uploaded) => {
        if (error) reject(error);
        else resolve(uploaded);
      }
    );
    stream.end(file.buffer);
  });

  return {
    url: result.secure_url,
    publicId: result.public_id,
    resourceType: result.resource_type === "video" ? "video" : "image",
    originalName: String(file.originalname || "attachment").slice(0, 180),
    mimeType: cleanMime.slice(0, 100),
    bytes: Number(file.size || result.bytes || 0),
  };
}

function filterTrustedPreUploadedAttachments(rawAttachments, userId) {
  const parsed = parseJsonField(rawAttachments, []);
  if (!Array.isArray(parsed)) return [];

  const requiredFolderPrefix = `rprep-ai/bug-reports/${userId}/`;
  return parsed
    .slice(0, MAX_ATTACHMENTS)
    .filter((item) => {
      if (!item || typeof item !== "object") return false;
      const urlOk = typeof item.url === "string" && item.url.startsWith("https://res.cloudinary.com/");
      const publicIdOk =
        typeof item.publicId === "string" && item.publicId.startsWith(requiredFolderPrefix);
      return urlOk && publicIdOk;
    })
    .map((item) => ({
      url: item.url.slice(0, 600),
      publicId: item.publicId.slice(0, 260),
      resourceType: item.resourceType === "video" ? "video" : "image",
      originalName: String(item.originalName || "attachment").slice(0, 180),
      mimeType: String(item.mimeType || "").slice(0, 100),
      bytes: Math.max(0, Number(item.bytes) || 0),
    }));
}

async function destroyCloudinaryAttachments(attachments = []) {
  if (!isCloudinaryConfigured() || !Array.isArray(attachments) || attachments.length === 0) {
    return;
  }

  await Promise.all(
    attachments
      .filter((item) => item?.publicId)
      .map((item) =>
        cloudinary.uploader
          .destroy(item.publicId, {
            resource_type: item.resourceType === "video" ? "video" : "image",
          })
          .catch(() => {})
      )
  );
}

/**
 * GET /api/feedback/reviews (Public)
 * Returns aggregate rating summary, 1-5 star breakdown counts, and paginated public reviews.
 */
async function listPublicReviewsController(req, res) {
  try {
    const rawRating = Number(req.query?.rating);
    const filterRating =
      Number.isInteger(rawRating) && rawRating >= 1 && rawRating <= 5 ? rawRating : null;

    const sortParam = String(req.query?.sort || "recent").toLowerCase();
    const sortQuery =
      sortParam === "highest"
        ? { rating: -1, createdAt: -1 }
        : sortParam === "lowest"
          ? { rating: 1, createdAt: -1 }
          : { createdAt: -1 };

    const page = Math.max(1, parseInt(req.query?.page, 10) || 1);
    const limit = Math.min(30, Math.max(1, parseInt(req.query?.limit, 10) || 12));
    const skip = (page - 1) * limit;

    const listFilter = filterRating ? { isPublic: true, rating: filterRating } : { isPublic: true };

    const [reviews, filteredCount, breakdownRows] = await Promise.all([
      reviewModel
        .find(listFilter)
        .sort(sortQuery)
        .skip(skip)
        .limit(limit)
        .select("authorName authorAvatar authorRole rating category headline comment createdAt")
        .lean(),
      reviewModel.countDocuments(listFilter),
      reviewModel.aggregate([
        { $match: { isPublic: true } },
        {
          $group: {
            _id: "$rating",
            count: { $sum: 1 },
          },
        },
      ]),
    ]);

    const ratingBreakdown = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    let totalReviews = 0;
    let weightedSum = 0;

    for (const row of breakdownRows || []) {
      const star = Number(row?._id);
      const count = Number(row?.count) || 0;
      if (star >= 1 && star <= 5) {
        ratingBreakdown[star] = count;
        totalReviews += count;
        weightedSum += star * count;
      }
    }

    const averageRating = totalReviews > 0 ? Number((weightedSum / totalReviews).toFixed(1)) : 0;
    const totalPages = Math.max(1, Math.ceil((filteredCount || 0) / limit));

    return res.status(200).json({
      averageRating,
      totalReviews,
      ratingBreakdown,
      filteredCount,
      page,
      totalPages,
      reviews,
    });
  } catch (error) {
    console.error("Failed to list public reviews:", error.message);
    return res.status(503).json({ message: "Unable to load reviews right now." });
  }
}

/**
 * GET /api/feedback/reviews/me
 */
async function getMyReviewController(req, res) {
  try {
    const review = await reviewModel.findOne({ user: req.user.id }).lean();
    return res.status(200).json({ review: review || null });
  } catch (error) {
    console.error("Failed to load user review:", error.message);
    return res.status(503).json({ message: "Unable to load your review right now." });
  }
}

/**
 * POST /api/feedback/reviews
 */
async function upsertReviewController(req, res) {
  try {
    const user = await userModel
      .findById(req.user.id)
      .select("username email displayName photoURL preferredExperienceLevel")
      .lean();

    if (!user) {
      return res.status(404).json({ message: "User account not found." });
    }

    const { rating, category = "overall", authorRole = "", headline = "", comment, isPublic = true } =
      req.body;

    const authorName = (user.displayName || user.username || "Candidate").trim().slice(0, 80);

    const review = await reviewModel.findOneAndUpdate(
      { user: req.user.id },
      {
        user: req.user.id,
        authorName,
        authorAvatar: user.photoURL || "",
        authorRole: authorRole || `${user.preferredExperienceLevel || "fresher"} candidate`,
        rating,
        category,
        headline,
        comment,
        isPublic: Boolean(isPublic),
      },
      {
        upsert: true,
        returnDocument: "after",
        setDefaultsOnInsert: true,
      }
    );

    sendFeedbackAlert({
      kind: "review",
      title: headline,
      severityOrRating: rating,
      category,
      reporterName: authorName,
      reporterEmail: user.email,
      summary: comment,
    }).catch(() => {});

    return res.status(200).json({
      message: "Thank you! Your review has been saved.",
      review,
    });
  } catch (error) {
    console.error("Failed to save review:", error.message);
    return res.status(503).json({ message: "Unable to save your review right now." });
  }
}

/**
 * DELETE /api/feedback/reviews/me
 */
async function deleteMyReviewController(req, res) {
  try {
    const deleted = await reviewModel.findOneAndDelete({ user: req.user.id });
    if (!deleted) {
      return res.status(404).json({ message: "No saved review found." });
    }
    return res.status(200).json({ message: "Your review has been removed." });
  } catch (error) {
    console.error("Failed to delete review:", error.message);
    return res.status(503).json({ message: "Unable to delete your review right now." });
  }
}

/**
 * POST /api/feedback/upload-signature
 * Generates a short-lived Cloudinary signature so large videos bypass proxy limits safely.
 */
async function getUploadSignatureController(req, res) {
  if (!isCloudinaryConfigured()) {
    return res.status(200).json({ enabled: false });
  }

  const timestamp = Math.round(Date.now() / 1000);
  const folder = `rprep-ai/bug-reports/${req.user.id}`;
  const signature = cloudinary.utils.api_sign_request(
    { folder, timestamp },
    process.env.CLOUDINARY_API_SECRET
  );

  return res.status(200).json({
    enabled: true,
    cloudName: process.env.CLOUDINARY_CLOUD_NAME,
    apiKey: process.env.CLOUDINARY_API_KEY,
    timestamp,
    folder,
    signature,
  });
}

/**
 * POST /api/feedback/bugs
 */
async function createBugReportController(req, res) {
  let uploadedAttachments = [];
  try {
    const user = await userModel
      .findById(req.user.id)
      .select("username email displayName")
      .lean();

    if (!user) {
      return res.status(404).json({ message: "User account not found." });
    }

    const preUploaded = filterTrustedPreUploadedAttachments(req.body?.attachments, req.user.id);
    const files = Array.isArray(req.files) ? req.files : [];

    if (preUploaded.length + files.length > MAX_ATTACHMENTS) {
      return res.status(400).json({
        message: `You can attach at most ${MAX_ATTACHMENTS} screenshots or videos per bug report.`,
      });
    }

    if (files.length > 0) {
      if (!isCloudinaryConfigured()) {
        return res.status(503).json({
          message:
            "Media storage is currently unavailable on this server. You can still submit the bug description without attachments.",
        });
      }

      uploadedAttachments = await Promise.all(
        files.map((file) => uploadBugMediaBuffer(file, req.user.id))
      );
    }

    const attachments = [...preUploaded, ...uploadedAttachments].slice(0, MAX_ATTACHMENTS);
    const environment = sanitizeEnvironment(req.body?.environment);

    const bugReport = await bugReportModel.create({
      user: req.user.id,
      reporterName: (user.displayName || user.username || "User").trim().slice(0, 80),
      reporterEmail: user.email || "",
      title: req.body.title,
      category: req.body.category || "ui_layout",
      severity: req.body.severity || "medium",
      description: req.body.description,
      expectedBehavior: req.body.expectedBehavior || "",
      attachments,
      environment,
    });

    sendFeedbackAlert({
      kind: "bug",
      title: bugReport.title,
      severityOrRating: bugReport.severity,
      category: bugReport.category,
      reporterName: bugReport.reporterName,
      reporterEmail: bugReport.reporterEmail,
      summary: bugReport.expectedBehavior
        ? `${bugReport.description}\n\nExpected:\n${bugReport.expectedBehavior}`
        : bugReport.description,
      routePath: environment.routePath,
      viewport: environment.viewport,
      attachments,
    }).catch(() => {});

    if (attachments.length > 0) {
      scheduleAutoThresholdCheck();
    }

    return res.status(201).json({
      message: "Bug report submitted! Thank you for helping improve RPrep AI.",
      bugReport,
    });
  } catch (error) {
    if (uploadedAttachments.length > 0) {
      await destroyCloudinaryAttachments(uploadedAttachments);
    }
    const status = error.status || error.statusCode || 503;
    console.error("Failed to create bug report:", error.message);
    return res.status(status).json({
      message: status === 400 ? error.message : "Unable to submit your bug report right now.",
    });
  }
}

/**
 * GET /api/feedback/bugs/me
 */
async function getMyBugReportsController(req, res) {
  try {
    const bugReports = await bugReportModel
      .find({ user: req.user.id })
      .sort({ createdAt: -1 })
      .limit(30)
      .lean();

    return res.status(200).json({ bugReports });
  } catch (error) {
    console.error("Failed to list user bug reports:", error.message);
    return res.status(503).json({ message: "Unable to load your bug reports right now." });
  }
}

/**
 * DELETE /api/feedback/bugs/:bugId
 */
async function deleteMyBugReportController(req, res) {
  try {
    const deleted = await bugReportModel.findOneAndDelete({
      _id: req.params.bugId,
      user: req.user.id,
    });

    if (!deleted) {
      return res.status(404).json({ message: "Bug report not found." });
    }

    await destroyCloudinaryAttachments(deleted.attachments);

    return res.status(200).json({ message: "Bug report removed." });
  } catch (error) {
    console.error("Failed to delete bug report:", error.message);
    return res.status(503).json({ message: "Unable to delete this bug report right now." });
  }
}

module.exports = {
  listPublicReviewsController,
  getMyReviewController,
  upsertReviewController,
  deleteMyReviewController,
  getUploadSignatureController,
  createBugReportController,
  getMyBugReportsController,
  deleteMyBugReportController,
  destroyCloudinaryAttachments,
};
