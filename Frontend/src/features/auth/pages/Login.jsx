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

const Login = () => {
  const { isLight } = useTheme();
  const {
    initializing,
    actionLoading,
    handleLogin,
    handleGoogleLogin,
    handleForgotPassword,
    handleResetPassword,
  } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const [forgotMode, setForgotMode] = useState(false);
  const [resetMode, setResetMode] = useState(false);
  const [otp, setOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSuccessMessage("");

    if (resetMode) {
      if (newPassword !== confirmPassword) {
        setError("Passwords do not match.");
        return;
      }

      const result = await handleResetPassword({
        email,
        otp,
        newPassword,
        confirmPassword,
      });

      if (result.success) {
        setForgotMode(false);
        setResetMode(false);
        setPassword("");
        setOtp("");
        setNewPassword("");
        setConfirmPassword("");
        setSuccessMessage("Password reset successfully. Please log in with your new password.");
      } else {
        setError(result.message);
      }

      return;
    }

    if (forgotMode) {
      const result = await handleForgotPassword({ email });

      if (result.success) {
        setResetMode(true);
        setSuccessMessage("If an account exists for that email, an OTP has been sent.");
      } else {
        setError(result.message);
      }

      return;
    }

    const success = await handleLogin({ email, password });

    if (success) {
      navigate("/dashboard");
    } else {
      setError("Invalid email or password. Please try again.");
    }
  };

  if (initializing || actionLoading) {
    return (
      <LoadingScreen
        message={initializing ? "Checking your session" : "Signing you in"}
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
            {resetMode
              ? "Reset Password"
              : forgotMode
                ? "Forgot Password"
                : "Welcome Back"}
          </h1>

          <p>
            {resetMode
              ? "Enter the 6-digit OTP and create a new password"
              : forgotMode
                ? "Enter your account email to receive a reset OTP"
                : "Sign in to access your interview workspace"}
          </p>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="input-group">
            {!resetMode && (
              <>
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
              </>
            )}

            {resetMode ? (
              <>
                <label htmlFor="otp">OTP</label>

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

                <label htmlFor="newPassword">New Password</label>

                <div className="password-field">
                  <input
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    type={showNewPassword ? "text" : "password"}
                    autoComplete="new-password"
                    className="input"
                    id="newPassword"
                    name="newPassword"
                    placeholder="Enter new password"
                    required
                  />
                  <button
                    type="button"
                    className="password-toggle"
                    onClick={() => setShowNewPassword((prev) => !prev)}
                    aria-label={showNewPassword ? "Hide password" : "Show password"}
                  >
                    {showNewPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>

                {newPassword.length > 0 && (() => {
                  const rules = evaluatePasswordRules(newPassword);
                  return (
                    <ul className="password-rules" aria-live="polite">
                      <li className={rules.minLength ? "met" : ""}>8–128 characters</li>
                      <li className={rules.hasUppercase ? "met" : ""}>One uppercase letter</li>
                      <li className={rules.hasLowercase ? "met" : ""}>One lowercase letter</li>
                    </ul>
                  );
                })()}

                <label htmlFor="confirmPassword">Confirm Password</label>

                <input
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  type={showNewPassword ? "text" : "password"}
                  autoComplete="new-password"
                  className="input"
                  id="confirmPassword"
                  name="confirmPassword"
                  placeholder="Confirm new password"
                  required
                />
              </>
            ) : !forgotMode ? (
              <>
                <label htmlFor="password">Password</label>

                <div className="password-field">
                  <input
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    className="input"
                    id="password"
                    name="password"
                    placeholder="••••••••"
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
              </>
            ) : null}
          </div>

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

          <div className="login-actions">
            <button className="button primary-button" type="submit">
              {resetMode ? "Reset Password" : forgotMode ? "Send OTP" : "Sign In"}
            </button>
            {!forgotMode && !resetMode ? (
              <button
                type="button"
                className="forgot-password-button"
                onClick={() => {
                  setError("");
                  setSuccessMessage("");
                  setForgotMode(true);
                }}
              >
                Forgot Password?
              </button>
            ) : (
              <button
                type="button"
                className="forgot-password-button"
                onClick={() => {
                  setError("");
                  setSuccessMessage("");
                  setForgotMode(false);
                  setResetMode(false);
                  setOtp("");
                  setNewPassword("");
                  setConfirmPassword("");
                }}
              >
                Back to Login
              </button>
            )}
          </div>
        </form>

        {!forgotMode && !resetMode && hasGoogleAuth && (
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
                    setError("Google login failed. Please try again.");
                  }
                }}
                onError={() => {
                  setError("Google login failed. Please try again.");
                }}
              />
            </div>
          </div>
        )}

        <p className="navigate">
          Don't have an account? <Link to={"/register"}>Create Account</Link>
        </p>
      </div>
    </main>
  );
};

export default Login;
