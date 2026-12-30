const { Router } = require("express");
const { authUser } = require("../middlewares/auth.middleware");
const { bugMediaUpload } = require("../middlewares/file.middleware");
const { createRateLimiter } = require("../middlewares/rateLimit.middleware");
const { validateRequest } = require("../middlewares/validate.middleware");
const {
  upsertReviewSchema,
  createBugReportSchema,
  bugReportIdParamsSchema,
} = require("../validators/requestSchemas");
const feedbackController = require("../controllers/feedback.controller");

const feedbackWriteLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  namespace: "feedback",
  keyGenerator: (req) => req.user?.id || req.ip,
  message: "Too many feedback submissions. Please wait a few minutes and try again.",
});

const feedbackRouter = Router();

feedbackRouter.get("/reviews", feedbackController.listPublicReviewsController);

feedbackRouter.get("/reviews/me", authUser, feedbackController.getMyReviewController);

feedbackRouter.post(
  "/reviews",
  authUser,
  feedbackWriteLimiter,
  validateRequest(upsertReviewSchema),
  feedbackController.upsertReviewController
);

feedbackRouter.delete("/reviews/me", authUser, feedbackController.deleteMyReviewController);

feedbackRouter.post(
  "/upload-signature",
  authUser,
  feedbackWriteLimiter,
  feedbackController.getUploadSignatureController
);

feedbackRouter.post(
  "/bugs",
  authUser,
  feedbackWriteLimiter,
  bugMediaUpload.array("files", 3),
  validateRequest(createBugReportSchema),
  feedbackController.createBugReportController
);

feedbackRouter.get("/bugs/me", authUser, feedbackController.getMyBugReportsController);

feedbackRouter.delete(
  "/bugs/:bugId",
  authUser,
  validateRequest(bugReportIdParamsSchema),
  feedbackController.deleteMyBugReportController
);

module.exports = feedbackRouter;
