const mongoose = require("mongoose");

const reportJobSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "users",
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: [
        "queued",
        "parsing_pdf",
        "checking_cache",
        "generating_ai",
        "saving",
        "completed",
        "failed",
      ],
      default: "queued",
      required: true,
    },
    progress: {
      type: Number,
      min: 0,
      max: 100,
      default: 5,
    },
    stageMessage: {
      type: String,
      default: "Queued for processing...",
    },
    reportId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "InterviewReport",
      default: null,
    },
    cacheHit: {
      type: Boolean,
      default: false,
    },
    errorMessage: {
      type: String,
      default: "",
    },
    errorCode: {
      type: String,
      default: "",
    },
    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + 24 * 60 * 60 * 1000),
    },
  },
  {
    timestamps: true,
  }
);

reportJobSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
reportJobSchema.index({ user: 1, createdAt: -1 });

module.exports = mongoose.model("ReportJob", reportJobSchema);
