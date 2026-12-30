import { Link } from "react-router";
import { ArrowLeft } from "lucide-react";
import "./not-found.scss";

export default function NotFound() {
  return (
    <main className="not-found-page">
      <div className="not-found-card">
        <p className="not-found-eyebrow">404 — PAGE NOT FOUND</p>
        <h1>We could not find that page</h1>
        <p>The link you followed may be broken or the page may have moved.</p>
        <Link className="button primary-button not-found-home-btn" to="/">
          <ArrowLeft size={16} />
          Back to Home
        </Link>
      </div>
    </main>
  );
}
