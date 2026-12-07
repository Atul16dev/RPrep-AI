import React, { useEffect, useState, useRef } from "react";
import "../style/home.scss";
import {
  BriefcaseBusiness,
  Upload,
  UserRound,
  WandSparkles,
  Sparkles,
  BrainCircuit,
  Target,
  ChartNoAxesCombined,
  FileText,
  RefreshCw,
  X,
} from "lucide-react";
import { useInterview } from "../hooks/useInterview.js";
import { useNavigate } from "react-router";
import LoadingScreen from "../../../components/LoadingScreen.jsx";
import AppHeader from "../../../components/AppHeader.jsx";

const MAX_JOB_DESCRIPTION_CHARS = 20000;
const MAX_SELF_DESCRIPTION_CHARS = 10000;

const Home = () => {
  const { loading, generationProgress, generateReport } = useInterview();
  const [jobDescription, setJobDescription] = useState("");
  const [selfDescription, setSelfDescription] = useState("");
  const [error, setError] = useState("");
  const [resumeFile, setResumeFile] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const resumeInputRef = useRef();

  const navigate = useNavigate();

  useEffect(() => {
    if (!error) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setError("");
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [error]);

  const handleResumeChange = (file) => {
    if (!file) return;

    const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
    if (!isPdf) {
      setError("Please upload a PDF resume.");
      return;
    }

    if (file.size > 3 * 1024 * 1024) {
      setError("Your resume must be smaller than 3MB.");
      return;
    }

    setError("");
    setResumeFile(file);
  };

  const handleResumeDrop = (event) => {
    event.preventDefault();
    setIsDragging(false);
    handleResumeChange(event.dataTransfer.files?.[0]);
  };

  const removeResume = () => {
    setResumeFile(null);
    if (resumeInputRef.current) resumeInputRef.current.value = "";
  };

  const handleGenerateReport = async () => {
    setError("");
    const missingFields = [];

    if (!jobDescription.trim()) {
      missingFields.push("Job Description");
    }

    if (!selfDescription.trim()) {
      missingFields.push("Self Description");
    }

    if (!resumeFile) {
      missingFields.push("Upload Resume");
    }

    if (missingFields.length > 0) {
      setError(`Please fill the following fields: ${missingFields.join(", ")}`);
      return;
    }

    try {
      const data = await generateReport({ jobDescription, selfDescription, resumeFile });
      if (!data?.interviewReport?._id) {
        setError("We could not generate your report. Please try again.");
        return;
      }
      navigate(`/interview/${data.interviewReport._id}`, { state: { from: "dashboard" } });
    } catch (requestError) {
      setError(
        requestError.response?.data?.message ||
          requestError.message ||
          "Unable to generate the report. Please try again."
      );
    }
  };

  if (loading) {
    return (
      <LoadingScreen
        message="Building your interview preparation report"
        progress={generationProgress.progress}
        stage={generationProgress.stageMessage}
      />
    );
  }

  return (
    <div className="home-shell">
      <AppHeader />

      <main className="home">
        <div className="interview-layout">
          <div className="dashboard-hero">
            <div className="ai-badge">
              <Sparkles size={14} />
              <span>AI Workspace</span>
            </div>

            <h1>
              Create Your <span className="gradient-word">Interview Plan</span>
            </h1>

            <div className="gradient-line" />

            <p className="hero-description">
              Paste your target job description, upload your resume PDF, and add a brief
              self-introduction to receive a tailored preparation report.
            </p>

            <div className="feature-list">
              <div className="feature-item">
                <div className="feature-icon">
                  <BrainCircuit size={19} />
                </div>
                <div>
                  <h3>Role-Grounded Questions</h3>
                  <p>Technical & behavioral prompts mapped to your projects</p>
                </div>
              </div>

              <div className="feature-item">
                <div className="feature-icon">
                  <Target size={19} />
                </div>
                <div>
                  <h3>Prioritized Skill Gaps</h3>
                  <p>Clear severity rankings for missing competencies</p>
                </div>
              </div>

              <div className="feature-item">
                <div className="feature-icon">
                  <ChartNoAxesCombined size={19} />
                </div>
                <div>
                  <h3>Interactive Study Plan</h3>
                  <p>Phased prep checklist with PDF export and history</p>
                </div>
              </div>
            </div>
          </div>

          <div className="interview-input-group">
            <div className="left">
              <div className="section-heading">
                <div className="icon-box">
                  <BriefcaseBusiness size={18} />
                </div>
                <div>
                  <h2>Job Description</h2>
                  <p>Paste the target role requirements and responsibilities</p>
                </div>
              </div>

              <textarea
                value={jobDescription}
                maxLength={MAX_JOB_DESCRIPTION_CHARS}
                onChange={(e) => setJobDescription(e.target.value)}
                name="jobDescription"
                id="jobDescription"
                placeholder="Paste the job description here..."
              />
              <span className="char-counter" aria-live="off">
                {jobDescription.length.toLocaleString()} / {MAX_JOB_DESCRIPTION_CHARS.toLocaleString()}
              </span>
            </div>

            <div className="right">
              <div className="input-group">
                <div className="section-heading">
                  <div className="icon-box">
                    <Upload size={18} />
                  </div>
                  <div>
                    <h2>Resume PDF</h2>
                    <p>Parsed securely in memory (max 3 MB)</p>
                  </div>
                </div>

                <div
                  className={`upload-box ${resumeFile ? "has-file" : ""} ${
                    isDragging ? "is-dragging" : ""
                  }`}
                  onDragEnter={(event) => {
                    event.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragOver={(event) => {
                    event.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={(event) => {
                    event.preventDefault();
                    setIsDragging(false);
                  }}
                  onDrop={handleResumeDrop}
                >
                  {resumeFile ? (
                    <div className="selected-file" aria-live="polite">
                      <div className="selected-file-icon">
                        <FileText size={22} />
                      </div>
                      <div className="selected-file-info">
                        <strong>{resumeFile.name}</strong>
                        <span>{(resumeFile.size / (1024 * 1024)).toFixed(2)} MB · PDF</span>
                      </div>
                      <div className="file-actions">
                        <label
                          className="file-action"
                          htmlFor="resume"
                          title="Replace resume"
                          role="button"
                          tabIndex={0}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              resumeInputRef.current?.click();
                            }
                          }}
                        >
                          <RefreshCw size={14} />
                          <span>Replace</span>
                        </label>
                        <button
                          type="button"
                          className="file-action remove-file"
                          onClick={removeResume}
                          title="Remove resume"
                        >
                          <X size={15} />
                          <span>Remove</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <Upload size={28} />
                      <p>Drop your PDF resume here</p>
                      <span>PDF format · Max 3 MB</span>
                      <label
                        className="file-label"
                        htmlFor="resume"
                        role="button"
                        tabIndex={0}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            resumeInputRef.current?.click();
                          }
                        }}
                      >
                        Choose PDF File
                      </label>
                    </>
                  )}
                  <input
                    hidden
                    ref={resumeInputRef}
                    type="file"
                    name="resume"
                    id="resume"
                    accept=".pdf,application/pdf"
                    onChange={(event) => handleResumeChange(event.target.files?.[0])}
                  />
                </div>
              </div>

              <div className="input-group self-description">
                <div className="section-heading">
                  <div className="icon-box">
                    <UserRound size={18} />
                  </div>
                  <div>
                    <h2>Self Description</h2>
                    <p>Highlight your key skills, projects, and goals</p>
                  </div>
                </div>

                <textarea
                  value={selfDescription}
                  maxLength={MAX_SELF_DESCRIPTION_CHARS}
                  onChange={(e) => setSelfDescription(e.target.value)}
                  name="selfDescription"
                  id="selfDescription"
                  placeholder="Tell us about yourself, your skills, and experience..."
                />
                <span className="char-counter" aria-live="off">
                  {selfDescription.length.toLocaleString()} / {MAX_SELF_DESCRIPTION_CHARS.toLocaleString()}
                </span>
              </div>

              <button
                type="button"
                onClick={handleGenerateReport}
                className="button primary-button generate-button"
              >
                <WandSparkles size={18} />
                <span>Generate Interview Report</span>
              </button>
            </div>
          </div>
        </div>

        {error && (
          <div
            className="error-modal-backdrop"
            role="presentation"
            onClick={() => setError("")}
          >
            <div
              className="error-modal"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="error-modal-title"
              onClick={(event) => event.stopPropagation()}
            >
              <button
                type="button"
                className="error-modal-close"
                onClick={() => setError("")}
                aria-label="Close error message"
              >
                <X size={18} />
              </button>

              <div className="error-modal-icon">
                <X size={22} />
              </div>

              <h2 id="error-modal-title">Unable to Proceed</h2>
              <p>{error}</p>

              <button
                type="button"
                className="button primary-button error-modal-button"
                onClick={() => setError("")}
              >
                Okay
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export default Home;
