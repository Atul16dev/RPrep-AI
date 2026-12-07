import { Link } from "react-router";
import { ArrowLeft } from "lucide-react";

export default function NotFound() {
  return (
    <main
      style={{
        minHeight: "100dvh",
        display: "grid",
        placeItems: "center",
        padding: "2rem 1.25rem",
        textAlign: "center",
        color: "var(--text-primary)",
        background:
          "radial-gradient(circle at 50% 25%, rgba(59, 130, 246, 0.12), transparent 28rem), var(--bg-canvas)",
      }}
    >
      <div
        style={{
          maxWidth: "440px",
          padding: "2rem",
          border: "1px solid var(--border-default)",
          borderRadius: "var(--radius-xl)",
          background: "var(--bg-surface)",
          boxShadow: "var(--shadow-lg)",
          display: "grid",
          gap: "0.85rem",
          justifyItems: "center",
        }}
      >
        <p
          style={{
            color: "var(--accent-cyan)",
            fontFamily: "var(--font-mono)",
            fontWeight: 600,
            letterSpacing: "0.12em",
            fontSize: "0.74rem",
          }}
        >
          404 — PAGE NOT FOUND
        </p>
        <h1
          style={{
            fontFamily: "var(--font-display)",
            fontSize: "clamp(1.5rem, 3.5vw, 1.95rem)",
            margin: 0,
          }}
        >
          We could not find that page
        </h1>
        <p style={{ color: "var(--text-muted)", lineHeight: 1.6, margin: 0, fontSize: "0.92rem" }}>
          The link you followed may be broken or the page may have moved.
        </p>
        <Link className="button primary-button" to="/" style={{ marginTop: "0.5rem" }}>
          <ArrowLeft size={16} />
          Back to Home
        </Link>
      </div>
    </main>
  );
}
