const EventEmitter = require("events");
const path = require("path");
const { pathToFileURL } = require("url");
const reportJobModel = require("../models/reportJob.model");
const interviewReportModel = require("../models/interviewReport.model");
const { generateInterviewReport } = require("./ai.service");
const {
  hashReportInputs,
  getCachedReport,
  setCachedReport,
  consumeDailyAiQuota,
} = require("./aiCache.service");
const {
  getRedisClient,
  isRedisReady,
  createRedisSubscriber,
  releaseRedisSubscriber,
} = require("../config/redis");

const standardFontDataUrl = pathToFileURL(
  path.join(__dirname, "../../node_modules/pdfjs-dist/standard_fonts/")
).href;

const MAX_RESUME_TEXT_CHARS = 60000;
const MAX_CONCURRENT_JOBS = Number.parseInt(process.env.MAX_CONCURRENT_AI_JOBS || "3", 10) || 3;

const jobEvents = new EventEmitter();
jobEvents.setMaxListeners(100);

let cachedPdfParse = null;
function getPdfParse() {
  if (!cachedPdfParse) {
    cachedPdfParse = require("pdf-parse");
  }
  return cachedPdfParse;
}

function jobChannel(jobId) {
  return `rprep:job:${jobId}`;
}

async function publishJobUpdate(jobId, payload) {
  const serialized = {
    id: String(jobId),
    status: payload.status,
    progress: payload.progress,
    stageMessage: payload.stageMessage,
    reportId: payload.reportId ? String(payload.reportId) : null,
    cacheHit: Boolean(payload.cacheHit),
    errorMessage: payload.errorMessage || "",
  };

  jobEvents.emit(jobChannel(jobId), serialized);

  if (isRedisReady()) {
    try {
      const redis = getRedisClient();
      await redis.publish(jobChannel(jobId), JSON.stringify(serialized));
    } catch {
      // Local SSE subscribers still received the in-process event.
    }
  }

  return serialized;
}

async function updateJobStage(jobId, fields) {
  const updated = await reportJobModel
    .findByIdAndUpdate(jobId, { $set: fields }, { new: true })
    .lean()
    .catch(() => null);

  return publishJobUpdate(jobId, updated || fields);
}

class InProcessConcurrencyQueue {
  constructor(concurrency = 3) {
    this.concurrency = Math.max(1, concurrency);
    this.activeCount = 0;
    this.pending = [];
  }

  enqueue(task) {
    this.pending.push(task);
    this._drain();
  }

  _drain() {
    while (this.activeCount < this.concurrency && this.pending.length > 0) {
      const nextTask = this.pending.shift();
      this.activeCount += 1;
      Promise.resolve()
        .then(() => nextTask())
        .catch(() => {})
        .finally(() => {
          this.activeCount -= 1;
          this._drain();
        });
    }
  }
}

const workerQueue = new InProcessConcurrencyQueue(MAX_CONCURRENT_JOBS);

async function processReportJob({ jobId, userId, fileBuffer, selfDescription, jobDescription }) {
  let pdfParser = null;

  try {
    await updateJobStage(jobId, {
      status: "parsing_pdf",
      progress: 20,
      stageMessage: "Extracting text from your PDF resume...",
    });

    const pdfParse = getPdfParse();
    let resumeContent;
    try {
      pdfParser = new pdfParse.PDFParse({
        data: Uint8Array.from(fileBuffer),
        standardFontDataUrl,
      });
      resumeContent = await pdfParser.getText();
    } catch (pdfError) {
      console.error("Async job PDF parsing failed:", pdfError.message);
      const err = new Error(
        "Unable to read the uploaded PDF. Please upload a valid, unencrypted PDF file."
      );
      err.userFacing = true;
      throw err;
    } finally {
      if (pdfParser && typeof pdfParser.destroy === "function") {
        await pdfParser.destroy().catch(() => {});
      }
    }

    const extractedText = (resumeContent?.text?.trim() || "").slice(0, MAX_RESUME_TEXT_CHARS);
    if (!extractedText) {
      const err = new Error(
        "No readable text was found in your PDF resume. Please upload a text-based PDF rather than a scanned image."
      );
      err.userFacing = true;
      throw err;
    }

    await updateJobStage(jobId, {
      status: "checking_cache",
      progress: 40,
      stageMessage: "Checking cached analysis and daily quota...",
    });

    const inputHash = hashReportInputs({
      resume: extractedText,
      selfDescription,
      jobDescription,
    });

    let interviewReportByAi = await getCachedReport(inputHash);
    let cacheHit = Boolean(interviewReportByAi);

    if (!interviewReportByAi) {
      const quota = await consumeDailyAiQuota(userId);
      if (!quota.allowed) {
        const err = new Error(
          `Daily AI generation limit reached (${quota.limit} new reports/day). Please try again tomorrow.`
        );
        err.userFacing = true;
        err.code = "DAILY_QUOTA_EXCEEDED";
        throw err;
      }

      await updateJobStage(jobId, {
        status: "generating_ai",
        progress: 65,
        stageMessage: "Analyzing skills and generating tailored interview questions...",
      });

      interviewReportByAi = await generateInterviewReport({
        resume: extractedText,
        selfDescription,
        jobDescription,
      });

      await setCachedReport(inputHash, interviewReportByAi);
    }

    await updateJobStage(jobId, {
      status: "saving",
      progress: 88,
      cacheHit,
      stageMessage: cacheHit
        ? "Loaded matching cached analysis — saving report..."
        : "Saving your personalized interview report...",
    });

    const createdReport = await interviewReportModel.create({
      user: userId,
      jobDescription,
      ...interviewReportByAi,
    });

    await updateJobStage(jobId, {
      status: "completed",
      progress: 100,
      cacheHit,
      reportId: createdReport._id,
      stageMessage: "Interview report ready!",
    });
  } catch (error) {
    const cause = error.cause?.message || error.message;
    console.error("Async report job failed:", cause);

    const safeMessage = error.userFacing
      ? error.message
      : error.code === "GEMINI_REQUEST_FAILED"
        ? "Gemini could not generate the report. Check your API key and network connection, then try again."
        : "Report generation is temporarily unavailable. Check the database and uploaded PDF, then try again.";

    await updateJobStage(jobId, {
      status: "failed",
      progress: 100,
      errorCode: error.code || "JOB_FAILED",
      errorMessage: safeMessage,
      stageMessage: "Report generation failed",
    });
  }
}

async function enqueueReportJob({ userId, fileBuffer, selfDescription, jobDescription }) {
  const job = await reportJobModel.create({
    user: userId,
    status: "queued",
    progress: 5,
    stageMessage: "Queued for processing...",
  });

  const jobId = String(job._id);

  workerQueue.enqueue(() =>
    processReportJob({
      jobId,
      userId,
      fileBuffer,
      selfDescription,
      jobDescription,
    })
  );

  return job;
}

function subscribeToJobUpdates(jobId, onUpdate) {
  const channel = jobChannel(jobId);

  if (isRedisReady()) {
    const sub = createRedisSubscriber();
    if (sub) {
      sub.subscribe(channel).catch(() => {});
      sub.on("message", (msgChannel, raw) => {
        if (msgChannel === channel) {
          try {
            onUpdate(JSON.parse(raw));
          } catch {
            // Ignore malformed pubsub message.
          }
        }
      });

      return () => {
        sub.unsubscribe(channel).catch(() => {});
        releaseRedisSubscriber(sub).catch(() => {});
      };
    }
  }

  jobEvents.on(channel, onUpdate);
  return () => {
    jobEvents.off(channel, onUpdate);
  };
}

module.exports = {
  enqueueReportJob,
  subscribeToJobUpdates,
  processReportJob,
  MAX_RESUME_TEXT_CHARS,
};
