const express = require("express");
const { authUser } = require("../middlewares/auth.middleware");
const interviewController = require("../controllers/interview.controller")
const interviewRouter = express.Router()
const upload = require("../middlewares/file.middleware")
const { createRateLimiter } = require("../middlewares/rateLimit.middleware")

const reportGenerationLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 20,
    keyGenerator: (req) => req.user?.id || req.ip,
    message: "Too many report generation requests. Please wait a few minutes before trying again."
})

interviewRouter.post("/", authUser, reportGenerationLimiter, upload.single("resume"), interviewController.generateInterviewReportController)


interviewRouter.get("/:interviewId", authUser, interviewController.getInterviewReportByIdController)

interviewRouter.delete("/:interviewId", authUser, interviewController.deleteInterviewReportController)

interviewRouter.patch("/:interviewId/progress", authUser, interviewController.updateReportProgressController)

interviewRouter.get("/", authUser, interviewController.getAllInterviewReportsController)


module.exports = interviewRouter