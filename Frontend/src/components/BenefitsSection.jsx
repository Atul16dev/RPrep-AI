import React from "react";
import { CheckCircle, TrendingUp, Target, Brain, Lightbulb, Download } from "lucide-react";

export default function BenefitsSection() {
  const benefits = [
    {
      icon: CheckCircle,
      title: "Overall Match Score",
      description:
        "Benchmark how strongly your current profile aligns with the job requirements on a 0–100 scale.",
    },
    {
      icon: TrendingUp,
      title: "Actionable Interviewer Feedback",
      description:
        "Understand your strongest differentiators alongside the key areas interviewers will probe.",
    },
    {
      icon: Target,
      title: "Prioritized Skill Gaps",
      description:
        "Spot low, medium, and high severity gaps early so you focus your prep time where it matters.",
    },
    {
      icon: Brain,
      title: "Technical & Behavioral Questions",
      description:
        "Review 5–10 technical and behavioral prompts with evaluation intent and tailored sample answers.",
    },
    {
      icon: Lightbulb,
      title: "Interactive Study Roadmap",
      description:
        "Follow a phase-by-phase preparation plan and check off tasks as you complete them.",
    },
    {
      icon: Download,
      title: "Light & Dark PDF Export",
      description:
        "Download a cleanly formatted offline PDF report in light or dark theme anytime.",
    },
  ];

  return (
    <section className="benefits-section" id="benefits">
      <div className="section-container">
        <span className="section-eyebrow">COMPLETE REPORT BREAKDOWN</span>
        <h2 className="section-title">Everything Included in Every Report</h2>
        <p className="section-subtitle">
          Walk into every technical and behavioral round knowing the questions, gaps, and
          talking points that matter most.
        </p>

        <div className="benefits-grid">
          {benefits.map((benefit, index) => {
            const IconComponent = benefit.icon;
            return (
              <div key={index} className="benefit-card">
                <div className="card-icon">
                  <IconComponent size={24} />
                </div>
                <h3 className="card-title">{benefit.title}</h3>
                <p className="card-description">{benefit.description}</p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
