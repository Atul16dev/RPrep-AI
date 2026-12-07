import React, { useEffect, useRef, useState } from "react";
import { Upload, FileText, CheckCircle } from "lucide-react";

export default function HowItWorksSection() {
  const steps = [
    {
      number: "01",
      icon: Upload,
      title: "Upload Your Resume",
      description:
        "Drop your PDF resume (up to 3 MB). Text is parsed directly in memory for secure analysis.",
    },
    {
      number: "02",
      icon: FileText,
      title: "Add Job & Self Details",
      description:
        "Paste the target job description and briefly summarize your strengths, goals, and key projects.",
    },
    {
      number: "03",
      icon: CheckCircle,
      title: "Get Your Preparation Plan",
      description:
        "Receive match scoring, technical and behavioral Q&As, skill gaps, and an interactive study roadmap.",
    },
  ];

  const sectionRef = useRef(null);
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    const node = sectionRef.current;
    if (!node) return undefined;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setIsVisible(true);
          observer.unobserve(node);
        }
      },
      { threshold: 0.15 }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <section className="how-it-works-section" id="how-it-works" ref={sectionRef}>
      <div className="section-container">
        <span className="section-eyebrow">SIMPLE WORKFLOW</span>
        <h2 className="section-title">How It Works</h2>
        <p className="section-subtitle">
          Go from resume upload to a complete, structured interview plan in under a minute.
        </p>

        <div className={`steps-grid ${isVisible ? "is-visible" : ""}`}>
          {steps.map((step, index) => {
            const IconComponent = step.icon;
            return (
              <div key={index} className="step-card" style={{ "--delay": index }}>
                <div className="step-card-top">
                  <div className="card-icon">
                    <IconComponent size={22} />
                  </div>
                  <span className="step-number">{step.number}</span>
                </div>
                <h3 className="card-title">{step.title}</h3>
                <p className="card-description">{step.description}</p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
