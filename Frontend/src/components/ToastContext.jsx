import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, Info, AlertCircle, X } from "lucide-react";
import { ToastContext } from "./toast.context.js";
import "./toast.scss";

const ICON_MAP = {
  success: CheckCircle2,
  info: Info,
  error: AlertCircle,
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const timersRef = useRef(new Map());

  const dismissToast = useCallback((id) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const showToast = useCallback(
    (message, { type = "info", duration = 3200 } = {}) => {
      if (!message) return;
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-2), { id, message, type }]);

      const timer = setTimeout(() => {
        dismissToast(id);
      }, duration);
      timersRef.current.set(id, timer);
    },
    [dismissToast]
  );

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      {toasts.length > 0 && (
        <div className="toast-viewport" role="region" aria-label="Notifications" aria-live="polite">
          {toasts.map((toast) => {
            const Icon = ICON_MAP[toast.type] || Info;
            return (
              <div key={toast.id} className={`app-toast app-toast--${toast.type}`} role="status">
                <Icon size={16} className="app-toast__icon" aria-hidden="true" />
                <span className="app-toast__message">{toast.message}</span>
                <button
                  type="button"
                  className="app-toast__close"
                  onClick={() => dismissToast(toast.id)}
                  aria-label="Dismiss notification"
                >
                  <X size={14} />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </ToastContext.Provider>
  );
}
