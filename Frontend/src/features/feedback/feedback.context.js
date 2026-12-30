import { createContext, useContext } from "react";

export const FeedbackContext = createContext({
  openFeedback: () => {},
  closeFeedback: () => {},
  lastAppError: "",
});

export function useFeedback() {
  return useContext(FeedbackContext);
}
