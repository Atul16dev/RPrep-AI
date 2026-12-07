const express = require("express");
const { authUser } = require("../middlewares/auth.middleware");
const interviewController = require("../controllers/interview.controller");
const interviewRouter = express.Router();
const upload = require("../middlewares/file.middleware");
const { createRateLimiter } = require("../middlewares/rateLimit.middleware");

const reportGenerationLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  namespace: "interview",
  keyGenerator: (req) => req.user?.id || req.ip,
  message:
    "Too many report generation requests. Please wait a few minutes before trying again.",
});

interviewRouter.post(
  "/",
  authUser,
  reportGenerationLimiter,
  upload.single("resume"),
  interviewController.generateInterviewReportController
);

interviewRouter.get(
  "/jobs/:jobId/stream",
  authUser,
  interviewController.streamReportJobController
);

interviewRouter.get(
  "/jobs/:jobId",
  authUser,
  interviewController.getReportJobStatusController
);

interviewRouter.get(
  "/:interviewId",
  authUser,
  interviewController.getInterviewReportByIdController
);

interviewRouter.delete(
  "/:interviewId",
  authUser,
  interviewController.deleteInterviewReportController
);

interviewRouter.patch(
  "/:interviewId/progress",
  authUser,
  interviewController.updateReportProgressController
);

interviewRouter.get(
  "/",
  authUser,
  interviewController.getAllInterviewReportsController
);

module.exports = interviewRouter;
