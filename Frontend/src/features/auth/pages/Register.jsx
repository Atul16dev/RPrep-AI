import React, { useState } from "react";
import "../auth.form.scss";
import { useNavigate, Link } from "react-router";
import { Eye, EyeOff } from "lucide-react";
import { useAuth } from "../hooks/useAuth";
import LoadingScreen from "../../../components/LoadingScreen";
import ThemeToggle from "../../../components/ThemeToggle";
import { useTheme } from "../../../context/theme.context.js";
import { GoogleLogin } from "@react-oauth/google";
import { evaluatePasswordRules } from "../../interview/utils/reportUtils";

const hasGoogleAuth = Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID);

const Register = () => {
  const navigate = useNavigate();
  const { isLight } = useTheme();

  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const {
    initializing,
    actionLoading,
    handleRegister,
    handleVerifyRegistrationOtp,
    handleResendRegistrationOtp,
    handleGoogleLogin,
  } = useAuth();

  const [otpMode, setOtpMode] = useState(false);
  const [otp, setOtp] = useState("");

  const handleResendOtp = async () => {
    setError("");
    setSuccessMessage("");

    const result = await handleResendRegistrationOtp({ email });

    if (result.success) {
      setSuccessMessage("A new OTP has been sent to your email.");
    } else {
      setError(result.message);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSuccessMessage("");

    if (otpMode) {
      const result = await handleVerifyRegistrationOtp({
        email,
        otp,
      });

      if (result.success) {
        navigate("/login");
      } else {
        setError(result.message);
      }

      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z]).{8,128}$/;

    if (username.trim().length < 2 || username.trim().length > 50) {
      setError("Name must be between 2 and 50 characters.");
      return;
    }

    if (!emailRegex.test(email.trim())) {
      setError("Please enter a valid email address.");
      return;
    }

    if (!passwordRegex.test(password)) {
      setError(
        "Password must be 8-128 characters and contain one uppercase and one lowercase letter."
      );
      return;
    }

    const result = await handleRegister({
      username: username.trim(),
      email: email.trim(),
      password,
    });

    if (result.success) {
      setOtpMode(true);
      setSuccessMessage("Verification OTP sent to your email.");
    } else if (result.code === "OTP_ALREADY_SENT") {
      setOtpMode(true);
      setError("OTP was already sent. Enter it below or resend a new OTP.");
    } else {
      setError(result.message);
    }
  };

  if (initializing || actionLoading) {
    return (
      <LoadingScreen
        message={initializing ? "Checking your session" : "Creating your account"}
      />
    );
  }

  return (
    <main className="auth-page">
      <div className="auth-theme-corner">
        <ThemeToggle />
      </div>
      <div
        className="auth-brand"
        onClick={() => navigate("/")}
        role="button"
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            navigate("/");
          }
        }}
      >
        <img className="brand-logo-image" src="/logo.png" alt="RPrep AI logo" />
        <span className="logo-text">RPrep AI</span>
      </div>

      <div className="form-container">
        <div className="top">
          <h1 className="login">
            {otpMode ? "Verify Your Email" : "Create Account"}
          </h1>

          <p>
            {otpMode
              ? "Enter the 6-digit OTP sent to your email"
              : "Start preparing smarter with tailored AI reports"}
          </p>
        </div>

        <form onSubmit={handleSubmit}>
          {!otpMode ? (
            <div className="input-group">
              <label htmlFor="username">Full Name</label>
              <input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                type="text"
                autoComplete="name"
                className="input"
                id="username"
                name="username"
                placeholder="Enter your name"
                required
              />

              <label htmlFor="email">Email</label>
              <input
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                type="email"
                autoComplete="email"
                className="input"
                id="email"
                name="email"
                placeholder="name@example.com"
                required
              />

              <label htmlFor="password">Password</label>
              <div className="password-field">
                <input
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  className="input"
                  id="password"
                  name="password"
                  placeholder="Create a strong password"
                  required
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              {password.length > 0 && (() => {
                const rules = evaluatePasswordRules(password);
                return (
                  <ul className="password-rules" aria-live="polite">
                    <li className={rules.minLength ? "met" : ""}>8–128 characters</li>
                    <li className={rules.hasUppercase ? "met" : ""}>One uppercase letter</li>
                    <li className={rules.hasLowercase ? "met" : ""}>One lowercase letter</li>
                  </ul>
                );
              })()}
            </div>
          ) : (
            <div className="input-group">
              <p>
                OTP has been sent to <strong>{email}</strong>
              </p>

              <label htmlFor="otp">Enter OTP</label>
              <input
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                type="text"
                inputMode="numeric"
                maxLength="6"
                className="input"
                id="otp"
                name="otp"
                placeholder="Enter 6-digit OTP"
                required
              />

              <div className="otp-actions-row">
                <button
                  type="button"
                  className="resend-otp-button"
                  onClick={() => {
                    setOtpMode(false);
                    setOtp("");
                    setError("");
                    setSuccessMessage("");
                  }}
                >
                  Change Email
                </button>
                <button
                  type="button"
                  className="resend-otp-button"
                  onClick={handleResendOtp}
                >
                  Resend OTP
                </button>
              </div>
            </div>
          )}

          {successMessage && (
            <p className="form-success" role="status">
              {successMessage}
            </p>
          )}

          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}

          <button className="button primary-button" type="submit">
            {otpMode ? "Verify OTP" : "Create Account"}
          </button>
        </form>

        {!otpMode && hasGoogleAuth && (
          <div className="google-auth-section">
            <div className="auth-divider" aria-hidden="true">
              <span>or</span>
            </div>

            <div className="google-login">
              <GoogleLogin
                text="continue_with"
                theme={isLight ? "outline" : "filled_black"}
                shape="rectangular"
                size="large"
                width="100%"
                onSuccess={async (response) => {
                  setError("");
                  setSuccessMessage("");

                  const success = await handleGoogleLogin(response.credential);

                  if (success) {
                    navigate("/dashboard");
                  } else {
                    setError("Google registration failed. Please try again.");
                  }
                }}
                onError={() => {
                  setError("Google registration failed. Please try again.");
                }}
              />
            </div>
          </div>
        )}

        <p className="navigate">
          Already have an account? <Link to={"/login"}>Sign In</Link>
        </p>
      </div>
    </main>
  );
};

export default Register;
