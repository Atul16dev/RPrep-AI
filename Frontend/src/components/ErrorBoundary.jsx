import React from "react";
import { captureFrontendException } from "../config/sentry.js";
import "./error-boundary.scss";

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    captureFrontendException(error, {
      componentStack: info?.componentStack || "",
    });
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="error-boundary-shell" role="alert">
          <div className="error-boundary-card">
            <span className="error-boundary-eyebrow">UNEXPECTED ERROR</span>
            <h1>Something went wrong</h1>
            <p>
              An unexpected error interrupted this screen. Reloading or returning home will restore
              your workspace safely.
            </p>
            <div className="error-boundary-actions">
              <button
                type="button"
                className="button primary-button"
                onClick={() => window.location.reload()}
              >
                Reload Page
              </button>
              <a href="/" className="error-boundary-home">
                Return Home
              </a>
            </div>
          </div>
        </main>
      );
    }

    return this.props.children;
  }
}
