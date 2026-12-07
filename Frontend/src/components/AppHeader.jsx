import { Link, NavLink } from "react-router";
import { History, LayoutDashboard, User } from "lucide-react";
import ProfileMenu from "./ProfileMenu";
import "./app-header.scss";

export default function AppHeader({ rightContent = null }) {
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
          </nav>
        </div>

        <div className="app-header-right">
          {rightContent}
          <ProfileMenu />
        </div>
      </div>
    </header>
  );
}
