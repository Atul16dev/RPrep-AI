const mongoose = require("mongoose");
const path = require("path");
const { pathToFileURL } = require("url");
const { generateInterviewReport } = require("../services/ai.service");
const interviewReportModel = require("../models/interviewReport.model");

const standardFontDataUrl = pathToFileURL(
  path.join(__dirname, "../../node_modules/pdfjs-dist/standard_fonts/")
).href;

const MAX_JOB_DESCRIPTION_CHARS = 20000;
const MAX_SELF_DESCRIPTION_CHARS = 10000;
const MAX_RESUME_TEXT_CHARS = 60000;

let cachedPdfParse = null;
function getPdfParse() {
  if (!cachedPdfParse) {
    cachedPdfParse = require("pdf-parse");
  }
  return cachedPdfParse;
}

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

async function generateInterviewReportController(req, res) {
  let pdfParser = null;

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

    // Lazily load pdf-parse so cold startup and unrelated routes remain fast.
    const pdfParse = getPdfParse();
    let resumeContent;
    try {
      pdfParser = new pdfParse.PDFParse({
        data: Uint8Array.from(req.file.buffer),
        standardFontDataUrl,
      });
      resumeContent = await pdfParser.getText();
    } catch (pdfError) {
      console.error("PDF parsing failed:", pdfError.message);
      return res.status(400).json({
        message:
          "Unable to read the uploaded PDF. Please upload a valid, unencrypted PDF file.",
      });
    } finally {
      if (pdfParser && typeof pdfParser.destroy === "function") {
        await pdfParser.destroy().catch(() => {});
      }
    }

    const extractedText = (resumeContent?.text?.trim() || "").slice(0, MAX_RESUME_TEXT_CHARS);
    if (!extractedText) {
      return res.status(400).json({
        message:
          "No readable text was found in your PDF resume. Please upload a text-based PDF rather than a scanned image.",
      });
    }

    const interviewReportByAi = await generateInterviewReport({
      resume: extractedText,
      selfDescription: selfDescription.trim(),
      jobDescription: jobDescription.trim(),
    });

    const interviewReport = await interviewReportModel.create({
      user: req.user.id,
      jobDescription: jobDescription.trim(),
      ...interviewReportByAi,
    });

    return res.status(201).json({
      message: "Interview report generated successfully",
      interviewReport,
    });
  } catch (error) {
    const cause = error.cause?.message || error.message;
    console.error("Interview report generation failed:", cause);
    return res.status(error.code === "GEMINI_REQUEST_FAILED" ? 502 : 503).json({
      message:
        error.code === "GEMINI_REQUEST_FAILED"
          ? "Gemini could not generate the report. Check your API key and network connection, then try again."
          : "Report generation is temporarily unavailable. Check the database and uploaded PDF, then try again.",
    });
  }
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
  const skip = (page - 1) * limit;
  const search = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 120) : "";

  try {
    const filter = { user: req.user.id };
    if (search) {
      const searchRegex = new RegExp(escapeRegex(search), "i");
      filter.$or = [{ position: searchRegex }, { jobDescription: searchRegex }];
    }

    const [interviewReports, total] = await Promise.all([
      interviewReportModel
        .find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .select("candidateName position matchScore jobDescription createdAt")
        .lean(),
      interviewReportModel.countDocuments(filter),
    ]);

    return res.status(200).json({
      message: "Interview reports fetched successfully",
      interviewReports,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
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
  getInterviewReportByIdController,
  getAllInterviewReportsController,
  deleteInterviewReportController,
  updateReportProgressController,
};
