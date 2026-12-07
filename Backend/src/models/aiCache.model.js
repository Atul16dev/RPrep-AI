const mongoose = require("mongoose");

const configuredCacheDays = Number.parseInt(process.env.AI_CACHE_DAYS || "7", 10);
const cacheDays =
  Number.isFinite(configuredCacheDays) && configuredCacheDays > 0
    ? configuredCacheDays
    : 7;

const aiCacheSchema = new mongoose.Schema(
  {
    inputHash: {
      type: String,
      required: true,
      unique: true,
    },
    reportPayload: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
    },
    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + cacheDays * 24 * 60 * 60 * 1000),
    },
  },
  {
    timestamps: true,
  }
);

aiCacheSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model("AiReportCache", aiCacheSchema);
