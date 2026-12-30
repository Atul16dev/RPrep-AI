import { useEffect } from "react";

/**
 * Prevents background page scrolling while a mobile drawer or modal is open,
 * restoring the previous inline overflow styles cleanly on close or unmount.
 */
export function useScrollLock(locked) {
  useEffect(() => {
    if (!locked || typeof document === "undefined") return undefined;

    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;

    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, [locked]);
}
