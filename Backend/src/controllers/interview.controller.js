const mongoose = require("mongoose");
const interviewReportModel = require("../models/interviewReport.model");
const reportJobModel = require("../models/reportJob.model");
const userModel = require("../models/user.model");
const { evaluateMockAnswer } = require("../services/ai.service");
const {
  enqueueReportJob,
  subscribeToJobUpdates,
} = require("../services/reportQueue.service");

const MAX_JOB_DESCRIPTION_CHARS = 20000;
const MAX_SELF_DESCRIPTION_CHARS = 10000;
const MAX_MOCK_ANSWER_CHARS = 5000;
const ALLOWED_EXPERIENCE_LEVELS = new Set(["fresher", "mid", "senior"]);
const ALLOWED_FOCUS_MODES = new Set(["full", "dsa", "system_design", "behavioral"]);
const SEVERITY_WEIGHT = { high: 3, medium: 2, low: 1 };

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
    const {
      selfDescription,
      jobDescription,
      experienceLevel,
      focusMode,
      useSavedResume,
      saveProfile,
    } = req.body || {};

    const resolvedLevel = experienceLevel === undefined || experienceLevel === ""
      ? "fresher"
      : String(experienceLevel).trim();
    const resolvedFocus = focusMode === undefined || focusMode === ""
      ? "full"
      : String(focusMode).trim();

    if (!ALLOWED_EXPERIENCE_LEVELS.has(resolvedLevel)) {
      return res.status(400).json({ message: "Invalid experience level selected" });
    }

    if (!ALLOWED_FOCUS_MODES.has(resolvedFocus)) {
      return res.status(400).json({ message: "Invalid focus mode selected" });
    }

    const wantsSavedResume = useSavedResume === true || useSavedResume === "true";
    let savedResumeText = "";
    let fileBuffer = null;
    let fileName = "";

    if (req.file) {
      if (req.file.mimetype !== "application/pdf" || !isPdfBuffer(req.file.buffer)) {
        return res.status(400).json({ message: "Only valid PDF resumes are supported" });
      }
      fileBuffer = Buffer.from(req.file.buffer);
      fileName = req.file.originalname || "resume.pdf";
    } else if (wantsSavedResume) {
      const userRecord = await userModel
        .findById(req.user.id)
        .select("savedResumeText savedResumeName")
        .lean();

      if (!userRecord?.savedResumeText || !userRecord.savedResumeText.trim()) {
        return res.status(400).json({
          message: "No saved resume found in your profile. Please upload a PDF resume.",
        });
      }
      savedResumeText = userRecord.savedResumeText;
      fileName = userRecord.savedResumeName || "Saved Resume.pdf";
    } else {
      return res.status(400).json({ message: "A PDF resume is required" });
    }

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

    const shouldSaveProfile = saveProfile === true || saveProfile === "true";

    const job = await enqueueReportJob({
      userId: req.user.id,
      fileBuffer,
      fileName,
      savedResumeText,
      selfDescription: selfDescription.trim(),
      jobDescription: jobDescription.trim(),
      experienceLevel: resolvedLevel,
      focusMode: resolvedFocus,
      saveProfile: shouldSaveProfile,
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
          .select("candidateName position matchScore experienceLevel focusMode jobDescription createdAt")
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
        .select("candidateName position matchScore experienceLevel focusMode jobDescription createdAt")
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
        { returnDocument: "after" }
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

function buildAnalyticsSummary(reports) {
  const list = Array.isArray(reports) ? reports : [];
  const totalReports = list.length;

  if (totalReports === 0) {
    return {
      totalReports: 0,
      averageMatchScore: 0,
      bestMatchScore: 0,
      latestMatchScore: null,
      scoreDelta: null,
      scoreTrend: [],
      tasksCompleted: 0,
      totalTasks: 0,
      completionRate: 0,
      questionsPracticed: 0,
      averagePracticeScore: null,
      topSkillGaps: [],
    };
  }

  let scoreSum = 0;
  let bestMatchScore = 0;
  let tasksCompleted = 0;
  let totalTasks = 0;
  let questionsPracticed = 0;
  let practiceScoreSum = 0;
  const gapMap = new Map();

  for (const report of list) {
    const score = Number(report.matchScore) || 0;
    scoreSum += score;
    if (score > bestMatchScore) bestMatchScore = score;

    const validKeys = new Set();
    for (const phase of report.preparationPlan || []) {
      const tasks = Array.isArray(phase?.tasks) ? phase.tasks : [];
      for (let i = 0; i < tasks.length; i++) {
        validKeys.add(`${phase.day}::${i}`);
      }
    }
    totalTasks += validKeys.size;
    for (const key of new Set(report.completedTasks || [])) {
      if (validKeys.has(key)) tasksCompleted += 1;
    }

    for (const attempt of report.practiceAttempts || []) {
      questionsPracticed += 1;
      practiceScoreSum += Number(attempt.overallScore) || 0;
    }

    const seenGapInReport = new Set();
    for (const gap of report.skillGaps || []) {
      const label = typeof gap?.skill === "string" ? gap.skill.trim() : "";
      if (!label) continue;
      const key = label.toLowerCase();
      if (seenGapInReport.has(key)) continue;
      seenGapInReport.add(key);

      const severity = SEVERITY_WEIGHT[gap.severity] ? gap.severity : "low";
      const existing = gapMap.get(key) || {
        skill: label,
        count: 0,
        highCount: 0,
        weight: 0,
        highestSeverity: "low",
      };
      existing.count += 1;
      if (severity === "high") existing.highCount += 1;
      existing.weight += SEVERITY_WEIGHT[severity];
      if (SEVERITY_WEIGHT[severity] > SEVERITY_WEIGHT[existing.highestSeverity]) {
        existing.highestSeverity = severity;
      }
      gapMap.set(key, existing);
    }
  }

  const latestMatchScore = Number(list[0].matchScore) || 0;
  const previousMatchScore = list[1] !== undefined ? Number(list[1].matchScore) || 0 : null;
  const scoreDelta = previousMatchScore !== null ? latestMatchScore - previousMatchScore : null;

  const scoreTrend = list
    .slice(0, 8)
    .reverse()
    .map((item) => ({
      id: String(item._id),
      position: item.position || "Interview",
      matchScore: Number(item.matchScore) || 0,
      createdAt: item.createdAt,
    }));

  const topSkillGaps = [...gapMap.values()]
    .sort((a, b) => b.weight - a.weight || b.count - a.count)
    .slice(0, 6)
    .map(({ skill, count, highCount, highestSeverity }) => ({
      skill,
      count,
      highCount,
      highestSeverity,
    }));

  return {
    totalReports,
    averageMatchScore: Math.round(scoreSum / totalReports),
    bestMatchScore,
    latestMatchScore,
    scoreDelta,
    scoreTrend,
    tasksCompleted,
    totalTasks,
    completionRate: totalTasks > 0 ? Math.round((tasksCompleted / totalTasks) * 100) : 0,
    questionsPracticed,
    averagePracticeScore:
      questionsPracticed > 0 ? Math.round(practiceScoreSum / questionsPracticed) : null,
    topSkillGaps,
  };
}

async function getInterviewAnalyticsController(req, res) {
  try {
    const reports = await interviewReportModel
      .find({ user: req.user.id })
      .sort({ createdAt: -1 })
      .select("position matchScore skillGaps preparationPlan completedTasks practiceAttempts createdAt")
      .lean();

    return res.status(200).json({
      analytics: buildAnalyticsSummary(reports),
    });
  } catch (error) {
    console.error("Interview analytics lookup failed:", error.message);
    return res
      .status(503)
      .json({ message: "Unable to load readiness analytics right now" });
  }
}

async function practiceMockQuestionController(req, res) {
  const { interviewId } = req.params;

  if (!mongoose.Types.ObjectId.isValid(interviewId)) {
    return res.status(400).json({ message: "Invalid interview report ID" });
  }

  const { questionType, questionIndex, userAnswer } = req.body || {};

  if (questionType !== "technical" && questionType !== "behavioral") {
    return res.status(400).json({ message: "questionType must be technical or behavioral" });
  }

  if (!Number.isInteger(questionIndex) || questionIndex < 0) {
    return res.status(400).json({ message: "questionIndex must be a non-negative integer" });
  }

  const trimmedAnswer = typeof userAnswer === "string" ? userAnswer.trim() : "";
  if (trimmedAnswer.length < 10) {
    return res.status(400).json({
      message: "Please write or speak at least 10 characters so the AI coach can evaluate your answer.",
    });
  }

  if (trimmedAnswer.length > MAX_MOCK_ANSWER_CHARS) {
    return res.status(400).json({
      message: `Answer must be ${MAX_MOCK_ANSWER_CHARS} characters or fewer.`,
    });
  }

  try {
    const report = await interviewReportModel
      .findOne({ _id: interviewId, user: req.user.id })
      .lean();

    if (!report) {
      return res.status(404).json({ message: "Interview report not found" });
    }

    const questions =
      questionType === "technical"
        ? report.technicalQuestions || []
        : report.behavioralQuestions || [];

    const targetQuestion = questions[questionIndex];
    if (!targetQuestion) {
      return res.status(400).json({ message: "Question not found at the specified index" });
    }

    const evaluation = await evaluateMockAnswer({
      position: report.position,
      experienceLevel: report.experienceLevel || "fresher",
      focusMode: report.focusMode || "full",
      questionType,
      question: targetQuestion.question,
      referenceAnswer: targetQuestion.answer,
      intention: targetQuestion.intention,
      userAnswer: trimmedAnswer,
    });

    const newAttempt = {
      questionType,
      questionIndex,
      question: targetQuestion.question,
      userAnswer: trimmedAnswer,
      overallScore: Math.round(evaluation.overallScore),
      scores: evaluation.scores,
      modelFeedback: evaluation.modelFeedback,
      strengths: evaluation.strengths,
      improvements: evaluation.improvements,
      followUpQuestions: evaluation.followUpQuestions,
      practicedAt: new Date(),
    };

    const existingAttempts = Array.isArray(report.practiceAttempts)
      ? report.practiceAttempts.filter(
          (item) => !(item.questionType === questionType && item.questionIndex === questionIndex)
        )
      : [];

    const nextAttempts = [...existingAttempts, newAttempt];

    const updated = await interviewReportModel
      .findOneAndUpdate(
        { _id: interviewId, user: req.user.id },
        { $set: { practiceAttempts: nextAttempts } },
        { returnDocument: "after" }
      )
      .select("practiceAttempts")
      .lean();

    return res.status(200).json({
      message: "Answer evaluated successfully",
      attempt: newAttempt,
      practiceAttempts: updated?.practiceAttempts || nextAttempts,
    });
  } catch (error) {
    console.error("Mock practice evaluation failed:", error.cause?.message || error.message);
    if (error.code === "GEMINI_OVERLOADED") {
      return res.status(503).json({
        message: "AI service is experiencing high demand right now. Please try again in a few seconds.",
      });
    }
    if (error.code === "GEMINI_REQUEST_FAILED") {
      return res.status(502).json({
        message: "AI evaluation is temporarily unavailable. Please try again shortly.",
      });
    }
    return res.status(503).json({
      message: "Unable to evaluate your practice answer right now.",
    });
  }
}

module.exports = {
  generateInterviewReportController,
  getReportJobStatusController,
  streamReportJobController,
  getInterviewReportByIdController,
  getAllInterviewReportsController,
  getInterviewAnalyticsController,
  deleteInterviewReportController,
  updateReportProgressController,
  practiceMockQuestionController,
  buildAnalyticsSummary,
};
