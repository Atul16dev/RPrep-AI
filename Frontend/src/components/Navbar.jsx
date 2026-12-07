import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { useAuth } from "../features/auth/hooks/useAuth";
import ProfileMenu from "./ProfileMenu";

export default function Navbar() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [toggleChecked, setToggleChecked] = useState(false);

  useEffect(() => {
    if (!toggleChecked) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setToggleChecked(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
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
          {user ? (
            <>
              <button
                type="button"
                className="button primary-button navbar-cta"
                onClick={() => navigate("/dashboard")}
              >
                Open Workspace
              </button>
              <ProfileMenu />
            </>
          ) : (
            <>
              <button type="button" className="nav-link" onClick={() => navigate("/login")}>
                Login
              </button>
              <button type="button" className="button primary-button navbar-cta" onClick={() => navigate("/register")}>
                Get Started
              </button>
            </>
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
        <div className="nav" id="mobile-navigation">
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
