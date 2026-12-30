import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { Star } from "lucide-react";
import { useAuth } from "../features/auth/hooks/useAuth";
import { useFeedback } from "../features/feedback/feedback.context";
import { useScrollLock } from "../hooks/useScrollLock";
import ProfileMenu from "./ProfileMenu";
import ThemeToggle from "./ThemeToggle";

export default function Navbar() {
  const { user } = useAuth();
  const { openFeedback } = useFeedback();
  const navigate = useNavigate();
  const [toggleChecked, setToggleChecked] = useState(false);

  useScrollLock(toggleChecked);

  useEffect(() => {
    if (!toggleChecked) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setToggleChecked(false);
      }
    };
    const handleResize = () => {
      if (window.innerWidth > 768) {
        setToggleChecked(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleResize);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", handleResize);
    };
  }, [toggleChecked]);

  const handleNavClick = (event, section) => {
    event.preventDefault();
    document.getElementById(section)?.scrollIntoView({ behavior: "smooth" });
    setToggleChecked(false);
  };

  const handleRouteLink = (event, path) => {
    event.preventDefault();
    setToggleChecked(false);
    navigate(path);
  };

  return (
    <nav className="navbar">
      <div className="navbar-container">
        <div
          className="navbar-logo"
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

        <div className="navbar-menu">
          <button type="button" className="nav-link" onClick={(e) => handleNavClick(e, "features")}>
            Features
          </button>
          <button type="button" className="nav-link" onClick={(e) => handleNavClick(e, "how-it-works")}>
            How It Works
          </button>
          <button type="button" className="nav-link" onClick={(e) => handleNavClick(e, "faq")}>
            FAQ
          </button>
        </div>

        <div className="navbar-actions">
          <ThemeToggle />

          <button
            type="button"
            className="nav-reviews-pill"
            onClick={() => openFeedback("community")}
            title="Read candidate reviews or share feedback"
          >
            <Star size={13} fill="currentColor" aria-hidden="true" />
            <span>Reviews</span>
          </button>

          <span className="navbar-actions-divider" aria-hidden="true" />

          {user ? (
            <div className="navbar-user-group">
              <button
                type="button"
                className="button primary-button navbar-cta"
                onClick={() => navigate("/dashboard")}
              >
                Open Workspace
              </button>
              <ProfileMenu />
            </div>
          ) : (
            <div className="navbar-user-group">
              <button type="button" className="nav-link" onClick={() => navigate("/login")}>
                Login
              </button>
              <button type="button" className="button primary-button navbar-cta" onClick={() => navigate("/register")}>
                Get Started
              </button>
            </div>
          )}
        </div>

        <input
          id="navbar-toggle"
          type="checkbox"
          checked={toggleChecked}
          onChange={(event) => setToggleChecked(event.target.checked)}
          aria-label="Toggle navigation menu"
          aria-expanded={toggleChecked}
          aria-controls="mobile-navigation"
        />
        <label htmlFor="navbar-toggle" className="hamburger" aria-label="Toggle navigation menu">
          <div className="top-bun" />
          <div className="meat" />
          <div className="bottom-bun" />
        </label>
        <label htmlFor="navbar-toggle" className="nav-backdrop" />
        <div className="nav" id="mobile-navigation" aria-hidden={!toggleChecked}>
          <div className="nav-wrapper">
            <nav>
              <a onClick={(e) => handleNavClick(e, "features")} href="#features">
                Features
              </a>
              <a onClick={(e) => handleNavClick(e, "how-it-works")} href="#how-it-works">
                How It Works
              </a>
              <a onClick={(e) => handleNavClick(e, "faq")} href="#faq">
                FAQ
              </a>
              <button
                type="button"
                className="mobile-reviews-btn"
                onClick={() => {
                  setToggleChecked(false);
                  openFeedback("community");
                }}
              >
                <Star size={14} fill="currentColor" aria-hidden="true" />
                <span>Reviews &amp; Feedback</span>
              </button>
              <ThemeToggle showLabel className="mobile-theme-toggle" />
              {user ? (
                <>
                  <a onClick={(e) => handleRouteLink(e, "/dashboard")} href="/dashboard">
                    Workspace
                  </a>
                  <a onClick={(e) => handleRouteLink(e, "/history")} href="/history">
                    Report History
                  </a>
                  <ProfileMenu mobile onAction={() => setToggleChecked(false)} />
                </>
              ) : (
                <>
                  <a onClick={(e) => handleRouteLink(e, "/login")} href="/login">
                    Login
                  </a>
                  <a onClick={(e) => handleRouteLink(e, "/register")} href="/register">
                    Get Started
                  </a>
                </>
              )}
            </nav>
          </div>
        </div>
      </div>
    </nav>
  );
}
