const {Router} = require('express')

const authController = require("../controllers/auth.controller")
const authMiddleweare = require("../middlewares/auth.middleware")
const { profileImageUpload } = require("../middlewares/file.middleware")
const { createRateLimiter } = require("../middlewares/rateLimit.middleware")

const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  namespace: "auth",
  message: "Too many authentication requests. Please try again later.",
})

const otpLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 15,
  namespace: "otp",
  message: "Too many OTP requests. Please wait a few minutes and try again.",
})

const authRouter = Router();

authRouter.post("/register", otpLimiter, authController.registerUserController)

authRouter.post(
  "/verify-registration-otp",
  authLimiter,
  authController.verifyRegistrationOtpController
);

authRouter.post(
  "/resend-registration-otp",
  otpLimiter,
  authController.resendRegistrationOtpController
);

authRouter.post("/login", authLimiter, authController.loginUserController)


authRouter.post(
  "/forgot-password",
  otpLimiter,
  authController.forgotPasswordController
);

authRouter.post(
  "/reset-password",
  authLimiter,
  authController.resetPasswordController
);

authRouter.get("/logout", authController.logoutUserController)

authRouter.get("/get-me", authMiddleweare.authUser,authController.getMeController)

authRouter.post(
  "/google",
  authLimiter,
  authController.googleLoginController
);

authRouter.put(
  "/profile",
  authMiddleweare.authUser,
  profileImageUpload.single("profileImage"),
  authController.updateProfileController
);

module.exports = authRouter;
