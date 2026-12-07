import React from "react";
import { useNavigate } from "react-router";
import { ArrowRight, CheckCircle2, Sparkles } from "lucide-react";
import { useAuth } from "../features/auth/hooks/useAuth";

export default function HeroSection() {
  const { user } = useAuth();
  const navigate = useNavigate();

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
          <div className="preview-window">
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
