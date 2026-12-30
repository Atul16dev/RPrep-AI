const mongoose = require("mongoose");
const z = require("zod");

const PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z]).{8,128}$/;

const objectIdString = (label) =>
  z
    .string({ error: `Invalid ${label}` })
    .refine((val) => mongoose.Types.ObjectId.isValid(val), {
      message: `Invalid ${label}`,
    });

const emailField = z
  .string({ error: "Please provide a valid email address" })
  .trim()
  .toLowerCase()
  .min(1, "Please provide a valid email address")
  .max(254, "Please provide a valid email address")
  .email("Please provide a valid email address");

const otpField = z
  .string({ error: "Email and OTP are required" })
  .trim()
  .min(1, "Email and OTP are required");

const registerSchema = {
  body: z.object({
    username: z
      .string({ error: "Please provide username, email and password" })
      .trim()
      .min(2, "Name must be between 2 and 50 characters")
      .max(50, "Name must be between 2 and 50 characters"),
    email: emailField,
    password: z
      .string({ error: "Please provide username, email and password" })
      .min(1, "Please provide username, email and password")
      .regex(
        PASSWORD_REGEX,
        "Password must be 8-128 characters and contain one uppercase and one lowercase letter."
      ),
  }),
};

const verifyOtpSchema = {
  body: z.object({
    email: emailField,
    otp: otpField,
  }),
};

const emailOnlySchema = {
  body: z.object({
    email: emailField,
  }),
};

const loginSchema = {
  body: z.object({
    email: emailField,
    password: z
      .string({ error: "Email and password are required" })
      .min(1, "Email and password are required"),
  }),
};

const resetPasswordSchema = {
  body: z
    .object({
      email: emailField,
      otp: otpField,
      newPassword: z
        .string({ error: "New password is required" })
        .regex(
          PASSWORD_REGEX,
          "Password must be 8-128 characters and contain one uppercase and one lowercase letter."
        ),
      confirmPassword: z.string({ error: "Confirm password is required" }),
    })
    .refine((data) => data.newPassword === data.confirmPassword, {
      message: "Passwords do not match",
      path: ["confirmPassword"],
    }),
};

const googleLoginSchema = {
  body: z.object({
    credential: z
      .string({ error: "Google credential is required" })
      .min(1, "Google credential is required"),
  }),
};

const updateProfileSchema = {
  body: z.object({
    displayName: z
      .string({ error: "Display name must be a string" })
      .trim()
      .min(1, "Display name cannot be empty")
      .max(80, "Display name must be 80 characters or fewer")
      .optional(),
    defaultSelfDescription: z
      .string({ error: "Default self-description must be text" })
      .trim()
      .max(10000, "Default self-description must be 10000 characters or fewer")
      .optional(),
    preferredExperienceLevel: z
      .enum(["fresher", "mid", "senior"], {
        error: "Invalid experience level selection",
      })
      .optional(),
    clearSavedResume: z.union([z.boolean(), z.enum(["true", "false"])]).optional(),
  }),
};

const deleteAccountSchema = {
  body: z.object({
    confirmText: z
      .string({ error: 'Please type "DELETE" to confirm account deletion' })
      .trim()
      .refine((val) => val.toUpperCase() === "DELETE", {
        message: 'Please type "DELETE" to confirm account deletion',
      }),
    password: z.string().optional(),
  }),
};

const interviewIdParamsSchema = {
  params: z.object({
    interviewId: objectIdString("interview report ID"),
  }),
};

const jobIdParamsSchema = {
  params: z.object({
    jobId: objectIdString("job ID"),
  }),
};

const updateProgressSchema = {
  ...interviewIdParamsSchema,
  body: z.object({
    completedTasks: z
      .array(
        z
          .string({ error: "completedTasks must be an array of task identifiers" })
          .max(64, "completedTasks must be an array of task identifiers"),
        { error: "completedTasks must be an array of task identifiers" }
      )
      .max(200, "completedTasks must be an array of task identifiers"),
  }),
};

const practiceQuestionSchema = {
  ...interviewIdParamsSchema,
  body: z.object({
    questionType: z.enum(["technical", "behavioral"], {
      error: "questionType must be technical or behavioral",
    }),
    questionIndex: z
      .number({ error: "questionIndex must be a non-negative integer" })
      .int("questionIndex must be a non-negative integer")
      .min(0, "questionIndex must be a non-negative integer"),
    userAnswer: z
      .string({
        error: "Please write or speak at least 10 characters so the AI coach can evaluate your answer.",
      })
      .trim()
      .min(
        10,
        "Please write or speak at least 10 characters so the AI coach can evaluate your answer."
      )
      .max(5000, "Answer must be 5000 characters or fewer."),
  }),
};

const upsertReviewSchema = {
  body: z.object({
    rating: z
      .number({ error: "Rating must be a number between 1 and 5" })
      .int("Rating must be a whole star between 1 and 5")
      .min(1, "Please select a rating from 1 to 5 stars")
      .max(5, "Please select a rating from 1 to 5 stars"),
    category: z
      .enum(["overall", "ai_reports", "ats_check", "mock_practice", "ui_ux"], {
        error: "Invalid review category",
      })
      .optional(),
    authorRole: z
      .string({ error: "Role must be text" })
      .trim()
      .max(80, "Role must be 80 characters or fewer")
      .optional(),
    headline: z
      .string({ error: "Headline must be text" })
      .trim()
      .max(100, "Headline must be 100 characters or fewer")
      .optional(),
    comment: z
      .string({ error: "Please write at least 8 characters for your review" })
      .trim()
      .min(8, "Please write at least 8 characters for your review")
      .max(1000, "Review comment must be 1000 characters or fewer"),
    isPublic: z.boolean().optional(),
  }),
};

const bugAttachmentInputSchema = z.object({
  url: z.string().url("Invalid attachment URL").max(600),
  publicId: z.string().max(260).optional(),
  resourceType: z.enum(["image", "video"]).optional(),
  originalName: z.string().max(180).optional(),
  mimeType: z.string().max(100).optional(),
  bytes: z.number().nonnegative().optional(),
});

const createBugReportSchema = {
  body: z.object({
    title: z
      .string({ error: "Please add a short title (at least 4 characters)" })
      .trim()
      .min(4, "Bug title must be at least 4 characters")
      .max(120, "Bug title must be 120 characters or fewer"),
    category: z
      .enum(
        [
          "ui_layout",
          "ai_generation",
          "mock_practice",
          "auth_session",
          "pdf_export",
          "performance",
          "other",
        ],
        { error: "Invalid bug category" }
      )
      .optional(),
    severity: z
      .enum(["low", "medium", "high", "critical"], {
        error: "Invalid severity level",
      })
      .optional(),
    description: z
      .string({ error: "Please describe the bug (at least 10 characters)" })
      .trim()
      .min(10, "Bug description must be at least 10 characters")
      .max(3000, "Bug description must be 3000 characters or fewer"),
    expectedBehavior: z
      .string()
      .trim()
      .max(1000, "Expected behavior must be 1000 characters or fewer")
      .optional(),
    attachments: z.union([z.array(bugAttachmentInputSchema).max(3), z.string()]).optional(),
    environment: z
      .union([
        z.object({
          pageUrl: z.string().max(500).optional(),
          routePath: z.string().max(200).optional(),
          viewport: z.string().max(80).optional(),
          userAgent: z.string().max(350).optional(),
          lastError: z.string().max(400).optional(),
        }),
        z.string(),
      ])
      .optional(),
  }),
};

const bugReportIdParamsSchema = {
  params: z.object({
    bugId: objectIdString("bug report ID"),
  }),
};

const adminUserIdParamsSchema = {
  params: z.object({
    userId: objectIdString("user ID"),
  }),
};

const adminToggleBlockSchema = {
  ...adminUserIdParamsSchema,
  body: z.object({
    isBlocked: z.boolean({ error: "isBlocked must be a boolean" }),
    reason: z
      .string({ error: "Reason must be text" })
      .trim()
      .max(300, "Reason must be 300 characters or fewer")
      .optional(),
  }),
};

const adminUpdateBugStatusSchema = {
  ...bugReportIdParamsSchema,
  body: z.object({
    status: z.enum(["open", "in_review", "resolved"], {
      error: "Status must be open, in_review, or resolved",
    }),
  }),
};

const adminReviewIdParamsSchema = {
  params: z.object({
    reviewId: objectIdString("review ID"),
  }),
};

const adminToggleReviewVisibilitySchema = {
  ...adminReviewIdParamsSchema,
  body: z.object({
    isPublic: z.boolean({ error: "isPublic must be a boolean" }),
  }),
};

module.exports = {
  registerSchema,
  verifyOtpSchema,
  emailOnlySchema,
  loginSchema,
  resetPasswordSchema,
  googleLoginSchema,
  updateProfileSchema,
  deleteAccountSchema,
  interviewIdParamsSchema,
  jobIdParamsSchema,
  updateProgressSchema,
  practiceQuestionSchema,
  upsertReviewSchema,
  createBugReportSchema,
  bugReportIdParamsSchema,
  adminUserIdParamsSchema,
  adminToggleBlockSchema,
  adminUpdateBugStatusSchema,
  adminReviewIdParamsSchema,
  adminToggleReviewVisibilitySchema,
};
