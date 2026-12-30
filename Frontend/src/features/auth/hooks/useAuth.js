import { useContext } from "react";
import { AuthContext } from "../auth.context.definition";
import {
  login,
  googleLogin,
  register,
  verifyRegistrationOtp,
  resendRegistrationOtp,
  forgotPassword,
  resetPassword,
  logout,
  logoutAllDevices,
  deleteAccount,
  updateProfile,
  getMe,
} from "../services/auth.api";

export const useAuth = () => {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }

  const { user, setUser, initializing, actionLoading, setActionLoading } = context;

  const handleForgotPassword = async ({ email }) => {
    setActionLoading(true);
    try {
      const data = await forgotPassword({ email });
      return { success: true, data };
    } catch (error) {
      return {
        success: false,
        message: error.response?.data?.message || "Unable to send password reset OTP",
      };
    } finally {
      setActionLoading(false);
    }
  };

  const handleUpdateProfile = async ({
    displayName,
    profileImage,
    defaultSelfDescription,
    preferredExperienceLevel,
    clearSavedResume,
  }) => {
    try {
      const data = await updateProfile({
        displayName,
        profileImage,
        defaultSelfDescription,
        preferredExperienceLevel,
        clearSavedResume,
      });

      setUser((prev) => ({
        ...prev,
        ...data.user,
      }));

      return { success: true, data };
    } catch (error) {
      return {
        success: false,
        message: error.response?.data?.message || "Unable to update profile",
      };
    }
  };

  const refreshUser = async () => {
    try {
      const data = await getMe();
      if (data?.user) {
        setUser(data.user);
      }
      return data?.user || null;
    } catch {
      return null;
    }
  };

  const handleResetPassword = async ({ email, otp, newPassword, confirmPassword }) => {
    setActionLoading(true);
    try {
      const data = await resetPassword({ email, otp, newPassword, confirmPassword });
      return { success: true, data };
    } catch (error) {
      return {
        success: false,
        message: error.response?.data?.message || "Unable to reset password",
      };
    } finally {
      setActionLoading(false);
    }
  };

  const handleLogin = async ({ email, password }) => {
    setActionLoading(true);
    try {
      const data = await login({ email, password });
      setUser(data.user);
      return true;
    } catch {
      return false;
    } finally {
      setActionLoading(false);
    }
  };

  const handleRegister = async ({ username, email, password }) => {
    setActionLoading(true);

    try {
      const data = await register({ username, email, password });
      return {
        success: true,
        data,
      };
    } catch (error) {
      return {
        success: false,
        code: error.response?.data?.code,
        message: error.response?.data?.message || "Unable to start registration",
      };
    } finally {
      setActionLoading(false);
    }
  };

  const handleVerifyRegistrationOtp = async ({ email, otp }) => {
    setActionLoading(true);

    try {
      const data = await verifyRegistrationOtp({ email, otp });

      return {
        success: true,
        data,
      };
    } catch (error) {
      return {
        success: false,
        message: error.response?.data?.message || "Invalid OTP",
      };
    } finally {
      setActionLoading(false);
    }
  };

  const handleResendRegistrationOtp = async ({ email }) => {
    setActionLoading(true);

    try {
      const data = await resendRegistrationOtp({ email });

      return {
        success: true,
        data,
      };
    } catch (error) {
      return {
        success: false,
        message: error.response?.data?.message || "Unable to resend OTP",
      };
    } finally {
      setActionLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      await logout();
    } catch (error) {
      console.error("Unable to log out", error);
    } finally {
      setUser(null);
    }
  };

  const handleLogoutAll = async () => {
    setActionLoading(true);
    try {
      const data = await logoutAllDevices();
      setUser(null);
      return { success: true, data };
    } catch (error) {
      return {
        success: false,
        message: error.response?.data?.message || "Unable to sign out from all devices",
      };
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeleteAccount = async ({ confirmText, password }) => {
    setActionLoading(true);
    try {
      const data = await deleteAccount({ confirmText, password });
      setUser(null);
      return { success: true, data };
    } catch (error) {
      return {
        success: false,
        message: error.response?.data?.message || "Unable to delete account",
      };
    } finally {
      setActionLoading(false);
    }
  };

  const handleGoogleLogin = async (credential) => {
    setActionLoading(true);

    try {
      // The backend verifies the provider-issued credential against the configured OAuth client.
      const data = await googleLogin(credential);
      setUser(data.user);
      return true;
    } catch {
      return false;
    } finally {
      setActionLoading(false);
    }
  };

  return {
    user,
    initializing,
    loading: initializing,
    actionLoading,
    handleRegister,
    handleVerifyRegistrationOtp,
    handleResendRegistrationOtp,
    handleForgotPassword,
    handleResetPassword,
    handleLogin,
    handleLogout,
    handleLogoutAll,
    handleDeleteAccount,
    handleGoogleLogin,
    handleUpdateProfile,
    refreshUser,
  };
};
