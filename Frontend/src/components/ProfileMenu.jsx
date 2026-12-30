import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { useAuth } from "../features/auth/hooks/useAuth";
import { ChevronDown, History, LayoutDashboard, LogOut, ShieldAlert, User } from "lucide-react";
import "./profile-menu.scss";

export default function ProfileMenu({ mobile = false, onAction }) {
  const { user, handleLogout } = useAuth();
  const navigate = useNavigate();
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isSignOutModalOpen, setIsSignOutModalOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const profileMenuRef = useRef(null);
  const displayName = user?.displayName || user?.username || "User";
  const avatarText = displayName.trim().charAt(0).toUpperCase();

  useEffect(() => {
    const handleOutsidePointer = (event) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(event.target)) {
        setIsProfileOpen(false);
      }
    };

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setIsProfileOpen(false);
        if (!isSigningOut) {
          setIsSignOutModalOpen(false);
        }
      }
    };

    document.addEventListener("pointerdown", handleOutsidePointer);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handleOutsidePointer);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isSigningOut]);

  if (!user) return null;

  const closeProfile = () => {
    setIsProfileOpen(false);
    onAction?.();
  };

  const handleSignOut = async () => {
    setIsSigningOut(true);
    await handleLogout();
    setIsSigningOut(false);
    setIsSignOutModalOpen(false);
    setIsProfileOpen(false);
    onAction?.();
    navigate("/");
  };

  return (
    <div ref={profileMenuRef} className={`profile-menu ${mobile ? "mobile-profile-menu" : ""}`}>
      <button
        type="button"
        className="profile-trigger"
        aria-expanded={isProfileOpen}
        aria-haspopup="menu"
        onClick={() => setIsProfileOpen((previous) => !previous)}
      >
        <div className="profile-trigger-avatar">
          {user.photoURL ? <img src={user.photoURL} alt={displayName} /> : avatarText}
        </div>
        <span>{displayName}</span>
        <ChevronDown
          size={15}
          className={`profile-trigger-chevron ${isProfileOpen ? "open" : ""}`}
          aria-hidden="true"
        />
      </button>

      {isProfileOpen && (
        <div className="profile-dropdown" role="menu">
          <div className="profile-dropdown-header">
            <div className="profile-dropdown-avatar">
              {user.photoURL ? <img src={user.photoURL} alt={displayName} /> : avatarText}
            </div>
            <div className="profile-dropdown-identity">
              <span className="profile-dropdown-name">{displayName}</span>
              <span className="profile-dropdown-email">{user.email || ""}</span>
            </div>
          </div>
          <button
            type="button"
            role="menuitem"
            className="profile-dropdown-action"
            onClick={() => {
              closeProfile();
              navigate("/dashboard");
            }}
          >
            <LayoutDashboard size={15} />
            Create Report
          </button>
          <button
            type="button"
            role="menuitem"
            className="profile-dropdown-action"
            onClick={() => {
              closeProfile();
              navigate("/history");
            }}
          >
            <History size={15} />
            Report History
          </button>
          <button
            type="button"
            role="menuitem"
            className="profile-dropdown-action"
            onClick={() => {
              closeProfile();
              navigate("/profile");
            }}
          >
            <User size={15} />
            Account Profile
          </button>
          {user.role === "admin" && (
            <button
              type="button"
              role="menuitem"
              className="profile-dropdown-action"
              onClick={() => {
                closeProfile();
                navigate("/admin");
              }}
            >
              <ShieldAlert size={15} />
              Admin Console
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            className="profile-dropdown-action profile-signout-action"
            onClick={() => {
              setIsProfileOpen(false);
              setIsSignOutModalOpen(true);
            }}
          >
            <LogOut size={15} />
            Sign Out
          </button>
        </div>
      )}

      {isSignOutModalOpen && (
        <div
          className="signout-modal-overlay"
          role="presentation"
          onClick={() => {
            if (!isSigningOut) setIsSignOutModalOpen(false);
          }}
        >
          <div
            className="signout-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="signout-modal-title"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 id="signout-modal-title">Sign out of RPrep AI?</h2>
            <p>You can sign back in anytime to access your saved interview reports.</p>
            <div className="signout-modal-actions">
              <button
                type="button"
                className="signout-cancel-button"
                onClick={() => setIsSignOutModalOpen(false)}
                disabled={isSigningOut}
              >
                Cancel
              </button>
              <button
                type="button"
                className="signout-confirm-button"
                onClick={handleSignOut}
                disabled={isSigningOut}
              >
                {isSigningOut ? "Signing Out..." : "Sign Out"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
