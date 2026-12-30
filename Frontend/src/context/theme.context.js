import { createContext, useContext } from "react";

export const THEME_STORAGE_KEY = "rprep-theme";

export function getSystemPreferredTheme() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return "dark";
  }
  return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

export function getStoredThemePreference() {
  if (typeof window === "undefined") return null;
  try {
    const value = window.localStorage.getItem(THEME_STORAGE_KEY);
    return value === "light" || value === "dark" ? value : null;
  } catch {
    return null;
  }
}

export function resolveInitialTheme() {
  if (typeof document !== "undefined") {
    const attr = document.documentElement.getAttribute("data-theme");
    if (attr === "light" || attr === "dark") {
      return attr;
    }
  }
  return getStoredThemePreference() || getSystemPreferredTheme();
}

export function applyThemeToDocument(theme) {
  if (typeof document === "undefined") return;
  const resolved = theme === "light" ? "light" : "dark";
  const root = document.documentElement;
  root.setAttribute("data-theme", resolved);
  root.style.colorScheme = resolved;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute("content", resolved === "light" ? "#F8FAFC" : "#060b14");
  }
}

export const ThemeContext = createContext({
  theme: "dark",
  isLight: false,
  isDark: true,
  setTheme: () => {},
  toggleTheme: () => {},
});

export function useTheme() {
  return useContext(ThemeContext);
}
