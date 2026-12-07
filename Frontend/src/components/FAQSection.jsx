import React, { useState } from "react";
import { ChevronDown } from "lucide-react";

export default function FAQSection() {
  const [openIndex, setOpenIndex] = useState(0);

  const faqs = [
    {
      question: "What do I need to generate a report?",
      answer:
        "You need three things: your resume in PDF format (up to 3 MB), the job description for the position you're targeting, and a brief self-description highlighting your background and key strengths.",
    },
    {
      question: "Can I download my report?",
      answer:
        "Yes. Every generated report can be exported as a structured Light or Dark themed PDF for offline review.",
    },
    {
      question: "Can I upload a PDF resume?",
      answer:
        "Yes. Your PDF resume is parsed securely in memory to extract your experience, skills, and projects without storing raw files.",
    },
    {
      question: "Do I need an account?",
      answer:
        "Yes, a free account lets you securely save your report history, search past analyses, and track preparation plan progress.",
    },
    {
      question: "Is my data secure?",
      answer:
        "Authentication uses HttpOnly cookies, passwords are hashed with bcrypt, and reports are scoped strictly to your account with configurable history retention.",
    },
  ];

  const toggleFAQ = (index) => {
    setOpenIndex(openIndex === index ? null : index);
  };

  return (
    <section className="faq-section" id="faq">
      <div className="faq-container">
        <span className="section-eyebrow">FAQ</span>
        <h2 className="section-title">Frequently Asked Questions</h2>

        <div className="faq-list">
          {faqs.map((faq, index) => {
            const isOpen = openIndex === index;
            return (
              <div key={index} className={`faq-item ${isOpen ? "is-open" : ""}`}>
                <button
                  className="faq-question"
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={`faq-answer-${index}`}
                  onClick={() => toggleFAQ(index)}
                >
                  <span>{faq.question}</span>
                  <ChevronDown
                    size={18}
                    className={`faq-icon ${isOpen ? "open" : ""}`}
                    aria-hidden="true"
                  />
                </button>
                {isOpen && (
                  <div className="faq-answer" id={`faq-answer-${index}`}>
                    <p>{faq.answer}</p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
