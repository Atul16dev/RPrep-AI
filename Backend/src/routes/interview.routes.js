const express = require("express");
const { authUser } = require("../middlewares/auth.middleware");
const interviewController = require("../controllers/interview.controller");
const interviewRouter = express.Router();
const upload = require("../middlewares/file.middleware");
const { createRateLimiter } = require("../middlewares/rateLimit.middleware");
const { validateRequest } = require("../middlewares/validate.middleware");
const {
  interviewIdParamsSchema,
  jobIdParamsSchema,
  updateProgressSchema,
  practiceQuestionSchema,
} = require("../validators/requestSchemas");

const reportGenerationLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  namespace: "interview",
  keyGenerator: (req) => req.user?.id || req.ip,
  message:
    "Too many report generation requests. Please wait a few minutes before trying again.",
});

const practiceLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 40,
  namespace: "practice",
  keyGenerator: (req) => req.user?.id || req.ip,
  message: "Too many mock practice evaluations. Please pause a few minutes and try again.",
});

interviewRouter.post(
  "/",
  authUser,
  reportGenerationLimiter,
  upload.single("resume"),
  interviewController.generateInterviewReportController
);

interviewRouter.get(
  "/analytics",
  authUser,
  interviewController.getInterviewAnalyticsController
);

interviewRouter.get(
  "/jobs/:jobId/stream",
  authUser,
  validateRequest(jobIdParamsSchema),
  interviewController.streamReportJobController
);

interviewRouter.get(
  "/jobs/:jobId",
  authUser,
  validateRequest(jobIdParamsSchema),
  interviewController.getReportJobStatusController
);

interviewRouter.get(
  "/:interviewId",
  authUser,
  validateRequest(interviewIdParamsSchema),
  interviewController.getInterviewReportByIdController
);

interviewRouter.delete(
  "/:interviewId",
  authUser,
  validateRequest(interviewIdParamsSchema),
  interviewController.deleteInterviewReportController
);

interviewRouter.patch(
  "/:interviewId/progress",
  authUser,
  validateRequest(updateProgressSchema),
  interviewController.updateReportProgressController
);

interviewRouter.post(
  "/:interviewId/practice",
  authUser,
  practiceLimiter,
  validateRequest(practiceQuestionSchema),
  interviewController.practiceMockQuestionController
);

interviewRouter.get(
  "/",
  authUser,
  interviewController.getAllInterviewReportsController
);

module.exports = interviewRouter;
