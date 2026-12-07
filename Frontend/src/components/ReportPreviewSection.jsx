import React from "react";
import { FileText, Target, TrendingUp, ChevronRight } from "lucide-react";

export default function ReportPreviewSection() {
  const reportSteps = [
    {
      icon: FileText,
      title: "Resume Analysis",
      description: "Experience, projects & skills evaluated",
    },
    {
      icon: Target,
      title: "Job Match",
      description: "Key competencies & gaps mapped",
    },
    {
      icon: TrendingUp,
      title: "Interview Report",
      description: "Actionable Q&A & phased roadmap",
    },
  ];

  const reportStats = [
    { label: "Match Score", description: "0–100 Fit Benchmark" },
    { label: "Technical Questions", description: "Easy / Medium / Hard" },
    { label: "Behavioral Questions", description: "STAR-Ready Prompts" },
    { label: "Skill Gaps", description: "Severity Ranked" },
    { label: "Interviewer Feedback", description: "Strengths & Risks" },
    { label: "Preparation Plan", description: "Trackable Tasks" },
  ];

  return (
    <section className="report-preview-section" id="report-preview">
      <div className="section-container">
        <span className="section-eyebrow">REPORT ARCHITECTURE</span>
        <h2 className="section-title">Your Personalized Interview Report</h2>
        <p className="section-subtitle">
          Every report organizes complex evaluation insights into scannable, actionable sections.
        </p>

        <div className="report-flow">
          {reportSteps.map((step, index) => {
            const IconComponent = step.icon;
            return (
              <div key={index} className="report-flow-item">
                <div className="report-step-card">
                  <div className="card-icon">
                    <IconComponent size={22} />
                  </div>
                  <h3 className="card-title">{step.title}</h3>
                  <p className="card-description">{step.description}</p>
                </div>
                {index < reportSteps.length - 1 && (
                  <div className="flow-arrow" aria-hidden="true">
                    <ChevronRight size={20} />
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="report-stats-grid">
          {reportStats.map((stat, index) => (
            <div key={index} className="report-stat-box">
              <div className="report-stat-number">{stat.label}</div>
              <div className="report-stat-label">{stat.description}</div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
