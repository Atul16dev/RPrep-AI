import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  THEME_STORAGE_KEY,
  ThemeContext,
  applyThemeToDocument,
  getStoredThemePreference,
  getSystemPreferredTheme,
  resolveInitialTheme,
} from "./theme.context.js";

export function ThemeProvider({ children, initialTheme = null }) {
  const [theme, setThemeState] = useState(() => {
    if (initialTheme === "light" || initialTheme === "dark") {
      return initialTheme;
    }
    return resolveInitialTheme();
  });

  const transitionTimerRef = useRef(null);

  useEffect(() => {
    applyThemeToDocument(theme);
  }, [theme]);

  useEffect(() => {
    return () => {
      if (transitionTimerRef.current) {
        window.clearTimeout(transitionTimerRef.current);
      }
    };
  }, []);

  // Honor system theme changes automatically when user has not explicitly picked a theme.
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return undefined;
    }

    const mediaQuery = window.matchMedia("(prefers-color-scheme: light)");
    const handleSystemChange = () => {
      if (!getStoredThemePreference()) {
        setThemeState(getSystemPreferredTheme());
      }
    };

    if (typeof mediaQuery.addEventListener === "function") {
      mediaQuery.addEventListener("change", handleSystemChange);
      return () => mediaQuery.removeEventListener("change", handleSystemChange);
    }

    return undefined;
  }, []);

  const triggerSmoothTransition = useCallback(() => {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    root.classList.add("theme-transitioning");
    if (transitionTimerRef.current) {
      window.clearTimeout(transitionTimerRef.current);
    }
    transitionTimerRef.current = window.setTimeout(() => {
      root.classList.remove("theme-transitioning");
      transitionTimerRef.current = null;
    }, 240);
  }, []);

  const setTheme = useCallback(
    (nextTheme) => {
      const normalized = nextTheme === "light" ? "light" : "dark";
      triggerSmoothTransition();
      setThemeState(normalized);
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, normalized);
      } catch {
        // Ignore restricted storage environments.
      }
      applyThemeToDocument(normalized);
    },
    [triggerSmoothTransition]
  );

  const toggleTheme = useCallback(() => {
    setTheme(theme === "light" ? "dark" : "light");
  }, [theme, setTheme]);

  const value = useMemo(
    () => ({
      theme,
      isLight: theme === "light",
      isDark: theme !== "light",
      setTheme,
      toggleTheme,
    }),
    [theme, setTheme, toggleTheme]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
