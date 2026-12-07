import React from "react";
import { useNavigate } from "react-router";
import { ArrowRight } from "lucide-react";
import { useAuth } from "../features/auth/hooks/useAuth";

export default function CTASection() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const handleCTA = () => {
    if (user) {
      navigate("/dashboard");
    } else {
      navigate("/register");
    }
  };

  return (
    <section className="cta-section" id="cta">
      <div className="cta-container">
        <div className="cta-copy">
          <h2 className="cta-title">Your next interview starts here.</h2>
          <p className="cta-subtitle">
            Stop guessing what interviewers will ask. Prepare with clarity and structure.
          </p>
        </div>

        <button type="button" className="button primary-button cta-button" onClick={handleCTA}>
          {user ? "Go to Workspace" : "Create My Interview Report"}
          <ArrowRight size={16} />
        </button>
      </div>
    </section>
  );
}
