import { Suspense, lazy, useCallback, useEffect, useState } from "react";
import { FeedbackContext } from "./feedback.context";

const LazyFeedbackModal = lazy(() => import("./FeedbackModal"));

export function FeedbackProvider({ children }) {
  const [modalOpen, setModalOpen] = useState(false);
  const [initialTab, setInitialTab] = useState("review");
  const [initialRatingFilter, setInitialRatingFilter] = useState(null);
  const [lastAppError, setLastAppError] = useState("");

  useEffect(() => {
    const handleWindowError = (event) => {
      const msg = event?.message || event?.error?.message;
      if (msg) setLastAppError(String(msg).slice(0, 400));
    };
    const handleRejection = (event) => {
      const msg = event?.reason?.message || event?.reason;
      if (msg) setLastAppError(String(msg).slice(0, 400));
    };

    window.addEventListener("error", handleWindowError);
    window.addEventListener("unhandledrejection", handleRejection);
    return () => {
      window.removeEventListener("error", handleWindowError);
      window.removeEventListener("unhandledrejection", handleRejection);
    };
  }, []);

  const openFeedback = useCallback((tab = "review", ratingFilter = null) => {
    setInitialTab(
      tab === "bug" || tab === "history" || tab === "community" ? tab : "review"
    );
    setInitialRatingFilter(ratingFilter ?? null);
    setModalOpen(true);
  }, []);

  const closeFeedback = useCallback(() => {
    setModalOpen(false);
  }, []);

  return (
    <FeedbackContext.Provider value={{ openFeedback, closeFeedback, lastAppError }}>
      {children}
      {modalOpen && (
        <Suspense fallback={null}>
          <LazyFeedbackModal
            initialTab={initialTab}
            initialRatingFilter={initialRatingFilter}
            lastAppError={lastAppError}
            onClose={closeFeedback}
          />
        </Suspense>
      )}
    </FeedbackContext.Provider>
  );
}
