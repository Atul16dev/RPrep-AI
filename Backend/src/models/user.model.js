const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    username: {
      type: String,
      unique: [true, "username already taken"],
      required: true,
    },

    email: {
      type: String,
      unique: [true, "Account already exist with this email address"],
      required: true,
    },

    password: {
      type: String,
      required: true,
    },

    displayName: {
      type: String,
      default: "",
    },

    photoURL: {
      type: String,
      default: "",
    },

    profileUpdatedAt: {
      type: Date,
      default: null,
    },

    defaultSelfDescription: {
      type: String,
      default: "",
      maxlength: 10000,
    },

    savedResumeText: {
      type: String,
      default: "",
      maxlength: 60000,
    },

    savedResumeName: {
      type: String,
      default: "",
      maxlength: 200,
    },

    savedResumeUpdatedAt: {
      type: Date,
      default: null,
    },

    preferredExperienceLevel: {
      type: String,
      enum: ["fresher", "mid", "senior"],
      default: "fresher",
    },

    authProvider: {
      type: String,
      enum: ["local", "google"],
      default: "local",
    },

    role: {
      type: String,
      enum: ["user", "admin"],
      default: "user",
    },

    isBlocked: {
      type: Boolean,
      default: false,
      index: true,
    },

    blockedReason: {
      type: String,
      default: "",
      maxlength: 300,
    },

    blockedAt: {
      type: Date,
      default: null,
    },

    tokenVersion: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
  }
);

const userModel = mongoose.model("users", userSchema);

module.exports = userModel;
