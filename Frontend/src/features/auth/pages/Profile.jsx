import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router";
import { useAuth } from "../hooks/useAuth";
import LoadingScreen from "../../../components/LoadingScreen";
import AppHeader from "../../../components/AppHeader";
import "../profile.scss";

const ProfilePage = () => {
  const navigate = useNavigate();
  const { user, initializing, handleUpdateProfile } = useAuth();
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [photoURL, setPhotoURL] = useState("");
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewURL, setPreviewURL] = useState("");
  const [saving, setSaving] = useState(false);
  const [profileMessage, setProfileMessage] = useState("");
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
    });
    setSaving(false);

    if (result.success) {
      const updatedUser = result.data.user;
      setPhotoURL(updatedUser.photoURL || "");
      setPreviewURL(updatedUser.photoURL || "");
      setSelectedFile(null);
      navigate("/dashboard");
      return;
    }

    setProfileMessage(result.message || "Unable to update profile.");
  };

  const handleCancel = () => {
    setDisplayName(user?.displayName || user?.username || "");
    setPreviewURL(user?.photoURL || "");
    setSelectedFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
    navigate("/dashboard");
  };

  if (initializing || !user) return <LoadingScreen message="Loading your profile" />;

  const avatarLetter = displayName?.charAt(0)?.toUpperCase() || "U";

  return (
    <div className="profile-shell">
      <AppHeader />

      <main className="profile-page">
        <div className="profile-card">
          <div className="profile-heading">
            <span className="profile-eyebrow">ACCOUNT SETTINGS</span>
            <h1>Profile Settings</h1>
            <p>Manage your display name and avatar across RPrep AI.</p>
          </div>

          {profileMessage && (
            <div className="profile-message" role="alert">
              {profileMessage}
            </div>
          )}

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

          <div className="profile-field profile-email-field">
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

          <div className="profile-actions">
            <button
              type="button"
              className="profile-save-button"
              onClick={handleSave}
              disabled={saving}
            >
              {saving ? "Saving..." : "Save Changes"}
            </button>
            <button
              type="button"
              className="profile-cancel-button"
              onClick={handleCancel}
              disabled={saving}
            >
              Cancel
            </button>
          </div>
        </div>
      </main>
    </div>
  );
};

export default ProfilePage;
