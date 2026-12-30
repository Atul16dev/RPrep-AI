const jwt = require("jsonwebtoken");
const userModel = require("../models/user.model");
const { resolveEffectiveRole } = require("../utils/admin.util");
const {
  isTokenBlacklisted,
  isUserTokenVersionRevoked,
  isUserBlockedCached,
} = require("../services/tokenBlacklist.service");

async function authUser(req, res, next) {
  const token = req.cookies?.token;
  if (!token) {
    return res.status(401).json({
      message: "Token not provided",
    });
  }

  if (!process.env.JWT_SECRET) {
    console.error("JWT_SECRET is not configured");
    return res.status(500).json({
      message: "Authentication service is not configured",
    });
  }

  try {
    // The blacklist check allows logout to revoke JWTs before their expiration.
    const blacklisted = await isTokenBlacklisted(token);

    if (blacklisted) {
      return res.status(401).json({
        message: "token is invalid",
      });
    }
  } catch (err) {
    console.error("Blacklist lookup failed:", err.message);
    return res.status(503).json({
      message: "Authentication service is temporarily unavailable",
    });
  }

  try {
    // Validate the signature and expiry before exposing token claims to protected routes.
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    if (!decoded?.id) {
      return res.status(401).json({
        message: "Invalid token",
      });
    }

    const blockedInCache = await isUserBlockedCached(decoded.id);
    if (blockedInCache) {
      return res.status(403).json({
        message: "Your account has been suspended by an administrator.",
      });
    }

    if (typeof decoded.ver === "number") {
      const versionRevoked = await isUserTokenVersionRevoked(decoded.id, decoded.ver);
      if (versionRevoked) {
        return res.status(401).json({
          message: "Session expired. Please sign in again.",
        });
      }
    }

    req.user = decoded;
    return next();
  } catch {
    return res.status(401).json({
      message: "Invalid token",
    });
  }
}

async function requireAdmin(req, res, next) {
  if (!req.user?.id) {
    return res.status(401).json({ message: "Unauthorized" });
  }

  try {
    const user = await userModel
      .findById(req.user.id)
      .select("email role isBlocked blockedReason displayName username")
      .lean();

    if (!user) {
      return res.status(401).json({ message: "User account not found" });
    }

    if (user.isBlocked) {
      return res.status(403).json({
        message: "Your account has been suspended by an administrator.",
      });
    }

    if (resolveEffectiveRole(user) !== "admin") {
      return res.status(403).json({
        message: "Administrator access required",
      });
    }

    req.adminUser = user;
    return next();
  } catch (error) {
    console.error("Admin check failed:", error.message);
    return res.status(503).json({ message: "Unable to verify administrator privileges" });
  }
}

module.exports = { authUser, requireAdmin };
