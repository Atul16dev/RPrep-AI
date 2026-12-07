import React from "react";
import { FileText, Briefcase, User } from "lucide-react";

export default function FeaturesSection() {
  const features = [
    {
      icon: FileText,
      title: "Resume Analysis",
      description:
        "Extracts text from your PDF resume to evaluate projects, tech stack, and real-world experience.",
    },
    {
      icon: Briefcase,
      title: "Job Description Mapping",
      description:
        "Unpacks role requirements, responsibilities, and must-have competencies directly from the job posting.",
    },
    {
      icon: User,
      title: "Self-Profile Alignment",
      description:
        "Combines your personal summary and career context to personalize answers and focus areas.",
    },
  ];

  return (
    <section className="features-section" id="features">
      <div className="section-container">
        <span className="section-eyebrow">THREE-INPUT INTELLIGENCE</span>
        <h2 className="section-title">Built Around Your Exact Application</h2>
        <p className="section-subtitle">
          Provide your resume, target role, and background to receive grounded insights
          without generic filler.
        </p>

        <div className="features-grid">
          {features.map((feature, index) => {
            const IconComponent = feature.icon;
            return (
              <div key={index} className="feature-card">
                <div className="card-icon">
                  <IconComponent size={24} />
                </div>
                <h3 className="card-title">{feature.title}</h3>
                <p className="card-description">{feature.description}</p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
