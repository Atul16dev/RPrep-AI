import { Moon, Sun } from "lucide-react";
import { useTheme } from "../context/theme.context.js";
import "./theme-toggle.scss";

export default function ThemeToggle({ showLabel = false, className = "" }) {
  const { isLight, toggleTheme } = useTheme();
  const nextLabel = isLight ? "Switch to dark mode" : "Switch to light mode";

  return (
    <button
      type="button"
      className={`theme-toggle-btn ${showLabel ? "with-label" : ""} ${className}`.trim()}
      onClick={toggleTheme}
      aria-label={nextLabel}
      aria-pressed={isLight}
      title={nextLabel}
      data-testid="theme-toggle"
    >
      <span className="theme-toggle-icon" aria-hidden="true">
        {isLight ? <Moon size={16} /> : <Sun size={16} />}
      </span>
      {showLabel && (
        <span className="theme-toggle-text">{isLight ? "Dark Mode" : "Light Mode"}</span>
      )}
    </button>
  );
}
