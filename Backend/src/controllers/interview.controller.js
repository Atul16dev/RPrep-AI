const mongoose = require("mongoose");
const interviewReportModel = require("../models/interviewReport.model");
const reportJobModel = require("../models/reportJob.model");
const {
  enqueueReportJob,
  subscribeToJobUpdates,
} = require("../services/reportQueue.service");

const MAX_JOB_DESCRIPTION_CHARS = 20000;
const MAX_SELF_DESCRIPTION_CHARS = 10000;

function isPdfBuffer(buffer) {
  return (
    Buffer.isBuffer(buffer) &&
    buffer.length >= 5 &&
    buffer.subarray(0, 5).toString("ascii") === "%PDF-"
  );
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function formatJobSnapshot(job) {
  return {
    id: String(job._id),
    status: job.status,
    progress: job.progress,
    stageMessage: job.stageMessage,
    reportId: job.reportId ? String(job.reportId) : null,
    cacheHit: Boolean(job.cacheHit),
    errorMessage: job.errorMessage || "",
  };
}

function encodeCursor(doc) {
  if (!doc?.createdAt || !doc?._id) return null;
  const iso = new Date(doc.createdAt).toISOString();
  return `${iso}|${String(doc._id)}`;
}

function decodeCursor(rawCursor) {
  if (typeof rawCursor !== "string" || !rawCursor.includes("|")) return null;
  const [isoPart, idPart] = rawCursor.split("|");
  const date = new Date(isoPart);
  if (Number.isNaN(date.getTime()) || !mongoose.Types.ObjectId.isValid(idPart)) {
    return null;
  }
  return { date, id: new mongoose.Types.ObjectId(idPart) };
}

async function generateInterviewReportController(req, res) {
  try {
    if (!req.file) {
      return res.status(400).json({ message: "A PDF resume is required" });
    }

    if (req.file.mimetype !== "application/pdf" || !isPdfBuffer(req.file.buffer)) {
      return res.status(400).json({ message: "Only valid PDF resumes are supported" });
    }

    const { selfDescription, jobDescription } = req.body || {};

    if (
      typeof selfDescription !== "string" ||
      typeof jobDescription !== "string" ||
      !selfDescription.trim() ||
      !jobDescription.trim()
    ) {
      return res.status(400).json({
        message: "Job description and self description are required",
      });
    }

    if (jobDescription.trim().length > MAX_JOB_DESCRIPTION_CHARS) {
      return res.status(400).json({
        message: `Job description must be ${MAX_JOB_DESCRIPTION_CHARS} characters or fewer`,
      });
    }

    if (selfDescription.trim().length > MAX_SELF_DESCRIPTION_CHARS) {
      return res.status(400).json({
        message: `Self description must be ${MAX_SELF_DESCRIPTION_CHARS} characters or fewer`,
      });
    }

    const job = await enqueueReportJob({
      userId: req.user.id,
      fileBuffer: Buffer.from(req.file.buffer),
      selfDescription: selfDescription.trim(),
      jobDescription: jobDescription.trim(),
    });

    return res.status(202).json({
      message: "Interview report generation queued",
      jobId: String(job._id),
      status: job.status,
      progress: job.progress,
      stageMessage: job.stageMessage,
    });
  } catch (error) {
    console.error("Failed to enqueue interview report job:", error.message);
    return res.status(503).json({
      message: "Report generation queue is temporarily unavailable. Please try again.",
    });
  }
}

async function getReportJobStatusController(req, res) {
  const { jobId } = req.params;

  if (!mongoose.Types.ObjectId.isValid(jobId)) {
    return res.status(400).json({ message: "Invalid job ID" });
  }

  try {
    const job = await reportJobModel
      .findOne({ _id: jobId, user: req.user.id })
      .lean();

    if (!job) {
      return res.status(404).json({ message: "Report job not found" });
    }

    return res.status(200).json({ job: formatJobSnapshot(job) });
  } catch (error) {
    console.error("Report job status lookup failed:", error.message);
    return res.status(503).json({ message: "Job status is temporarily unavailable" });
  }
}

async function streamReportJobController(req, res) {
  const { jobId } = req.params;

  if (!mongoose.Types.ObjectId.isValid(jobId)) {
    return res.status(400).json({ message: "Invalid job ID" });
  }

  let initialJob;
  try {
    initialJob = await reportJobModel
      .findOne({ _id: jobId, user: req.user.id })
      .lean();
  } catch (error) {
    console.error("Report job stream lookup failed:", error.message);
    return res.status(503).json({ message: "Job stream is temporarily unavailable" });
  }

  if (!initialJob) {
    return res.status(404).json({ message: "Report job not found" });
  }

  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  if (typeof res.flushHeaders === "function") {
    res.flushHeaders();
  }

  const sendEvent = (payload) => {
    if (res.writableEnded) return;
    res.write(`event: progress\ndata: ${JSON.stringify(payload)}\n\n`);
  };

  const initialSnapshot = formatJobSnapshot(initialJob);
  sendEvent(initialSnapshot);

  if (initialSnapshot.status === "completed" || initialSnapshot.status === "failed") {
    res.end();
    return undefined;
  }

  let closed = false;
  let heartbeat = null;
  let unsubscribe = null;

  const cleanup = () => {
    if (closed) return;
    closed = true;
    if (heartbeat) clearInterval(heartbeat);
    if (typeof unsubscribe === "function") unsubscribe();
    if (!res.writableEnded) res.end();
  };

  unsubscribe = subscribeToJobUpdates(jobId, (update) => {
    sendEvent(update);
    if (update.status === "completed" || update.status === "failed") {
      cleanup();
    }
  });

  heartbeat = setInterval(() => {
    if (!res.writableEnded) {
      res.write(": ping\n\n");
    }
  }, 15_000);

  if (typeof heartbeat.unref === "function") {
    heartbeat.unref();
  }

  req.on("close", cleanup);
  return undefined;
}

async function getInterviewReportByIdController(req, res) {
  const { interviewId } = req.params;

  if (!mongoose.Types.ObjectId.isValid(interviewId)) {
    return res.status(400).json({ message: "Invalid interview report ID" });
  }

  try {
    const interviewReport = await interviewReportModel
      .findOne({
        _id: interviewId,
        user: req.user.id,
      })
      .lean();

    if (!interviewReport) {
      return res.status(404).json({ message: "Interview report not found" });
    }

    return res.status(200).json({ interviewReport });
  } catch (error) {
    console.error("Interview report lookup failed:", error.message);
    return res
      .status(503)
      .json({ message: "Interview report is temporarily unavailable" });
  }
}

async function getAllInterviewReportsController(req, res) {
  const page = Math.max(Number.parseInt(req.query.page, 10) || 1, 1);
  const limit = Math.min(
    Math.max(Number.parseInt(req.query.limit, 10) || 20, 1),
    50
  );
  const search = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 120) : "";
  const searchMode = req.query.searchMode === "text" ? "text" : "regex";
  const parsedCursor = decodeCursor(req.query.cursor);

  try {
    const baseFilter = { user: req.user.id };
    if (search) {
      if (searchMode === "text") {
        baseFilter.$text = { $search: search };
      } else {
        const searchRegex = new RegExp(escapeRegex(search), "i");
        baseFilter.$or = [{ position: searchRegex }, { jobDescription: searchRegex }];
      }
    }

    const queryFilter = parsedCursor
      ? {
          $and: [
            baseFilter,
            {
              $or: [
                { createdAt: { $lt: parsedCursor.date } },
                { createdAt: parsedCursor.date, _id: { $lt: parsedCursor.id } },
              ],
            },
          ],
        }
      : baseFilter;

    if (parsedCursor) {
      const [rows, total] = await Promise.all([
        interviewReportModel
          .find(queryFilter)
          .sort({ createdAt: -1, _id: -1 })
          .limit(limit + 1)
          .select("candidateName position matchScore jobDescription createdAt")
          .lean(),
        interviewReportModel.countDocuments(baseFilter),
      ]);

      const hasMore = rows.length > limit;
      const interviewReports = hasMore ? rows.slice(0, limit) : rows;
      const lastItem = interviewReports[interviewReports.length - 1];

      return res.status(200).json({
        message: "Interview reports fetched successfully",
        interviewReports,
        pagination: {
          limit,
          total,
          hasMore,
          nextCursor: hasMore ? encodeCursor(lastItem) : null,
        },
      });
    }

    const skip = (page - 1) * limit;
    const [interviewReports, total] = await Promise.all([
      interviewReportModel
        .find(baseFilter)
        .sort({ createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .select("candidateName position matchScore jobDescription createdAt")
        .lean(),
      interviewReportModel.countDocuments(baseFilter),
    ]);

    const totalPages = Math.ceil(total / limit);
    const hasMore = page < totalPages;
    const lastItem = interviewReports[interviewReports.length - 1];

    return res.status(200).json({
      message: "Interview reports fetched successfully",
      interviewReports,
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasMore,
        nextCursor: hasMore ? encodeCursor(lastItem) : null,
      },
    });
  } catch (error) {
    console.error("Interview report history lookup failed:", error.message);
    return res
      .status(503)
      .json({ message: "Interview report history is temporarily unavailable" });
  }
}

async function deleteInterviewReportController(req, res) {
  const { interviewId } = req.params;

  if (!mongoose.Types.ObjectId.isValid(interviewId)) {
    return res.status(400).json({ message: "Invalid interview report ID" });
  }

  try {
    const deleted = await interviewReportModel
      .findOneAndDelete({
        _id: interviewId,
        user: req.user.id,
      })
      .lean();

    if (!deleted) {
      return res.status(404).json({ message: "Interview report not found" });
    }

    return res.status(200).json({
      message: "Interview report deleted successfully",
      deletedId: interviewId,
    });
  } catch (error) {
    console.error("Interview report deletion failed:", error.message);
    return res
      .status(503)
      .json({ message: "Unable to delete interview report right now" });
  }
}

async function updateReportProgressController(req, res) {
  const { interviewId } = req.params;

  if (!mongoose.Types.ObjectId.isValid(interviewId)) {
    return res.status(400).json({ message: "Invalid interview report ID" });
  }

  const { completedTasks } = req.body || {};

  if (
    !Array.isArray(completedTasks) ||
    completedTasks.length > 200 ||
    completedTasks.some((item) => typeof item !== "string" || item.length > 64)
  ) {
    return res.status(400).json({
      message: "completedTasks must be an array of task identifiers",
    });
  }

  const sanitizedTasks = [...new Set(completedTasks.map((item) => item.trim()).filter(Boolean))];

  try {
    const updated = await interviewReportModel
      .findOneAndUpdate(
        { _id: interviewId, user: req.user.id },
        { $set: { completedTasks: sanitizedTasks } },
        { new: true }
      )
      .select("completedTasks")
      .lean();

    if (!updated) {
      return res.status(404).json({ message: "Interview report not found" });
    }

    return res.status(200).json({
      message: "Preparation progress saved",
      completedTasks: updated.completedTasks || [],
    });
  } catch (error) {
    console.error("Report progress update failed:", error.message);
    return res
      .status(503)
      .json({ message: "Unable to save preparation progress right now" });
  }
}

module.exports = {
  generateInterviewReportController,
  getReportJobStatusController,
  streamReportJobController,
  getInterviewReportByIdController,
  getAllInterviewReportsController,
  deleteInterviewReportController,
  updateReportProgressController,
};
