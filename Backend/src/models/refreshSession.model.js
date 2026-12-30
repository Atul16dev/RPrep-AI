const mongoose = require("mongoose");

const refreshSessionSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "users",
      required: true,
      index: true,
    },
    familyId: {
      type: String,
      required: true,
      index: true,
    },
    tokenHash: {
      type: String,
      required: true,
      unique: true,
    },
    userAgent: {
      type: String,
      default: "",
      maxlength: 200,
    },
    lastUsedAt: {
      type: Date,
      default: Date.now,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

// MongoDB automatically cleans up expired refresh session documents.
refreshSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const refreshSessionModel = mongoose.model("refreshSessions", refreshSessionSchema);

module.exports = refreshSessionModel;
