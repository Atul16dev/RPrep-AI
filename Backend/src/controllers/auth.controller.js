const userModel = require("../models/user.model");
const { OAuth2Client } = require("google-auth-library");
const cloudinary = require("../config/cloudinary");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const tokenBlacklistModel = require("../models/blacklist.model");
const crypto = require("crypto");
const pendingRegistrationModel = require("../models/pendingRegistration.model");
const passwordResetModel = require("../models/passwordReset.model");
const { sendRegistrationOtp, sendPasswordResetOtp } = require("../services/email.service");
const { hashOtp, verifyOtpHash, isValidImageSignature } = require("../utils/crypto.util");

const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

const isProduction = process.env.NODE_ENV === "production";
const authCookieOptions = {
  httpOnly: true,
  secure: isProduction,
  sameSite: isProduction ? "none" : "lax",
  path: "/",
};

const SESSION_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_RESEND_COOLDOWN_MS = 30 * 1000;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z]).{8,128}$/;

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
    },
    process.env.JWT_SECRET,
    { expiresIn: "1d" }
  );
}

function formatUserResponse(user) {
  return {
    id: user._id,
    username: user.username,
    email: user.email,
    displayName: user.displayName || user.username,
    photoURL: user.photoURL || "",
  };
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

async function updateProfileController(req, res) {
  try {
    const { displayName } = req.body || {};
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

    const token = signAuthToken(user);

    res.cookie("token", token, {
      ...authCookieOptions,
      maxAge: SESSION_MAX_AGE_MS,
    });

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
        new: true,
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
    await user.save();

    await passwordResetModel.deleteOne({ _id: resetRequest._id });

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

    const token = signAuthToken(user);

    res.cookie("token", token, {
      ...authCookieOptions,
      maxAge: SESSION_MAX_AGE_MS,
    });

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

async function logoutUserController(req, res) {
  const token = req.cookies?.token;

  if (token) {
    try {
      const decoded = jwt.decode(token);
      const expiresAt = decoded?.exp
        ? new Date(decoded.exp * 1000)
        : new Date(Date.now() + SESSION_MAX_AGE_MS);

      await tokenBlacklistModel.updateOne(
        { token },
        { $setOnInsert: { token, expiresAt } },
        { upsert: true }
      );
    } catch (error) {
      console.error("Token blacklist write failed:", error.message);
    }
  }

  res.clearCookie("token", authCookieOptions);

  return res.status(200).json({
    message: "User logged out successfully",
  });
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
  logoutUserController,
  getMeController,
  googleLoginController,
  updateProfileController,
};
