import { useEffect, useState } from "react";
import { Link, NavLink } from "react-router";
import { History, LayoutDashboard, Menu, ShieldAlert, Star, User, X } from "lucide-react";
import { useAuth } from "../features/auth/hooks/useAuth";
import { useFeedback } from "../features/feedback/feedback.context";
import { useScrollLock } from "../hooks/useScrollLock";
import ProfileMenu from "./ProfileMenu";
import ThemeToggle from "./ThemeToggle";
import "./app-header.scss";

export default function AppHeader({ rightContent = null }) {
  const { user } = useAuth();
  const { openFeedback } = useFeedback();
  const [drawerOpen, setDrawerOpen] = useState(false);

  useScrollLock(drawerOpen);

  useEffect(() => {
    if (!drawerOpen) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setDrawerOpen(false);
      }
    };
    const handleResize = () => {
      if (window.innerWidth > 768) {
        setDrawerOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleResize);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", handleResize);
    };
  }, [drawerOpen]);

  const closeDrawer = () => setDrawerOpen(false);

  return (
    <header className="app-header">
      <div className="app-header-inner">
        <div className="app-header-left">
          <Link className="app-header-brand" to="/" aria-label="RPrep AI Home">
            <img src="/logo.png" alt="RPrep AI logo" />
            <span>RPrep AI</span>
          </Link>

          <nav className="app-header-nav" aria-label="Workspace navigation">
            <NavLink
              to="/dashboard"
              className={({ isActive }) => `app-header-link ${isActive ? "active" : ""}`}
            >
              <LayoutDashboard size={15} />
              Workspace
            </NavLink>
            <NavLink
              to="/history"
              className={({ isActive }) => `app-header-link ${isActive ? "active" : ""}`}
            >
              <History size={15} />
              History
            </NavLink>
            <NavLink
              to="/profile"
              className={({ isActive }) => `app-header-link ${isActive ? "active" : ""}`}
            >
              <User size={15} />
              Profile
            </NavLink>
            {user?.role === "admin" && (
              <NavLink
                to="/admin"
                className={({ isActive }) => `app-header-link ${isActive ? "active" : ""}`}
              >
                <ShieldAlert size={15} />
                Admin
              </NavLink>
            )}
          </nav>
        </div>

        <div className="app-header-right">
          {rightContent}
          <ThemeToggle />
          <button
            type="button"
            className="app-header-feedback-btn"
            onClick={() => openFeedback("community")}
            title="View community reviews, share feedback, or report a bug"
            aria-label="Reviews, feedback or report a bug"
          >
            <Star size={14} fill="currentColor" aria-hidden="true" />
            <span>Reviews</span>
          </button>
          <div className="app-header-desktop-profile">
            <ProfileMenu />
          </div>
          <button
            type="button"
            className="app-header-hamburger"
            onClick={() => setDrawerOpen((prev) => !prev)}
            aria-label={drawerOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={drawerOpen}
            aria-controls="workspace-mobile-drawer"
          >
            {drawerOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>

      {drawerOpen && (
        <div
          className="app-drawer-backdrop"
          role="presentation"
          onClick={closeDrawer}
          aria-hidden="true"
        />
      )}

      <aside
        id="workspace-mobile-drawer"
        className={`app-mobile-drawer ${drawerOpen ? "is-open" : ""}`}
        aria-label="Mobile workspace navigation"
        aria-hidden={!drawerOpen}
      >
        <div className="app-drawer-head">
          <Link className="app-header-brand" to="/" onClick={closeDrawer}>
            <img src="/logo.png" alt="RPrep AI logo" />
            <span>RPrep AI</span>
          </Link>
          <button
            type="button"
            className="app-drawer-close"
            onClick={closeDrawer}
            aria-label="Close navigation menu"
          >
            <X size={18} />
          </button>
        </div>

        <nav className="app-drawer-nav" aria-label="Mobile sections">
          <NavLink
            to="/dashboard"
            onClick={closeDrawer}
            className={({ isActive }) => `app-drawer-link ${isActive ? "active" : ""}`}
          >
            <LayoutDashboard size={17} />
            <span>Workspace</span>
          </NavLink>
          <NavLink
            to="/history"
            onClick={closeDrawer}
            className={({ isActive }) => `app-drawer-link ${isActive ? "active" : ""}`}
          >
            <History size={17} />
            <span>History</span>
          </NavLink>
          <NavLink
            to="/profile"
            onClick={closeDrawer}
            className={({ isActive }) => `app-drawer-link ${isActive ? "active" : ""}`}
          >
            <User size={17} />
            <span>Profile Settings</span>
          </NavLink>
          {user?.role === "admin" && (
            <NavLink
              to="/admin"
              onClick={closeDrawer}
              className={({ isActive }) => `app-drawer-link ${isActive ? "active" : ""}`}
            >
              <ShieldAlert size={17} />
              <span>Admin Console</span>
            </NavLink>
          )}
        </nav>

        <div className="app-drawer-utilities">
          <button
            type="button"
            className="app-drawer-reviews-btn"
            onClick={() => {
              closeDrawer();
              openFeedback("community");
            }}
          >
            <Star size={16} fill="currentColor" aria-hidden="true" />
            <span>Reviews &amp; Bug Reporter</span>
          </button>
          <ThemeToggle showLabel className="app-drawer-theme-btn" />
        </div>

        <div className="app-drawer-profile">
          <ProfileMenu mobile onAction={closeDrawer} />
        </div>
      </aside>
    </header>
  );
}
