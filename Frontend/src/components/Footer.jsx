import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { useAuth } from "../features/auth/hooks/useAuth";
import { useFeedback } from "../features/feedback/feedback.context";

export default function Footer() {
  const navigate = useNavigate();
  const { user, handleLogout } = useAuth();
  const { openFeedback } = useFeedback();
  const currentYear = new Date().getFullYear();
  const [isSignOutOpen, setIsSignOutOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);

  useEffect(() => {
    if (!isSignOutOpen) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === "Escape" && !isSigningOut) {
        setIsSignOutOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isSignOutOpen, isSigningOut]);

  const handleAuthAction = () => {
    if (!user) {
      navigate("/login");
      return;
    }
    setIsSignOutOpen(true);
  };

  const handleSignOut = async () => {
    setIsSigningOut(true);
    await handleLogout();
    setIsSigningOut(false);
    setIsSignOutOpen(false);
    navigate("/");
  };

  const navLinks = [
    { label: "Features", href: "#features" },
    { label: "How It Works", href: "#how-it-works" },
    { label: "FAQ", href: "#faq" },
  ];

  const handleScroll = (id) => {
    const element = document.getElementById(id);
    if (element) {
      element.scrollIntoView({ behavior: "smooth" });
    }
  };

  return (
    <footer className="footer">
      <div className="footer-container">
        <div className="footer-branding">
          <div className="footer-logo">
            <img className="brand-logo-image" src="/logo.png" alt="RPrep AI logo" />
            <span className="logo-text">RPrep AI</span>
          </div>
          <p className="footer-tagline">AI-powered interview preparation built for clarity.</p>
        </div>

        <div className="footer-links-group">
          <h4 className="footer-heading">Explore</h4>
          <ul className="footer-links">
            {navLinks.map((link, index) => (
              <li key={index}>
                <button
                  type="button"
                  className="footer-link"
                  onClick={() => handleScroll(link.href.substring(1))}
                >
                  {link.label}
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div className="footer-links-group">
          <h4 className="footer-heading">Account</h4>
          <ul className="footer-links">
            <li>
              <button type="button" className="footer-link" onClick={handleAuthAction}>
                {user ? "Sign Out" : "Login"}
              </button>
            </li>
            <li>
              <button
                type="button"
                className="footer-link"
                onClick={() => navigate(user ? "/dashboard" : "/register")}
              >
                {user ? "Workspace" : "Get Started"}
              </button>
            </li>
            <li>
              <button type="button" className="footer-link" onClick={() => openFeedback("review")}>
                Feedback
              </button>
            </li>
          </ul>
        </div>
      </div>

      <div className="footer-bottom">
        <p className="footer-copyright">&copy; {currentYear} RPrep AI. All rights reserved.</p>
        <p className="footer-attribution">Powered by Gemini</p>
      </div>

      {isSignOutOpen && (
        <div
          className="signout-modal-overlay"
          role="presentation"
          onClick={() => {
            if (!isSigningOut) setIsSignOutOpen(false);
          }}
        >
          <div
            className="signout-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="footer-signout-title"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 id="footer-signout-title">Sign out of RPrep AI?</h2>
            <p>You can sign back in anytime to access your saved interview reports.</p>
            <div className="signout-modal-actions">
              <button
                type="button"
                className="signout-cancel-button"
                onClick={() => setIsSignOutOpen(false)}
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
    </footer>
  );
}
