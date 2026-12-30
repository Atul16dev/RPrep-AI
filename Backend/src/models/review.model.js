const mongoose = require("mongoose");

const reviewSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "users",
      required: true,
      unique: true,
    },
    authorName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    authorAvatar: {
      type: String,
      default: "",
    },
    authorRole: {
      type: String,
      trim: true,
      maxlength: 80,
      default: "",
    },
    rating: {
      type: Number,
      required: true,
      min: 1,
      max: 5,
    },
    category: {
      type: String,
      enum: ["overall", "ai_reports", "ats_check", "mock_practice", "ui_ux"],
      default: "overall",
    },
    headline: {
      type: String,
      trim: true,
      maxlength: 100,
      default: "",
    },
    comment: {
      type: String,
      required: true,
      trim: true,
      minlength: 8,
      maxlength: 1000,
    },
    isPublic: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

reviewSchema.index({ isPublic: 1, createdAt: -1 });

const reviewModel = mongoose.model("reviews", reviewSchema);

module.exports = reviewModel;
