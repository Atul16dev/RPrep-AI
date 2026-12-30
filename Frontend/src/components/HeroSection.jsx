import React, { useRef } from "react";
import { useNavigate } from "react-router";
import { ArrowRight, CheckCircle2, Sparkles } from "lucide-react";
import { useAuth } from "../features/auth/hooks/useAuth";
import HeroConstellation3D from "./three/HeroConstellation3D";

export default function HeroSection() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const previewRef = useRef(null);

  const handlePreviewMouseMove = (event) => {
    const el = previewRef.current;
    if (!el || typeof window === "undefined") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || window.innerWidth <= 900) {
      return;
    }
    const rect = el.getBoundingClientRect();
    const x = (event.clientX - rect.left) / Math.max(1, rect.width) - 0.5;
    const y = (event.clientY - rect.top) / Math.max(1, rect.height) - 0.5;
    el.style.setProperty("--preview-rx", `${(-y * 4.5).toFixed(2)}deg`);
    el.style.setProperty("--preview-ry", `${(x * 4.5).toFixed(2)}deg`);
  };

  const handlePreviewMouseLeave = () => {
    const el = previewRef.current;
    if (!el) return;
    el.style.setProperty("--preview-rx", "0deg");
    el.style.setProperty("--preview-ry", "0deg");
  };

  const handleGenerateReport = () => {
    if (user) {
      navigate("/dashboard");
    } else {
      navigate("/register");
    }
  };

  const handleSeeHowItWorks = () => {
    const element = document.getElementById("how-it-works");
    if (element) {
      element.scrollIntoView({ behavior: "smooth" });
    }
  };

  return (
    <section className="hero-section" id="hero">
      <HeroConstellation3D className="hero-constellation-canvas" />
      <div className="hero-container">
        <div className="hero-content">
          <div className="hero-kicker">
            <Sparkles size={13} />
            <span>AI-POWERED INTERVIEW PREPARATION</span>
          </div>

          <h1 className="hero-title">
            Prepare Smarter.
            <br />
            <span className="hero-accent">Interview Better.</span>
          </h1>

          <p className="hero-description">
            Upload your resume PDF, job description, and self-introduction to get a
            personalized interview preparation report with tailored questions, skill gap
            analysis, and a structured study roadmap.
          </p>

          <div className="hero-buttons">
            <button
              type="button"
              className="button primary-button"
              onClick={handleGenerateReport}
            >
              {user ? "Open Workspace" : "Generate My Report"}
              <ArrowRight size={16} />
            </button>

            <button
              type="button"
              className="button secondary-button"
              onClick={handleSeeHowItWorks}
            >
              See How It Works
            </button>
          </div>

          <ul className="hero-highlights" aria-label="Core capabilities">
            <li>
              <CheckCircle2 size={15} />
              PDF Resume Analysis
            </li>
            <li>
              <CheckCircle2 size={15} />
              Role-Tailored Questions
            </li>
            <li>
              <CheckCircle2 size={15} />
              PDF Export & History
            </li>
          </ul>
        </div>

        <div className="hero-report-preview">
          <div
            className="preview-window"
            ref={previewRef}
            onMouseMove={handlePreviewMouseMove}
            onMouseLeave={handlePreviewMouseLeave}
          >
            <div className="preview-window-bar" aria-hidden="true">
              <div className="preview-dots">
                <span />
                <span />
                <span />
              </div>
              <span className="preview-url">rprep-ai / report-preview</span>
            </div>
            <picture>
              <source srcSet="/assets/ai-interview-report-preview.webp" type="image/webp" />
              <img
                src="/assets/ai-interview-report-preview.png"
                alt="AI interview report preview showing match score, interviewer feedback, and preparation sections"
                decoding="async"
              />
            </picture>
          </div>
        </div>
      </div>
    </section>
  );
}
