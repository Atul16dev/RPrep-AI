import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router";
import { useAuth } from "../hooks/useAuth";
import LoadingScreen from "../../../components/LoadingScreen";
import AppHeader from "../../../components/AppHeader";
import ThemeToggle from "../../../components/ThemeToggle";
import { ShieldCheck, Trash2, LogOut, Palette } from "lucide-react";
import { EXPERIENCE_LEVEL_OPTIONS } from "../../interview/utils/reportUtils";
import { useToast } from "../../../components/toast.context.js";
import { useTheme } from "../../../context/theme.context.js";
import "../profile.scss";

const ProfilePage = () => {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { theme } = useTheme();
  const {
    user,
    initializing,
    actionLoading,
    handleUpdateProfile,
    handleLogoutAll,
    handleDeleteAccount,
  } = useAuth();
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [photoURL, setPhotoURL] = useState("");
  const [defaultSelfDescription, setDefaultSelfDescription] = useState("");
  const [preferredExperienceLevel, setPreferredExperienceLevel] = useState("fresher");
  const [clearSavedResume, setClearSavedResume] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewURL, setPreviewURL] = useState("");
  const [saving, setSaving] = useState(false);
  const [profileMessage, setProfileMessage] = useState("");
  const [deletePanelOpen, setDeletePanelOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const fileInputRef = React.useRef(null);
  const readerRef = React.useRef(null);

  useEffect(() => {
    return () => {
      if (readerRef.current && readerRef.current.readyState === FileReader.LOADING) {
        readerRef.current.abort();
      }
    };
  }, []);

  useEffect(() => {
    if (!initializing && !user) {
      navigate("/login", { replace: true });
      return;
    }

    if (user) {
      setDisplayName(user.displayName || user.username || "");
      setEmail(user.email || "");
      setPhotoURL(user.photoURL || "");
      setPreviewURL(user.photoURL || "");
      setDefaultSelfDescription(user.defaultSelfDescription || "");
      setPreferredExperienceLevel(user.preferredExperienceLevel || "fresher");
      setClearSavedResume(false);
    }
  }, [user, initializing, navigate]);

  const handleFileSelect = (e) => {
    const file = e.target.files[0];
    if (file) {
      const allowedTypes = ["image/jpeg", "image/png", "image/webp", "image/jpg"];
      if (!allowedTypes.includes(file.type)) {
        setProfileMessage("Please select a JPEG, PNG, or WebP image file.");
        e.target.value = "";
        return;
      }

      if (file.size > 5 * 1024 * 1024) {
        setProfileMessage("This image is too large. Please choose an image under 5 MB.");
        e.target.value = "";
        return;
      }

      setProfileMessage("");
      setSelectedFile(file);

      if (readerRef.current && readerRef.current.readyState === FileReader.LOADING) {
        readerRef.current.abort();
      }

      const reader = new FileReader();
      readerRef.current = reader;
      reader.onload = (event) => {
        setPreviewURL(event.target.result);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleRemovePhoto = () => {
    setSelectedFile(null);
    setPreviewURL(photoURL);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleSave = async () => {
    if (!user) return;

    const trimmedName = displayName.trim();
    if (!trimmedName) {
      setProfileMessage("Display name cannot be empty.");
      return;
    }

    if (trimmedName.length > 80) {
      setProfileMessage("Display name must be 80 characters or fewer.");
      return;
    }

    setProfileMessage("");
    setSaving(true);
    const result = await handleUpdateProfile({
      displayName: trimmedName,
      profileImage: selectedFile,
      defaultSelfDescription,
      preferredExperienceLevel,
      clearSavedResume,
    });
    setSaving(false);

    if (result.success) {
      const updatedUser = result.data.user;
      setPhotoURL(updatedUser.photoURL || "");
      setPreviewURL(updatedUser.photoURL || "");
      setSelectedFile(null);
      showToast("Profile settings updated", { type: "success" });
      navigate("/dashboard");
      return;
    }

    setProfileMessage(result.message || "Unable to update profile.");
  };

  const handleCancel = () => {
    setDisplayName(user?.displayName || user?.username || "");
    setDefaultSelfDescription(user?.defaultSelfDescription || "");
    setPreferredExperienceLevel(user?.preferredExperienceLevel || "fresher");
    setClearSavedResume(false);
    setPreviewURL(user?.photoURL || "");
    setSelectedFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
    navigate("/dashboard");
  };

  const handleSignOutAll = async () => {
    setProfileMessage("");
    const result = await handleLogoutAll();
    if (result.success) {
      showToast("Signed out from all devices", { type: "info" });
      navigate("/login", { replace: true });
      return;
    }
    setProfileMessage(result.message || "Unable to sign out from all devices.");
  };

  const handleConfirmDeleteAccount = async () => {
    setProfileMessage("");
    if (deleteConfirmText.trim().toUpperCase() !== "DELETE") {
      setProfileMessage('Please type "DELETE" to confirm account deletion.');
      return;
    }

    if ((user?.authProvider || "local") !== "google" && !deletePassword) {
      setProfileMessage("Please enter your current password to delete your account.");
      return;
    }

    const result = await handleDeleteAccount({
      confirmText: deleteConfirmText.trim(),
      password: deletePassword,
    });

    if (result.success) {
      navigate("/", { replace: true });
      return;
    }

    setProfileMessage(result.message || "Unable to delete account.");
  };

  if (initializing || !user) return <LoadingScreen message="Loading your profile" />;

  const avatarLetter = displayName?.charAt(0)?.toUpperCase() || "U";

  return (
    <div className="profile-shell">
      <AppHeader />

      <main className="profile-page">
        <div className="profile-card">
          <div className="profile-heading">
            <div>
              <span className="profile-eyebrow">ACCOUNT SETTINGS</span>
              <h1>Profile Settings</h1>
              <p>Manage your identity, workspace defaults, and session security.</p>
            </div>
          </div>

          {profileMessage && (
            <div className="profile-message" role="alert">
              {profileMessage}
            </div>
          )}

          <div className="profile-layout-grid">
            <div className="profile-col-left">
              <div className="profile-avatar-section">
                <button
                  type="button"
                  className="profile-avatar"
                  aria-label="Change profile photo"
                  onClick={() => fileInputRef.current?.click()}
                >
                  {previewURL ? (
                    <img src={previewURL} alt="Profile Preview" className="profile-avatar-image" />
                  ) : (
                    avatarLetter
                  )}
                </button>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFileSelect}
                  style={{ display: "none" }}
                />

                <div className="profile-avatar-meta">
                  <span className="profile-avatar-hint">JPEG, PNG, or WebP · Max 5 MB</span>
                  <div className="profile-avatar-buttons">
                    <button
                      type="button"
                      className="profile-secondary-button"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      Change Photo
                    </button>

                    {selectedFile && (
                      <button
                        type="button"
                        className="profile-remove-button"
                        onClick={handleRemovePhoto}
                      >
                        Remove Selected
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="profile-field-pair">
                <div className="profile-field">
                  <label htmlFor="display-name">Display Name</label>
                  <input
                    className="profile-input"
                    id="display-name"
                    type="text"
                    maxLength={80}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                  />
                </div>

                <div className="profile-field">
                  <label htmlFor="profile-email">Email</label>
                  <input
                    className="profile-input"
                    id="profile-email"
                    type="email"
                    value={email}
                    readOnly
                    disabled
                  />
                </div>
              </div>

              <section className="profile-security-box" aria-label="Appearance preference">
                <div className="profile-security-copy">
                  <span className="profile-section-title">
                    <Palette size={16} /> Appearance ({theme === "light" ? "Light Mode" : "Dark Mode"})
                  </span>
                  <p>
                    Switch between Light and Dark Mode anytime. Your preference is saved on this browser.
                  </p>
                </div>
                <ThemeToggle showLabel />
              </section>

              <section className="profile-security-box" aria-label="Session security">
                <div className="profile-security-copy">
                  <span className="profile-section-title">
                    <ShieldCheck size={16} /> Session Security
                  </span>
                  <p>
                    Signed in with short-lived rotating sessions. Revoke active sessions across all browsers.
                  </p>
                </div>
                <button
                  type="button"
                  className="profile-secondary-button"
                  onClick={handleSignOutAll}
                  disabled={saving || actionLoading}
                >
                  <LogOut size={14} /> Sign Out All Devices
                </button>
              </section>

              <section className="profile-danger-zone" aria-label="Account deletion">
                <div className="profile-danger-head">
                  <div>
                    <span className="profile-danger-title">Danger Zone</span>
                    <p>
                      Permanently delete your account, interview reports, and profile photo.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="profile-remove-button"
                    onClick={() => {
                      setProfileMessage("");
                      setDeletePanelOpen((prev) => !prev);
                    }}
                    disabled={saving || actionLoading}
                  >
                    <Trash2 size={14} /> {deletePanelOpen ? "Cancel" : "Delete Account"}
                  </button>
                </div>

                {deletePanelOpen && (
                  <div className="profile-danger-confirm">
                    <div className="profile-danger-inputs">
                      {(user.authProvider || "local") !== "google" && (
                        <div className="profile-field">
                          <label htmlFor="delete-account-password">Current Password</label>
                          <input
                            id="delete-account-password"
                            type="password"
                            className="profile-input"
                            value={deletePassword}
                            onChange={(e) => setDeletePassword(e.target.value)}
                            placeholder="Enter your password"
                          />
                        </div>
                      )}

                      <div className="profile-field">
                        <label htmlFor="delete-account-confirm">
                          Type <strong>DELETE</strong> to confirm
                        </label>
                        <input
                          id="delete-account-confirm"
                          type="text"
                          className="profile-input"
                          value={deleteConfirmText}
                          onChange={(e) => setDeleteConfirmText(e.target.value)}
                          placeholder="DELETE"
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      className="profile-danger-submit"
                      onClick={handleConfirmDeleteAccount}
                      disabled={saving || actionLoading}
                    >
                      {actionLoading ? "Deleting Account..." : "Permanently Delete My Account"}
                    </button>
                  </div>
                )}
              </section>
            </div>

            <div className="profile-col-right">
              <div className="profile-field">
                <label htmlFor="preferred-level">Default Experience Level</label>
                <select
                  className="profile-input"
                  id="preferred-level"
                  value={preferredExperienceLevel}
                  onChange={(e) => setPreferredExperienceLevel(e.target.value)}
                >
                  {EXPERIENCE_LEVEL_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="profile-field profile-field-grow">
                <label htmlFor="default-self-desc">
                  Default Self-Description (1-Click Fill in Workspace)
                </label>
                <textarea
                  className="profile-input profile-textarea"
                  id="default-self-desc"
                  maxLength={10000}
                  value={defaultSelfDescription}
                  onChange={(e) => setDefaultSelfDescription(e.target.value)}
                  placeholder="Summarize your core tech stack, notable projects, and target roles..."
                />
                <span className="profile-field-hint">
                  {defaultSelfDescription.length.toLocaleString()} / 10,000 characters
                </span>
              </div>

              <div className="profile-saved-resume">
                <div>
                  <span className="profile-saved-title">Saved Resume Summary</span>
                  <p className="profile-saved-desc">
                    {user.hasSavedResume && !clearSavedResume
                      ? `Active: ${user.savedResumeName || "Saved Resume.pdf"}`
                      : clearSavedResume
                        ? "Saved resume will be cleared when you save changes."
                        : "No saved resume yet. Upload a PDF in AI Workspace with save enabled."}
                  </p>
                </div>
                {user.hasSavedResume && (
                  <button
                    type="button"
                    className={clearSavedResume ? "profile-secondary-button" : "profile-remove-button"}
                    onClick={() => setClearSavedResume((prev) => !prev)}
                  >
                    {clearSavedResume ? "Undo Clear" : "Clear Saved Resume"}
                  </button>
                )}
              </div>

              <div className="profile-actions">
                <button
                  type="button"
                  className="profile-save-button"
                  onClick={handleSave}
                  disabled={saving || actionLoading}
                >
                  {saving ? "Saving..." : "Save Changes"}
                </button>
                <button
                  type="button"
                  className="profile-cancel-button"
                  onClick={handleCancel}
                  disabled={saving || actionLoading}
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};

export default ProfilePage;
