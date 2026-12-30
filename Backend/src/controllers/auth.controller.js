const userModel = require("../models/user.model");
const refreshSessionModel = require("../models/refreshSession.model");
const interviewReportModel = require("../models/interviewReport.model");
const reportJobModel = require("../models/reportJob.model");
const reviewModel = require("../models/review.model");
const bugReportModel = require("../models/bugReport.model");
const { destroyCloudinaryAttachments } = require("./feedback.controller");
const { OAuth2Client } = require("google-auth-library");
const cloudinary = require("../config/cloudinary");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const {
  blacklistToken,
  revokeAllUserSessions,
} = require("../services/tokenBlacklist.service");
const crypto = require("crypto");
const pendingRegistrationModel = require("../models/pendingRegistration.model");
const passwordResetModel = require("../models/passwordReset.model");
const { sendRegistrationOtp, sendPasswordResetOtp } = require("../services/email.service");
const { hashOtp, verifyOtpHash, isValidImageSignature } = require("../utils/crypto.util");
const { resolveEffectiveRole, isConfiguredAdminEmail } = require("../utils/admin.util");
const { scheduleAutoThresholdCheck } = require("../services/systemUsage.service");

const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

const isProduction = process.env.NODE_ENV === "production";
const authCookieOptions = {
  httpOnly: true,
  secure: isProduction,
  sameSite: isProduction ? "none" : "lax",
  path: "/",
};
const refreshCookieOptions = {
  ...authCookieOptions,
  path: "/api/auth",
};

const ACCESS_TOKEN_EXPIRES_IN = "15m";
const ACCESS_MAX_AGE_MS = 15 * 60 * 1000;
const REFRESH_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_RESEND_COOLDOWN_MS = 30 * 1000;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z]).{8,128}$/;

function hashRefreshToken(rawToken) {
  return crypto.createHash("sha256").update(String(rawToken)).digest("hex");
}

function signAuthToken(user) {
  if (!process.env.JWT_SECRET) {
    const err = new Error("Authentication service is not configured");
    err.statusCode = 500;
    throw err;
  }

  return jwt.sign(
    {
      id: user._id,
      username: user.username,
      ver: user.tokenVersion ?? 0,
    },
    process.env.JWT_SECRET,
    { expiresIn: ACCESS_TOKEN_EXPIRES_IN }
  );
}

async function issueSessionCookies(req, res, user, existingFamilyId = null) {
  const accessToken = signAuthToken(user);
  const rawRefreshToken = crypto.randomBytes(48).toString("base64url");
  const familyId = existingFamilyId || crypto.randomUUID();
  const refreshExpiresAt = new Date(Date.now() + REFRESH_MAX_AGE_MS);

  await refreshSessionModel.create({
    user: user._id,
    familyId,
    tokenHash: hashRefreshToken(rawRefreshToken),
    userAgent: String(req.headers?.["user-agent"] || "").slice(0, 200),
    lastUsedAt: new Date(),
    expiresAt: refreshExpiresAt,
  });

  res.cookie("token", accessToken, {
    ...authCookieOptions,
    maxAge: ACCESS_MAX_AGE_MS,
  });

  res.cookie("refreshToken", rawRefreshToken, {
    ...refreshCookieOptions,
    maxAge: REFRESH_MAX_AGE_MS,
  });
}

function clearSessionCookies(res) {
  res.clearCookie("token", authCookieOptions);
  res.clearCookie("refreshToken", refreshCookieOptions);
}

function formatUserResponse(user) {
  return {
    id: user._id,
    username: user.username,
    email: user.email,
    displayName: user.displayName || user.username,
    photoURL: user.photoURL || "",
    authProvider: user.authProvider || "local",
    defaultSelfDescription: user.defaultSelfDescription || "",
    hasSavedResume: Boolean(user.savedResumeText && user.savedResumeText.trim()),
    savedResumeName: user.savedResumeName || "",
    savedResumeUpdatedAt: user.savedResumeUpdatedAt || null,
    preferredExperienceLevel: user.preferredExperienceLevel || "fresher",
    role: resolveEffectiveRole(user),
    isBlocked: Boolean(user.isBlocked),
  };
}

function getBlockedUserMessage(user) {
  return user?.blockedReason
    ? `Account suspended: ${user.blockedReason}`
    : "Your account has been suspended by an administrator.";
}

// Stream the in-memory image buffer to Cloudinary without creating a local temporary file.
async function uploadToCloudinary(buffer, userId) {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: "rprep-ai/profiles",
        public_id: `profile_${userId}`,
        resource_type: "image",
        overwrite: true,
      },
      (error, result) => {
        if (error) {
          reject(error);
        } else {
          resolve(result);
        }
      }
    );

    stream.end(buffer);
  });
}

const ALLOWED_EXPERIENCE_LEVELS = new Set(["fresher", "mid", "senior"]);

async function updateProfileController(req, res) {
  try {
    const {
      displayName,
      defaultSelfDescription,
      preferredExperienceLevel,
      clearSavedResume,
    } = req.body || {};
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({
        message: "Unauthorized",
      });
    }

    if (displayName !== undefined) {
      if (typeof displayName !== "string") {
        return res.status(400).json({
          message: "Display name must be a string",
        });
      }

      const trimmedName = displayName.trim();

      if (!trimmedName) {
        return res.status(400).json({
          message: "Display name cannot be empty",
        });
      }

      if (trimmedName.length > 80) {
        return res.status(400).json({
          message: "Display name must be 80 characters or fewer",
        });
      }
    }

    if (defaultSelfDescription !== undefined) {
      if (typeof defaultSelfDescription !== "string") {
        return res.status(400).json({
          message: "Default self-description must be text",
        });
      }
      if (defaultSelfDescription.trim().length > 10000) {
        return res.status(400).json({
          message: "Default self-description must be 10000 characters or fewer",
        });
      }
    }

    if (
      preferredExperienceLevel !== undefined &&
      !ALLOWED_EXPERIENCE_LEVELS.has(preferredExperienceLevel)
    ) {
      return res.status(400).json({
        message: "Invalid experience level selection",
      });
    }

    const user = await userModel.findById(userId);

    if (!user) {
      return res.status(404).json({
        message: "User not found",
      });
    }

    let newPhotoURL = user.photoURL;

    if (req.file) {
      if (!isValidImageSignature(req.file.buffer)) {
        return res.status(400).json({
          message: "Invalid image file. Only JPEG, PNG, and WebP images are allowed",
        });
      }

      try {
        if (
          !process.env.CLOUDINARY_CLOUD_NAME ||
          !process.env.CLOUDINARY_API_KEY ||
          !process.env.CLOUDINARY_API_SECRET
        ) {
          return res.status(503).json({
            message: "Image upload service is not configured",
          });
        }

        const uploadResult = await uploadToCloudinary(req.file.buffer, userId);
        newPhotoURL = uploadResult.secure_url;
        scheduleAutoThresholdCheck();
      } catch (uploadError) {
        console.error("Cloudinary upload error:", uploadError.message);
        return res.status(502).json({
          message: "Failed to upload image to cloud storage",
        });
      }
    }

    if (displayName !== undefined) {
      user.displayName = displayName.trim();
    }

    if (defaultSelfDescription !== undefined) {
      user.defaultSelfDescription = defaultSelfDescription.trim();
    }

    if (preferredExperienceLevel !== undefined) {
      user.preferredExperienceLevel = preferredExperienceLevel;
    }

    if (clearSavedResume === true || clearSavedResume === "true") {
      user.savedResumeText = "";
      user.savedResumeName = "";
      user.savedResumeUpdatedAt = null;
    }

    user.photoURL = newPhotoURL;
    user.profileUpdatedAt = new Date();

    await user.save();

    return res.status(200).json({
      message: "Profile updated successfully",
      user: formatUserResponse(user),
    });
  } catch (error) {
    console.error("Profile update error:", error.message);
    return res.status(500).json({
      message: "Unable to update profile",
    });
  }
}

async function googleLoginController(req, res) {
  try {
    const { credential } = req.body || {};

    if (!credential || typeof credential !== "string") {
      return res.status(400).json({
        message: "Google credential is required",
      });
    }

    if (!process.env.GOOGLE_CLIENT_ID) {
      return res.status(503).json({
        message: "Google sign-in is not configured",
      });
    }

    let ticket;
    try {
      // Verify the token for this application's OAuth client before trusting its identity claims.
      ticket = await googleClient.verifyIdToken({
        idToken: credential,
        audience: process.env.GOOGLE_CLIENT_ID,
      });
    } catch (verifyError) {
      console.error("Google token verification failed:", verifyError.message);
      return res.status(401).json({
        message: "Invalid or expired Google credential",
      });
    }

    const payload = ticket.getPayload();
    const email = payload?.email?.toLowerCase();

    if (!email || !payload?.email_verified) {
      return res.status(400).json({
        message: "Google email is not verified",
      });
    }

    let user = await userModel.findOne({ email });

    if (!user) {
      const baseName = (payload.name || email.split("@")[0])
        .replace(/[^a-zA-Z0-9_-]/g, "")
        .slice(0, 32) || "user";
      const randomPassword = await bcrypt.hash(
        crypto.randomBytes(32).toString("hex"),
        10
      );

      for (let attempt = 0; attempt < 3; attempt++) {
        const suffix = crypto.randomBytes(3).toString("hex");
        try {
          user = await userModel.create({
            username: `${baseName}-${suffix}`,
            email,
            password: randomPassword,
            displayName: payload.name || baseName,
            photoURL: payload.picture || "",
            authProvider: "google",
            role: isConfiguredAdminEmail(email) ? "admin" : "user",
          });
          break;
        } catch (createError) {
          if (createError?.code !== 11000 || attempt === 2) {
            throw createError;
          }
          const existingByEmail = await userModel.findOne({ email });
          if (existingByEmail) {
            user = existingByEmail;
            break;
          }
        }
      }
    }

    if (user.isBlocked) {
      clearSessionCookies(res);
      return res.status(403).json({
        message: getBlockedUserMessage(user),
      });
    }

    await issueSessionCookies(req, res, user);

    return res.status(200).json({
      message: "Google login successful",
      user: formatUserResponse(user),
    });
  } catch (error) {
    console.error("Google login error:", error.message);
    return res.status(error.statusCode || 500).json({
      message: "Unable to complete Google sign-in",
    });
  }
}

async function forgotPasswordController(req, res) {
  try {
    const email = req.body?.email;
    const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";

    if (!normalizedEmail || !EMAIL_REGEX.test(normalizedEmail)) {
      return res.status(400).json({
        message: "Please provide a valid email address",
      });
    }

    const user = await userModel.findOne({ email: normalizedEmail }).lean();

    // Use the same response for unknown addresses to prevent account enumeration.
    if (!user) {
      return res.status(200).json({
        message: "If this email exists, a password reset OTP has been sent",
      });
    }

    const existingReset = await passwordResetModel.findOne({
      email: normalizedEmail,
    });

    if (
      existingReset?.updatedAt &&
      Date.now() - new Date(existingReset.updatedAt).getTime() < OTP_RESEND_COOLDOWN_MS
    ) {
      return res.status(429).json({
        message: "Please wait before requesting another password reset OTP",
      });
    }

    const otp = crypto.randomInt(100000, 1000000).toString();
    const otpHash = hashOtp(otp);
    const otpExpiresAt = new Date(Date.now() + OTP_TTL_MS);

    await sendPasswordResetOtp(normalizedEmail, otp);

    await passwordResetModel.findOneAndUpdate(
      { email: normalizedEmail },
      {
        email: normalizedEmail,
        otpHash,
        otpExpiresAt,
        attempts: 0,
      },
      {
        upsert: true,
        returnDocument: "after",
      }
    );

    return res.status(200).json({
      message: "Password reset OTP sent successfully",
    });
  } catch (error) {
    console.error("Forgot password error:", error.message);
    return res.status(error.statusCode || 503).json({
      message: error.statusCode === 503
        ? error.message
        : "Unable to send password reset OTP right now",
    });
  }
}

async function resetPasswordController(req, res) {
  try {
    const { email, otp, newPassword, confirmPassword } = req.body || {};
    const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";

    if (!normalizedEmail || !otp || !newPassword || !confirmPassword) {
      return res.status(400).json({
        message: "Email, OTP and both passwords are required",
      });
    }

    if (typeof newPassword !== "string" || typeof confirmPassword !== "string") {
      return res.status(400).json({
        message: "Invalid password format",
      });
    }

    if (newPassword !== confirmPassword) {
      return res.status(400).json({
        message: "Passwords do not match",
      });
    }

    if (!PASSWORD_REGEX.test(newPassword)) {
      return res.status(400).json({
        message:
          "Password must be 8-128 characters and contain one uppercase and one lowercase letter",
      });
    }

    const resetRequest = await passwordResetModel.findOne({
      email: normalizedEmail,
    });

    if (!resetRequest) {
      return res.status(400).json({
        message: "OTP expired or reset request not found",
      });
    }

    if (resetRequest.otpExpiresAt < new Date()) {
      await passwordResetModel.deleteOne({ _id: resetRequest._id });

      return res.status(400).json({
        message: "OTP expired. Please request a new OTP",
      });
    }

    if (resetRequest.attempts >= 5) {
      // Remove the challenge after five recorded failures to prevent further guesses.
      await passwordResetModel.deleteOne({ _id: resetRequest._id });

      return res.status(429).json({
        message: "Too many incorrect attempts. Please request a new OTP",
      });
    }

    if (!verifyOtpHash(otp, resetRequest.otpHash)) {
      resetRequest.attempts += 1;
      await resetRequest.save();

      return res.status(400).json({
        message: "Invalid OTP",
      });
    }

    const user = await userModel.findOne({ email: normalizedEmail });

    if (!user) {
      return res.status(400).json({
        message: "Unable to reset password",
      });
    }

    user.password = await bcrypt.hash(newPassword, 10);
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();

    await refreshSessionModel.deleteMany({ user: user._id }).catch(() => {});
    await revokeAllUserSessions(user._id, user.tokenVersion);
    await passwordResetModel.deleteOne({ _id: resetRequest._id });
    clearSessionCookies(res);

    return res.status(200).json({
      message: "Password reset successfully",
    });
  } catch (error) {
    console.error("Reset password error:", error.message);
    return res.status(500).json({
      message: "Unable to reset password right now",
    });
  }
}

async function registerUserController(req, res) {
  let createdPendingId = null;

  try {
    const { username, email, password } = req.body || {};
    const trimmedUsername = typeof username === "string" ? username.trim() : "";
    const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";

    if (!trimmedUsername || !normalizedEmail || typeof password !== "string" || !password) {
      return res.status(400).json({
        message: "Please provide username, email and password",
      });
    }

    if (trimmedUsername.length < 2 || trimmedUsername.length > 50) {
      return res.status(400).json({
        message: "Name must be between 2 and 50 characters",
      });
    }

    if (normalizedEmail.length > 254 || !EMAIL_REGEX.test(normalizedEmail)) {
      return res.status(400).json({
        message: "Please provide a valid email address",
      });
    }

    if (!PASSWORD_REGEX.test(password)) {
      return res.status(400).json({
        message:
          "Password must be 8-128 characters and contain one uppercase and one lowercase letter.",
      });
    }

    const existingUser = await userModel
      .findOne({
        $or: [{ username: trimmedUsername }, { email: normalizedEmail }],
      })
      .lean();

    if (existingUser) {
      return res.status(400).json({
        message: "Account already exists with this username or email",
      });
    }

    const existingPendingRegistration = await pendingRegistrationModel.findOne({
      email: normalizedEmail,
    });

    if (existingPendingRegistration) {
      if (existingPendingRegistration.otpExpiresAt < new Date()) {
        await pendingRegistrationModel.deleteOne({
          _id: existingPendingRegistration._id,
        });
      } else {
        return res.status(409).json({
          code: "OTP_ALREADY_SENT",
          message: "OTP already sent. Please verify your email",
        });
      }
    }

    const hash = await bcrypt.hash(password, 10);
    const otp = crypto.randomInt(100000, 1000000).toString();
    const otpHash = hashOtp(otp);
    const otpExpiresAt = new Date(Date.now() + OTP_TTL_MS);

    const pending = await pendingRegistrationModel.create({
      username: trimmedUsername,
      email: normalizedEmail,
      password: hash,
      otpHash,
      otpExpiresAt,
    });
    createdPendingId = pending._id;

    await sendRegistrationOtp(normalizedEmail, otp);

    return res.status(200).json({
      message: "OTP sent successfully",
      email: normalizedEmail,
    });
  } catch (error) {
    if (createdPendingId) {
      await pendingRegistrationModel.deleteOne({ _id: createdPendingId }).catch(() => {});
    }

    if (error?.code === 11000) {
      return res.status(409).json({
        code: "OTP_ALREADY_SENT",
        message: "OTP already sent. Please verify your email",
      });
    }

    console.error("Registration error:", error.message);
    return res.status(error.statusCode || 503).json({
      message: error.statusCode === 503
        ? error.message
        : "Unable to send verification OTP. Please try again.",
    });
  }
}

async function resendRegistrationOtpController(req, res) {
  try {
    const email = req.body?.email;
    const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";

    if (!normalizedEmail || !EMAIL_REGEX.test(normalizedEmail)) {
      return res.status(400).json({
        message: "Valid email is required",
      });
    }

    const pendingRegistration = await pendingRegistrationModel.findOne({
      email: normalizedEmail,
    });

    if (!pendingRegistration) {
      return res.status(400).json({
        message: "Registration not found. Please register again",
      });
    }

    if (
      pendingRegistration.updatedAt &&
      Date.now() - new Date(pendingRegistration.updatedAt).getTime() < OTP_RESEND_COOLDOWN_MS
    ) {
      return res.status(429).json({
        message: "Please wait 30 seconds before requesting another OTP",
      });
    }

    const otp = crypto.randomInt(100000, 1000000).toString();
    const otpHash = hashOtp(otp);

    await sendRegistrationOtp(normalizedEmail, otp);

    pendingRegistration.otpHash = otpHash;
    pendingRegistration.otpExpiresAt = new Date(Date.now() + OTP_TTL_MS);
    pendingRegistration.attempts = 0;
    await pendingRegistration.save();

    return res.status(200).json({
      message: "A new OTP has been sent successfully",
    });
  } catch (error) {
    console.error("Resend OTP error:", error.message);
    return res.status(error.statusCode || 503).json({
      message: error.statusCode === 503
        ? error.message
        : "Unable to resend verification OTP right now",
    });
  }
}

async function verifyRegistrationOtpController(req, res) {
  try {
    const { email, otp } = req.body || {};
    const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";

    if (!normalizedEmail || !otp) {
      return res.status(400).json({
        message: "Email and OTP are required",
      });
    }

    const pendingRegistration = await pendingRegistrationModel.findOne({
      email: normalizedEmail,
    });

    if (!pendingRegistration) {
      return res.status(400).json({
        message: "OTP expired or registration not found",
      });
    }

    if (pendingRegistration.otpExpiresAt < new Date()) {
      await pendingRegistrationModel.deleteOne({
        _id: pendingRegistration._id,
      });

      return res.status(400).json({
        message: "OTP expired. Please register again",
      });
    }

    if (pendingRegistration.attempts >= 5) {
      // Remove the challenge after five recorded failures to prevent further guesses.
      await pendingRegistrationModel.deleteOne({
        _id: pendingRegistration._id,
      });

      return res.status(429).json({
        message: "Too many incorrect attempts. Please register again",
      });
    }

    if (!verifyOtpHash(otp, pendingRegistration.otpHash)) {
      pendingRegistration.attempts += 1;
      await pendingRegistration.save();

      return res.status(400).json({
        message: "Invalid OTP",
      });
    }

    let user;
    try {
      user = await userModel.create({
        username: pendingRegistration.username,
        email: pendingRegistration.email,
        password: pendingRegistration.password,
        role: isConfiguredAdminEmail(pendingRegistration.email) ? "admin" : "user",
      });
    } catch (createError) {
      if (createError?.code === 11000) {
        await pendingRegistrationModel.deleteOne({ _id: pendingRegistration._id });
        return res.status(409).json({
          message: "Account already exists with this username or email",
        });
      }
      throw createError;
    }

    await pendingRegistrationModel.deleteOne({
      _id: pendingRegistration._id,
    });

    return res.status(201).json({
      message: "Email verified and account created successfully",
      user: {
        id: user._id,
        username: user.username,
        email: user.email,
      },
    });
  } catch (error) {
    console.error("Verify registration OTP error:", error.message);
    return res.status(500).json({
      message: "Unable to verify registration OTP right now",
    });
  }
}

async function loginUserController(req, res) {
  try {
    const { email, password } = req.body || {};
    const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";

    if (!normalizedEmail || typeof password !== "string" || !password) {
      return res.status(400).json({
        message: "Email and password are required",
      });
    }

    const user = await userModel.findOne({ email: normalizedEmail });

    if (!user) {
      return res.status(400).json({
        message: "Invalid email or password",
      });
    }

    const isPasswordValid = await bcrypt.compare(password, user.password);

    if (!isPasswordValid) {
      return res.status(400).json({
        message: "Invalid email or password",
      });
    }

    if (user.isBlocked) {
      clearSessionCookies(res);
      return res.status(403).json({
        message: getBlockedUserMessage(user),
      });
    }

    await issueSessionCookies(req, res, user);

    return res.status(201).json({
      message: "User Loggedin successfully",
      user: formatUserResponse(user),
    });
  } catch (error) {
    console.error("Login error:", error.message);
    return res.status(error.statusCode || 500).json({
      message: "Unable to sign in right now",
    });
  }
}

async function refreshSessionController(req, res) {
  const rawRefresh = req.cookies?.refreshToken;

  if (!rawRefresh) {
    return res.status(401).json({ message: "Refresh session missing" });
  }

  try {
    const tokenHash = hashRefreshToken(rawRefresh);
    const existingSession = await refreshSessionModel.findOne({ tokenHash }).lean();

    if (!existingSession) {
      clearSessionCookies(res);
      return res.status(401).json({ message: "Invalid or expired refresh session" });
    }

    if (new Date(existingSession.expiresAt) < new Date()) {
      await refreshSessionModel.deleteOne({ _id: existingSession._id }).catch(() => {});
      clearSessionCookies(res);
      return res.status(401).json({ message: "Refresh session expired" });
    }

    // Consume the refresh token once to detect concurrent replay or token theft.
    const consumed = await refreshSessionModel.deleteOne({ _id: existingSession._id });
    if (!consumed || consumed.deletedCount === 0) {
      await refreshSessionModel.deleteMany({ familyId: existingSession.familyId }).catch(() => {});
      clearSessionCookies(res);
      return res.status(401).json({ message: "Session invalidated due to token reuse" });
    }

    const user = await userModel.findById(existingSession.user).select("-password").lean();
    if (!user) {
      await refreshSessionModel.deleteMany({ user: existingSession.user }).catch(() => {});
      clearSessionCookies(res);
      return res.status(401).json({ message: "User account not found" });
    }

    if (user.isBlocked) {
      await refreshSessionModel.deleteMany({ user: existingSession.user }).catch(() => {});
      clearSessionCookies(res);
      return res.status(403).json({ message: getBlockedUserMessage(user) });
    }

    await issueSessionCookies(req, res, user, existingSession.familyId);

    return res.status(200).json({
      message: "Session refreshed",
      user: formatUserResponse(user),
    });
  } catch (error) {
    console.error("Session refresh error:", error.message);
    return res.status(503).json({
      message: "Unable to refresh session right now",
    });
  }
}

async function logoutUserController(req, res) {
  const token = req.cookies?.token;
  const rawRefresh = req.cookies?.refreshToken;

  if (token) {
    try {
      const decoded = jwt.decode(token);
      const expiresAt = decoded?.exp
        ? new Date(decoded.exp * 1000)
        : new Date(Date.now() + ACCESS_MAX_AGE_MS);

      await blacklistToken(token, expiresAt);
    } catch (error) {
      console.error("Token blacklist write failed:", error.message);
    }
  }

  if (rawRefresh) {
    await refreshSessionModel
      .deleteOne({ tokenHash: hashRefreshToken(rawRefresh) })
      .catch((error) => {
        console.error("Refresh session delete failed:", error.message);
      });
  }

  clearSessionCookies(res);

  return res.status(200).json({
    message: "User logged out successfully",
  });
}

async function logoutAllDevicesController(req, res) {
  const userId = req.user?.id;
  const token = req.cookies?.token;

  if (!userId) {
    return res.status(401).json({ message: "Unauthorized" });
  }

  try {
    const updatedUser = await userModel
      .findByIdAndUpdate(
        userId,
        { $inc: { tokenVersion: 1 } },
        { returnDocument: "after" }
      )
      .select("tokenVersion")
      .lean();

    const nextVersion = updatedUser?.tokenVersion || 1;
    await Promise.all([
      refreshSessionModel.deleteMany({ user: userId }),
      revokeAllUserSessions(userId, nextVersion),
    ]);

    if (token) {
      const decoded = jwt.decode(token);
      const expiresAt = decoded?.exp
        ? new Date(decoded.exp * 1000)
        : new Date(Date.now() + ACCESS_MAX_AGE_MS);
      await blacklistToken(token, expiresAt).catch(() => {});
    }

    clearSessionCookies(res);

    return res.status(200).json({
      message: "Signed out from all devices successfully",
    });
  } catch (error) {
    console.error("Sign out all devices error:", error.message);
    return res.status(503).json({
      message: "Unable to sign out from all devices right now",
    });
  }
}

async function deleteAccountController(req, res) {
  const userId = req.user?.id;
  const accessToken = req.cookies?.token;
  const { password } = req.body || {};

  if (!userId) {
    return res.status(401).json({ message: "Unauthorized" });
  }

  try {
    const user = await userModel.findById(userId);
    if (!user) {
      clearSessionCookies(res);
      return res.status(404).json({ message: "User account not found" });
    }

    if ((user.authProvider || "local") !== "google") {
      if (typeof password !== "string" || !password) {
        return res.status(400).json({
          message: "Please enter your current password to delete your account",
        });
      }
      const isMatch = await bcrypt.compare(password, user.password);
      if (!isMatch) {
        return res.status(401).json({
          message: "Current password is incorrect",
        });
      }
    }

    const nextVersion = (user.tokenVersion || 0) + 1;

    const userBugReports = await bugReportModel
      .find({ user: userId })
      .select("attachments")
      .lean();
    const allBugAttachments = userBugReports.flatMap((rep) =>
      Array.isArray(rep.attachments) ? rep.attachments : []
    );

    await Promise.all([
      interviewReportModel.deleteMany({ user: userId }),
      reportJobModel.deleteMany({ user: userId }),
      refreshSessionModel.deleteMany({ user: userId }),
      reviewModel.deleteMany({ user: userId }),
      bugReportModel.deleteMany({ user: userId }),
    ]);

    if (allBugAttachments.length > 0) {
      await destroyCloudinaryAttachments(allBugAttachments);
    }

    if (
      user.photoURL &&
      user.photoURL.includes("res.cloudinary.com") &&
      process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET
    ) {
      await cloudinary.uploader
        .destroy(`rprep-ai/profiles/profile_${userId}`, { resource_type: "image" })
        .catch(() => {});
    }

    await userModel.deleteOne({ _id: userId });

    await revokeAllUserSessions(userId, nextVersion);
    if (accessToken) {
      const decoded = jwt.decode(accessToken);
      const expiresAt = decoded?.exp
        ? new Date(decoded.exp * 1000)
        : new Date(Date.now() + ACCESS_MAX_AGE_MS);
      await blacklistToken(accessToken, expiresAt).catch(() => {});
    }

    clearSessionCookies(res);

    return res.status(200).json({
      message: "Account and all associated data deleted permanently",
    });
  } catch (error) {
    console.error("Account deletion error:", error.message);
    return res.status(503).json({
      message: "Unable to delete account right now",
    });
  }
}

async function getMeController(req, res) {
  try {
    const user = await userModel
      .findById(req.user.id)
      .select("-password")
      .lean();

    if (!user) {
      return res.status(401).json({
        message: "User account not found",
      });
    }

    if (user.isBlocked) {
      clearSessionCookies(res);
      return res.status(403).json({
        message: getBlockedUserMessage(user),
      });
    }

    return res.status(200).json({
      message: "user details fetched successfully",
      user: formatUserResponse(user),
    });
  } catch (error) {
    console.error("Get current user failed:", error.message);
    return res.status(500).json({
      message: "Unable to fetch user details",
    });
  }
}

module.exports = {
  registerUserController,
  verifyRegistrationOtpController,
  resendRegistrationOtpController,
  forgotPasswordController,
  resetPasswordController,
  loginUserController,
  refreshSessionController,
  logoutUserController,
  logoutAllDevicesController,
  deleteAccountController,
  getMeController,
  googleLoginController,
  updateProfileController,
};
