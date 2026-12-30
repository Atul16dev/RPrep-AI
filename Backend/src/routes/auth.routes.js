const { Router } = require("express");

const authController = require("../controllers/auth.controller");
const authMiddleweare = require("../middlewares/auth.middleware");
const { profileImageUpload } = require("../middlewares/file.middleware");
const { createRateLimiter } = require("../middlewares/rateLimit.middleware");
const { validateRequest } = require("../middlewares/validate.middleware");
const {
  registerSchema,
  verifyOtpSchema,
  emailOnlySchema,
  loginSchema,
  resetPasswordSchema,
  googleLoginSchema,
  updateProfileSchema,
  deleteAccountSchema,
} = require("../validators/requestSchemas");

const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  namespace: "auth",
  message: "Too many authentication requests. Please try again later.",
});

const otpLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 15,
  namespace: "otp",
  message: "Too many OTP requests. Please wait a few minutes and try again.",
});

const authRouter = Router();

authRouter.post(
  "/register",
  otpLimiter,
  validateRequest(registerSchema),
  authController.registerUserController
);

authRouter.post(
  "/verify-registration-otp",
  authLimiter,
  validateRequest(verifyOtpSchema),
  authController.verifyRegistrationOtpController
);

authRouter.post(
  "/resend-registration-otp",
  otpLimiter,
  validateRequest(emailOnlySchema),
  authController.resendRegistrationOtpController
);

authRouter.post(
  "/login",
  authLimiter,
  validateRequest(loginSchema),
  authController.loginUserController
);

authRouter.post(
  "/refresh",
  authLimiter,
  authController.refreshSessionController
);

authRouter.post(
  "/forgot-password",
  otpLimiter,
  validateRequest(emailOnlySchema),
  authController.forgotPasswordController
);

authRouter.post(
  "/reset-password",
  authLimiter,
  validateRequest(resetPasswordSchema),
  authController.resetPasswordController
);

authRouter.get("/logout", authController.logoutUserController);

authRouter.post(
  "/logout-all",
  authMiddleweare.authUser,
  authController.logoutAllDevicesController
);

authRouter.get("/get-me", authMiddleweare.authUser, authController.getMeController);

authRouter.post(
  "/google",
  authLimiter,
  validateRequest(googleLoginSchema),
  authController.googleLoginController
);

authRouter.put(
  "/profile",
  authMiddleweare.authUser,
  profileImageUpload.single("profileImage"),
  validateRequest(updateProfileSchema),
  authController.updateProfileController
);

authRouter.delete(
  "/account",
  authMiddleweare.authUser,
  validateRequest(deleteAccountSchema),
  authController.deleteAccountController
);

module.exports = authRouter;
