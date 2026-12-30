const mongoose = require("mongoose");

const bugAttachmentSchema = new mongoose.Schema(
  {
    url: { type: String, required: true },
    publicId: { type: String, default: "" },
    resourceType: {
      type: String,
      enum: ["image", "video"],
      default: "image",
    },
    originalName: { type: String, default: "", maxlength: 180 },
    mimeType: { type: String, default: "", maxlength: 100 },
    bytes: { type: Number, default: 0 },
  },
  { _id: false }
);

const bugReportSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "users",
      required: true,
      index: true,
    },
    reporterName: {
      type: String,
      trim: true,
      maxlength: 80,
      default: "",
    },
    reporterEmail: {
      type: String,
      trim: true,
      maxlength: 254,
      default: "",
    },
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 4,
      maxlength: 120,
    },
    category: {
      type: String,
      enum: [
        "ui_layout",
        "ai_generation",
        "mock_practice",
        "auth_session",
        "pdf_export",
        "performance",
        "other",
      ],
      default: "ui_layout",
    },
    severity: {
      type: String,
      enum: ["low", "medium", "high", "critical"],
      default: "medium",
    },
    description: {
      type: String,
      required: true,
      trim: true,
      minlength: 10,
      maxlength: 3000,
    },
    expectedBehavior: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: "",
    },
    status: {
      type: String,
      enum: ["open", "in_review", "resolved"],
      default: "open",
    },
    attachments: {
      type: [bugAttachmentSchema],
      default: [],
    },
    environment: {
      pageUrl: { type: String, maxlength: 500, default: "" },
      routePath: { type: String, maxlength: 200, default: "" },
      viewport: { type: String, maxlength: 80, default: "" },
      userAgent: { type: String, maxlength: 350, default: "" },
      lastError: { type: String, maxlength: 400, default: "" },
    },
  },
  {
    timestamps: true,
  }
);

bugReportSchema.index({ user: 1, createdAt: -1 });

const bugReportModel = mongoose.model("bugreports", bugReportSchema);

module.exports = bugReportModel;
