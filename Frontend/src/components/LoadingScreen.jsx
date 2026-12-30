import "./loading-screen.scss";
import ThinkingCore3D from "./three/ThinkingCore3D";

export default function LoadingScreen({
  message = "Preparing your workspace",
  progress = null,
  stage = "",
}) {
  const hasProgress = typeof progress === "number" && Number.isFinite(progress);
  const clampedProgress = hasProgress ? Math.min(100, Math.max(0, Math.round(progress))) : 0;

  return (
    <main className="loading-screen" aria-live="polite" aria-busy="true">
      <ThinkingCore3D progress={clampedProgress} hasProgress={hasProgress} />
      <div className="loading-copy">
        <p className="loading-kicker">AI Interviewer</p>
        <h1>{message}</h1>

        {hasProgress ? (
          <div className="loading-progress-wrap">
            <div
              className="loading-progress-track"
              role="progressbar"
              aria-valuenow={clampedProgress}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className="loading-progress-fill"
                style={{ width: `${clampedProgress}%` }}
              />
            </div>
            <div className="loading-progress-meta">
              <span className="loading-stage">{stage || "Processing..."}</span>
              <span className="loading-pct">{clampedProgress}%</span>
            </div>
          </div>
        ) : (
          <div className="loading-lines" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
        )}
      </div>
    </main>
  );
}
