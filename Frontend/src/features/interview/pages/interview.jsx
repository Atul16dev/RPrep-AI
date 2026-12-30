import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router";
import styles from "../style/interview.module.scss";
import LoadingScreen from "../../../components/LoadingScreen";
import AppHeader from "../../../components/AppHeader";
import ScoreHologram3D from "../../../components/three/ScoreHologram3D";
import VoiceOrb3D from "../../../components/three/VoiceOrb3D";
import { useToast } from "../../../components/toast.context.js";
import {
  getInterviewReportById,
  practiceMockQuestion,
  updateReportProgress,
} from "../services/interview.api";
import {
  computePreparationProgress,
  findPracticeAttempt,
  formatExperienceLabel,
  formatFocusLabel,
  makeTaskKey,
  scoreBand,
} from "../utils/reportUtils";
import {
  ArrowLeft,
  Download,
  Briefcase,
  CalendarDays,
  Clock,
  Hash,
  Bot,
  Code2,
  Users,
  Target,
  BookOpen,
  Cloud,
  Database,
  ChevronDown,
  ChevronUp,
  Sparkles,
  Info,
  Sun,
  Moon,
  X,
  Copy,
  Check,
  ChevronsUpDown,
  FileCheck2,
  Mic,
  MicOff,
  MessageSquareCode,
  Send,
  Eye,
  EyeOff,
} from "lucide-react";

const MATCH_LABEL = { good: "Strong Match", mid: "Good Match", low: "Needs Review" };
const SEVERITY_TO_BAND = { low: "good", medium: "mid", high: "low" };
const SEVERITY_TO_SEGMENTS = { low: 1, medium: 2, high: 3 };

function gapHint(severity) {
  if (severity === "high") return "Priority area — address this before your next round.";
  if (severity === "medium") return "Worth focused practice ahead of your next interview.";
  return "Minor gap — a quick refresher should close it.";
}

function focusIcon(focus) {
  const f = focus.toLowerCase();
  if (f.includes("cloud") || f.includes("deploy")) return Cloud;
  if (f.includes("database") || f.includes("sql") || f.includes("query")) return Database;
  return BookOpen;
}

function formatDate(iso) {
  return new Date(iso).toLocaleDateString("en-US", { day: "2-digit", month: "short", year: "numeric" });
}

function formatTime(iso) {
  return new Date(iso).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });
}

function ScoreDial({ score }) {
  const clampedScore = Math.min(100, Math.max(0, Number(score) || 0));
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - clampedScore / 100);
  const band = scoreBand(clampedScore);

  return (
    <div className={styles.dial}>
      <ScoreHologram3D band={band} score={clampedScore} className={styles.dialHologram} />
      <svg
        viewBox="0 0 140 140"
        className={styles.dialSvg}
        role="img"
        aria-label={`Match score ${clampedScore} out of 100`}
      >
        <defs>
          <linearGradient id="scoreGradient" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--score-gradient-start)" />
            <stop offset="55%" stopColor="var(--score-gradient-mid)" />
            <stop offset="100%" stopColor="var(--score-gradient-end)" />
          </linearGradient>
        </defs>
        <circle cx="70" cy="70" r={radius} className={styles.dialTrack} fill="none" strokeWidth="10" />
        <circle
          cx="70"
          cy="70"
          r={radius}
          fill="none"
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          stroke="url(#scoreGradient)"
          transform="rotate(-90 70 70)"
        />
      </svg>
      <div className={styles.dialLabel} aria-hidden="true">
        <span className={styles.dialScore}>{clampedScore}</span>
        <span className={styles.dialMax}>/100</span>
      </div>
      <span className={`${styles.matchBadge} ${styles[band]}`}>
        <Sparkles size={12} />
        {MATCH_LABEL[band]}
      </span>
    </div>
  );
}

function QuestionCard({ index, data, type, reportId, practiceAttempt, onPracticeSaved }) {
  const { showToast } = useToast();
  const [copied, setCopied] = useState(false);
  const [practiceOpen, setPracticeOpen] = useState(false);
  const [showSampleAnswer, setShowSampleAnswer] = useState(false);
  const [draftAnswer, setDraftAnswer] = useState(practiceAttempt?.userAnswer || "");
  const [evaluating, setEvaluating] = useState(false);
  const [practiceError, setPracticeError] = useState("");
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef(null);
  const lastSyncedAnswerRef = useRef(practiceAttempt?.userAnswer || "");

  const SpeechRecognition =
    typeof window !== "undefined"
      ? window.SpeechRecognition || window.webkitSpeechRecognition
      : null;

  useEffect(() => {
    if (
      practiceAttempt?.userAnswer &&
      practiceAttempt.userAnswer !== lastSyncedAnswerRef.current
    ) {
      lastSyncedAnswerRef.current = practiceAttempt.userAnswer;
      setDraftAnswer(practiceAttempt.userAnswer);
    }
  }, [practiceAttempt?.userAnswer]);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // Ignore speech stop error on unmount.
        }
      }
    };
  }, []);

  const handleCopyAnswer = async () => {
    try {
      await navigator.clipboard.writeText(`Q: ${data.question}\nA: ${data.answer}`);
      setCopied(true);
      showToast("Question & sample answer copied", { type: "success" });
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API may be blocked in insecure contexts.
    }
  };

  const togglePracticeDrawer = () => {
    const nextOpen = !practiceOpen;
    setPracticeOpen(nextOpen);
    setPracticeError("");
    if (!nextOpen && isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
    }
  };

  const toggleVoiceInput = () => {
    if (!SpeechRecognition) return;
    setPracticeError("");

    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.lang = "en-US";

    recognition.onresult = (event) => {
      let transcript = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        transcript += `${event.results[i][0].transcript} `;
      }
      if (transcript.trim()) {
        setDraftAnswer((prev) => `${prev ? `${prev.trim()} ` : ""}${transcript.trim()}`);
      }
    };

    recognition.onerror = () => {
      setIsListening(false);
      setPracticeError("Voice capture unavailable or permission denied. You can type your answer.");
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
      setIsListening(true);
    } catch {
      setIsListening(false);
      setPracticeError("Unable to start voice recognition.");
    }
  };

  const handleEvaluatePractice = async () => {
    const trimmed = draftAnswer.trim();
    if (trimmed.length < 10) {
      setPracticeError("Please enter or speak at least 10 characters before evaluating.");
      return;
    }

    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
    }

    setPracticeError("");
    setEvaluating(true);
    try {
      const result = await practiceMockQuestion(reportId, {
        questionType: type,
        questionIndex: index,
        userAnswer: trimmed,
      });
      if (Array.isArray(result?.practiceAttempts)) {
        onPracticeSaved(result.practiceAttempts);
        showToast("AI Coach evaluation saved", { type: "success" });
      }
    } catch (error) {
      setPracticeError(
        error.response?.data?.message || "Unable to evaluate your answer right now."
      );
    } finally {
      setEvaluating(false);
    }
  };

  const rubricEntries = practiceAttempt?.scores
    ? [
        { key: "Clarity", value: practiceAttempt.scores.clarity },
        { key: "Depth", value: practiceAttempt.scores.depth },
        { key: "Accuracy", value: practiceAttempt.scores.accuracy },
        { key: type === "behavioral" ? "STAR Flow" : "Structure", value: practiceAttempt.scores.structure },
      ]
    : [];

  return (
    <div className={styles.qCard}>
      <div className={styles.qCardHead}>
        <span className={styles.qNum}>{String(index + 1).padStart(2, "0")}</span>
        <p className={styles.qText}>{data.question}</p>
        <div className={styles.qCardActions}>
          {practiceAttempt && (
            <span
              className={`${styles.summaryChip} ${styles[scoreBand(practiceAttempt.overallScore)]}`}
              title="Latest mock practice score"
            >
              {practiceAttempt.overallScore}%
            </span>
          )}
          <button
            type="button"
            className={styles.copyBtn}
            onClick={handleCopyAnswer}
            aria-label={`Copy question ${index + 1} and answer`}
            title="Copy Q&A"
          >
            {copied ? <Check size={13} /> : <Copy size={13} />}
            <span>{copied ? "Copied" : "Copy"}</span>
          </button>
        </div>
      </div>
      <div className={styles.qMeta}>
        {type === "technical" && data.topic && <span className={styles.topicTag}>{data.topic}</span>}
        {type === "technical" && data.difficulty && (
          <span className={`${styles.difficultyTag} ${styles[data.difficulty]}`}>
            {data.difficulty[0].toUpperCase() + data.difficulty.slice(1)}
          </span>
        )}
        {type === "behavioral" && data.category && <span className={styles.topicTag}>{data.category}</span>}
      </div>
      {data.reason && <p className={styles.qReason}>{data.reason}</p>}
      <p className={styles.qLabel}>
        <span className={styles.qLabelKey}>What was evaluated: </span>
        {data.intention}
      </p>

      <div className={styles.qChoiceBar}>
        <button
          type="button"
          className={`${styles.choiceBtn} ${styles.choicePrimary} ${practiceOpen ? styles.choiceActive : ""}`}
          onClick={togglePracticeDrawer}
          aria-expanded={practiceOpen}
        >
          <MessageSquareCode size={14} />
          <span>
            {practiceOpen
              ? "Close Practice"
              : practiceAttempt
                ? `Practice Again (${practiceAttempt.overallScore}%)`
                : "Practice Answer"}
          </span>
        </button>

        <button
          type="button"
          className={`${styles.choiceBtn} ${styles.choiceSecondary} ${showSampleAnswer ? styles.choiceRevealed : ""}`}
          onClick={() => setShowSampleAnswer((prev) => !prev)}
          aria-expanded={showSampleAnswer}
        >
          {showSampleAnswer ? <EyeOff size={14} /> : <Eye size={14} />}
          <span>{showSampleAnswer ? "Hide Sample Answer" : "View Sample Answer"}</span>
        </button>
      </div>

      {showSampleAnswer && (
        <div className={styles.sampleAnswerBox}>
          <span className={styles.qLabelKeyGood}>Sample Strong Answer</span>
          <p className={styles.sampleAnswerText}>{data.answer}</p>
        </div>
      )}

      {practiceOpen && (
        <div className={styles.practiceDrawer}>
          <div className={styles.practiceDrawerHead}>
            <strong>Interactive Mock Practice</strong>
            <div className={styles.practiceTools}>
              {SpeechRecognition && (
                <button
                  type="button"
                  className={`${styles.voiceBtn} ${isListening ? styles.voiceActive : ""}`}
                  onClick={toggleVoiceInput}
                  disabled={evaluating}
                >
                  {isListening ? <MicOff size={13} /> : <Mic size={13} />}
                  <span>{isListening ? "Stop Mic" : "Speak Answer"}</span>
                </button>
              )}
            </div>
          </div>

          {isListening && (
            <div className={styles.voiceOrbStrip} role="status" aria-live="polite">
              <VoiceOrb3D active={isListening} className={styles.voiceOrbCanvas} />
              <div className={styles.voiceOrbCopy}>
                <strong>AI Voice Capture Active</strong>
                <span>Speak naturally — transcription appends automatically</span>
              </div>
            </div>
          )}

          <textarea
            className={styles.practiceTextarea}
            rows={4}
            maxLength={5000}
            value={draftAnswer}
            onChange={(e) => setDraftAnswer(e.target.value)}
            placeholder={
              type === "behavioral"
                ? "Structure your story using Situation, Task, Action, and measurable Result..."
                : "Explain the concept, tradeoffs, edge cases, and concrete examples from your work..."
            }
          />

          {practiceError && (
            <p className={styles.practiceError} role="alert">
              {practiceError}
            </p>
          )}

          <div className={styles.practiceFooter}>
            <span className={styles.practiceCount}>{draftAnswer.length} / 5,000</span>
            <button
              type="button"
              className={styles.evaluateBtn}
              onClick={handleEvaluatePractice}
              disabled={evaluating}
            >
              <Send size={13} />
              <span>
                {evaluating
                  ? "Evaluating..."
                  : practiceAttempt
                    ? "Re-Evaluate Answer"
                    : "Evaluate with AI Coach"}
              </span>
            </button>
          </div>

          {practiceAttempt && (
            <div className={styles.evalCard}>
              <div className={styles.evalHeader}>
                <span className={styles.evalTitle}>AI Coach Rubric Evaluation</span>
                <span
                  className={`${styles.summaryChip} ${styles[scoreBand(practiceAttempt.overallScore)]}`}
                >
                  {practiceAttempt.overallScore} / 100
                </span>
              </div>

              {rubricEntries.length > 0 && (
                <div className={styles.rubricGrid}>
                  {rubricEntries.map((item) => (
                    <div key={item.key} className={styles.rubricItem}>
                      <div className={styles.rubricTop}>
                        <span>{item.key}</span>
                        <strong>{item.value}/10</strong>
                      </div>
                      <div className={styles.rubricBar}>
                        <div style={{ width: `${Math.min(100, (item.value || 0) * 10)}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <p className={styles.evalSummary}>{practiceAttempt.modelFeedback}</p>

              <div className={styles.evalColumns}>
                {practiceAttempt.strengths?.length > 0 && (
                  <div className={styles.evalListBlock}>
                    <strong>Strengths</strong>
                    <ul>
                      {practiceAttempt.strengths.map((s, si) => (
                        <li key={si}>{s}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {practiceAttempt.improvements?.length > 0 && (
                  <div className={styles.evalListBlock}>
                    <strong>Next Improvements</strong>
                    <ul>
                      {practiceAttempt.improvements.map((imp, ii) => (
                        <li key={ii}>{imp}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {practiceAttempt.followUpQuestions?.length > 0 && (
                <div className={styles.followUpBox}>
                  <strong>Likely Follow-Up Probing Questions</strong>
                  <ul>
                    {practiceAttempt.followUpQuestions.map((fq, fi) => (
                      <li key={fi}>{fq}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function AtsBulletCard({ item, index, highlighted = false, cardRef }) {
  const { showToast } = useToast();
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(item.improved);
      setCopied(true);
      showToast("ATS bullet rewrite copied", { type: "success" });
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures.
    }
  };

  return (
    <div
      ref={cardRef}
      className={`${styles.bulletCard} ${highlighted ? styles.bulletCardHighlighted : ""}`}
    >
      <div className={styles.bulletHead}>
        <span>Bullet Upgrade #{index + 1}</span>
        <button type="button" className={styles.copyBtn} onClick={handleCopy}>
          {copied ? <Check size={13} /> : <Copy size={13} />}
          <span>{copied ? "Copied" : "Copy Rewrite"}</span>
        </button>
      </div>
      <div className={styles.bulletCompare}>
        <div className={styles.bulletBefore}>
          <span>Original</span>
          <p>{item.original}</p>
        </div>
        <div className={styles.bulletAfter}>
          <span>ATS-Improved</span>
          <p>{item.improved}</p>
        </div>
      </div>
      <p className={styles.bulletReason}>{item.reason}</p>
    </div>
  );
}

function AccordionSection({ id, title, badge, icon, iconClass, isOpen, onToggle, children }) {
  const Icon = icon;
  const panelId = `${id}-content`;

  return (
    <section className={`${styles.panel} ${isOpen ? styles.panelOpen : ""}`}>
      <button
        type="button"
        className={styles.panelHead}
        onClick={onToggle}
        aria-expanded={isOpen}
        aria-controls={panelId}
      >
        <span className={`${styles.iconChip} ${styles[iconClass]}`}>
          <Icon size={16} />
        </span>
        <span className={styles.panelTitle}>{title}</span>
        {badge && <span className={styles.panelBadge}>{badge}</span>}
        {isOpen ? (
          <ChevronUp size={18} className={styles.panelChevron} />
        ) : (
          <ChevronDown size={18} className={styles.panelChevron} />
        )}
      </button>
      <div id={panelId} className={styles.panelContent} aria-hidden={!isOpen}>
        <div className={styles.panelContentInner}>{children}</div>
      </div>
    </section>
  );
}

function paintPdfBackground(pdf, colors) {
  pdf.setFillColor(...colors.background);
  pdf.rect(0, 0, pdf.internal.pageSize.getWidth(), pdf.internal.pageSize.getHeight(), "F");
}

function ensurePdfSpace(pdf, currentY, neededHeight, colors) {
  const pageHeight = pdf.internal.pageSize.getHeight();
  if (currentY + neededHeight > pageHeight - 20) {
    pdf.addPage();
    paintPdfBackground(pdf, colors);
    return 20;
  }
  return currentY;
}

function renderPdfSectionTable(pdf, autoTable, { title, startY, head, body, columnStyles, fontSize = 9, colors }) {
  let y = ensurePdfSpace(pdf, startY, 26, colors);

  pdf.setTextColor(...colors.text);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(15);
  pdf.text(title, 14, y);

  const pagesBefore = pdf.getNumberOfPages();
  autoTable(pdf, {
    startY: y + 6,
    head,
    body,
    styles: {
      fontSize,
      cellPadding: 4,
      font: "helvetica",
      overflow: "linebreak",
      textColor: colors.text,
      fillColor: colors.tableFill,
      lineColor: colors.line,
      lineWidth: 0.2,
    },
    bodyStyles: {
      textColor: colors.text,
      fillColor: colors.tableFill,
    },
    alternateRowStyles: {
      textColor: colors.text,
      fillColor: colors.tableFill,
    },
    headStyles: {
      fillColor: colors.head,
      textColor: colors.headText,
      fontStyle: "bold",
      cellPadding: 4,
    },
    columnStyles,
    willDrawPage: ({ doc }) => {
      if (doc.internal.getCurrentPageInfo().pageNumber > pagesBefore) {
        paintPdfBackground(pdf, colors);
      }
    },
  });

  return pdf.lastAutoTable.finalY + 15;
}

export default function InterviewReport() {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [report, setReport] = useState(null);
  const [selectedAtsKeyword, setSelectedAtsKeyword] = useState(null);
  const atsBulletRefs = useRef([]);
  const [loading, setLoading] = useState(true);
  const [reportError, setReportError] = useState("");
  const [openSections, setOpenSections] = useState({
    technical: true,
    behavioral: false,
    ats: false,
    skills: false,
    roadmap: false,
  });
  const [downloadModalOpen, setDownloadModalOpen] = useState(false);
  const [downloadError, setDownloadError] = useState("");
  const [isDownloading, setIsDownloading] = useState(false);
  const [completedTasks, setCompletedTasks] = useState([]);
  const [progressError, setProgressError] = useState("");

  useEffect(() => {
    if (!downloadModalOpen) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === "Escape" && !isDownloading) {
        setDownloadModalOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [downloadModalOpen, isDownloading]);

  const allSectionKeys = report?.atsAnalysis
    ? ["technical", "behavioral", "ats", "skills", "roadmap"]
    : ["technical", "behavioral", "skills", "roadmap"];
  const allOpen = allSectionKeys.every((key) => Boolean(openSections[key]));

  function toggleAllSections() {
    const nextValue = !allOpen;
    setOpenSections({
      technical: nextValue,
      behavioral: nextValue,
      ats: nextValue,
      skills: nextValue,
      roadmap: nextValue,
    });
  }

  function toggleSection(section) {
    setOpenSections((current) => ({ ...current, [section]: !current[section] }));
  }

  async function toggleTaskCompletion(taskKey) {
    if (!report?._id) return;
    setProgressError("");
    const previous = completedTasks;
    const next = previous.includes(taskKey)
      ? previous.filter((item) => item !== taskKey)
      : [...previous, taskKey];

    setCompletedTasks(next);

    try {
      const response = await updateReportProgress(report._id, next);
      if (Array.isArray(response?.completedTasks)) {
        setCompletedTasks(response.completedTasks);
      }
    } catch {
      setCompletedTasks(previous);
      setProgressError("Unable to save progress right now.");
    }
  }

  function handleBack() {
    const fallbackPath = location.state?.from === "history" ? "/history" : "/dashboard";
    navigate(fallbackPath);
  }

  async function downloadReport(style) {
    if (isDownloading || !report) return;

    let jsPDF;
    let autoTable;

    setIsDownloading(true);

    try {
      [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
        import("jspdf"),
        import("jspdf-autotable"),
      ]);
      setDownloadError("");
    } catch (error) {
      console.error("Unable to load PDF export tools:", error);
      setDownloadError("PDF export is temporarily unavailable. Please try again.");
      setIsDownloading(false);
      return;
    }

    try {
      const pdf = new jsPDF();
      const pageWidth = pdf.internal.pageSize.getWidth();
      const isDark = style === "dark";
      const colors = isDark
        ? {
            background: [15, 23, 42],
            text: [226, 232, 240],
            brand: [56, 189, 248],
            tableFill: [30, 41, 59],
            head: [14, 116, 144],
            headText: [255, 255, 255],
            line: [71, 85, 105],
          }
        : {
            background: [255, 255, 255],
            text: [0, 0, 0],
            brand: [25, 45, 70],
            tableFill: [255, 255, 255],
            head: [25, 45, 70],
            headText: [255, 255, 255],
            line: [200, 200, 200],
          };

      paintPdfBackground(pdf, colors);

      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(16);
      pdf.setTextColor(...colors.brand);
      pdf.text("RPrep AI", 14, 14);

      pdf.setFontSize(20);
      pdf.setTextColor(...colors.text);
      pdf.text("AI Interview Report", 14, 28);

      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(11);
      pdf.setTextColor(...colors.text);
      pdf.text(`Candidate: ${report.candidateName}`, 14, 40);
      pdf.text(`Position: ${report.position}`, 14, 48);
      pdf.text(`Match Score: ${report.matchScore}%`, 14, 56);
      pdf.text(`Date: ${formatDate(report.createdAt)}`, 14, 64);

      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(15);
      pdf.setTextColor(...colors.text);
      pdf.text("Interviewer Feedback", 14, 78);

      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(10.5);
      const feedbackLines = pdf.splitTextToSize(
        report.interviewerFeedback || "No feedback available",
        pageWidth - 28
      );

      let currentY = 86;
      for (const line of feedbackLines) {
        currentY = ensurePdfSpace(pdf, currentY, 6, colors);
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(10.5);
        pdf.setTextColor(...colors.text);
        pdf.text(line, 14, currentY);
        currentY += 5;
      }

      currentY += 10;

      currentY = renderPdfSectionTable(pdf, autoTable, {
        title: "Technical Questions",
        startY: currentY,
        head: [["Question", "Topic", "Difficulty", "Answer"]],
        body: (report.technicalQuestions || []).map((item) => [
          item.question,
          item.topic,
          item.difficulty,
          item.answer,
        ]),
        columnStyles: {
          0: { cellWidth: 58 },
          1: { cellWidth: 28 },
          2: { cellWidth: 24 },
          3: { cellWidth: "auto" },
        },
        colors,
      });

      currentY = renderPdfSectionTable(pdf, autoTable, {
        title: "Behavioral Questions",
        startY: currentY,
        head: [["Question", "Category", "Answer"]],
        body: (report.behavioralQuestions || []).map((item) => [
          item.question,
          item.category,
          item.answer,
        ]),
        columnStyles: {
          0: { cellWidth: 60 },
          1: { cellWidth: 30 },
          2: { cellWidth: "auto" },
        },
        colors,
      });

      currentY = renderPdfSectionTable(pdf, autoTable, {
        title: "Skill Gaps",
        startY: currentY,
        head: [["Skill", "Severity"]],
        body: (report.skillGaps || []).map((item) => [item.skill, item.severity]),
        fontSize: 10,
        columnStyles: {
          0: { cellWidth: 125 },
          1: { cellWidth: "auto" },
        },
        colors,
      });

      currentY = renderPdfSectionTable(pdf, autoTable, {
        title: "Preparation Plan",
        startY: currentY,
        head: [["Phase", "Focus", "Tasks"]],
        body: (report.preparationPlan || []).map((item) => [
          `Phase ${item.day}`,
          item.focus,
          (item.tasks || []).join(", "),
        ]),
        columnStyles: {
          0: { cellWidth: 28 },
          1: { cellWidth: 43 },
          2: { cellWidth: "auto" },
        },
        colors,
      });

      if (report.atsAnalysis?.bulletRewrites?.length) {
        renderPdfSectionTable(pdf, autoTable, {
          title: `ATS Resume Check (${Math.round(report.atsAnalysis.atsScore || 0)}%)`,
          startY: currentY,
          head: [["Original", "Improved Bullet", "Why"]],
          body: report.atsAnalysis.bulletRewrites.map((item) => [
            item.original,
            item.improved,
            item.reason,
          ]),
          columnStyles: {
            0: { cellWidth: 50 },
            1: { cellWidth: 72 },
            2: { cellWidth: "auto" },
          },
          colors,
        });
      }

      const safeName =
        report.candidateName?.replace(/[^a-z0-9]/gi, "-").toLowerCase() || "candidate";

      pdf.save(`${safeName}-interview-report-${style}.pdf`);
      setDownloadModalOpen(false);
      showToast(`Exported ${style === "dark" ? "Dark" : "Light"} PDF report`, { type: "success" });
    } catch (error) {
      console.error("Failed to generate PDF:", error);
      setDownloadError("Unable to generate PDF. Please try again.");
    } finally {
      setIsDownloading(false);
    }
  }

  useEffect(() => {
    let cancelled = false;

    async function fetchReport() {
      setLoading(true);
      setReportError("");
      try {
        const data = await getInterviewReportById(id);
        if (!cancelled) {
          setReport(data.interviewReport);
          setCompletedTasks(
            Array.isArray(data.interviewReport?.completedTasks)
              ? data.interviewReport.completedTasks
              : []
          );
        }
      } catch (error) {
        console.error("Unable to load interview report:", error);
        if (!cancelled) {
          setReport(null);
          setReportError(error.response?.data?.message || "No report found for this interview.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    fetchReport();
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (loading) return <LoadingScreen message="Preparing your interview report" />;

  if (!report) {
    return (
      <div className={styles.shell}>
        <AppHeader />
        <div className={styles.state}>
          <p>{reportError || "No report found for this interview."}</p>
          <button type="button" className={styles.backBtn} onClick={handleBack}>
            <ArrowLeft size={16} />
            Back
          </button>
        </div>
      </div>
    );
  }

  const technicalQuestions = Array.isArray(report.technicalQuestions) ? report.technicalQuestions : [];
  const behavioralQuestions = Array.isArray(report.behavioralQuestions) ? report.behavioralQuestions : [];
  const skillGaps = Array.isArray(report.skillGaps) ? report.skillGaps : [];
  const preparationPlan = Array.isArray(report.preparationPlan) ? report.preparationPlan : [];
  const practiceAttempts = Array.isArray(report.practiceAttempts) ? report.practiceAttempts : [];
  const atsAnalysis = report.atsAnalysis || null;
  const planProgress = computePreparationProgress(preparationPlan, completedTasks);
  const totalQuestionsCount = technicalQuestions.length + behavioralQuestions.length;

  const handlePracticeSaved = (updatedAttempts) => {
    setReport((prev) => (prev ? { ...prev, practiceAttempts: updatedAttempts } : prev));
  };

  const handleSelectAtsKeyword = (kw, fallbackMessage) => {
    const nextKw = selectedAtsKeyword === kw ? null : kw;
    setSelectedAtsKeyword(nextKw);
    if (!nextKw || !atsAnalysis?.bulletRewrites?.length) return;

    const needle = nextKw.toLowerCase();
    const matchIdx = atsAnalysis.bulletRewrites.findIndex((b) =>
      `${b.original} ${b.improved} ${b.reason}`.toLowerCase().includes(needle)
    );
    if (matchIdx >= 0) {
      atsBulletRefs.current[matchIdx]?.scrollIntoView?.({
        behavior: "smooth",
        block: "nearest",
      });
    } else {
      showToast(fallbackMessage, { type: "info" });
    }
  };

  const difficultyCounts = technicalQuestions.reduce(
    (acc, q) => {
      if (q.difficulty && acc[q.difficulty] !== undefined) acc[q.difficulty] += 1;
      return acc;
    },
    { easy: 0, medium: 0, hard: 0 }
  );

  const severityCounts = skillGaps.reduce(
    (acc, g) => {
      if (g.severity && acc[g.severity] !== undefined) acc[g.severity] += 1;
      return acc;
    },
    { high: 0, medium: 0, low: 0 }
  );

  return (
    <div className={styles.shell}>
      <AppHeader />

      <div className={styles.page}>
        <div className={styles.actionBar}>
          <button type="button" className={styles.backBtn} onClick={handleBack}>
            <ArrowLeft size={15} />
            {location.state?.from === "history" ? "Back to History" : "Back to Workspace"}
          </button>

          <div className={styles.actionGroup}>
            <button type="button" className={styles.expandAllBtn} onClick={toggleAllSections}>
              <ChevronsUpDown size={15} />
              {allOpen ? "Collapse all" : "Expand all"}
            </button>
            <button
              type="button"
              className={styles.downloadBtn}
              onClick={() => {
                setDownloadError("");
                setDownloadModalOpen(true);
              }}
            >
              <Download size={15} />
              Download PDF
            </button>
          </div>
        </div>

        {downloadModalOpen && (
          <div
            className={styles.downloadOverlay}
            role="presentation"
            onClick={() => {
              if (!isDownloading) setDownloadModalOpen(false);
            }}
          >
            <section
              className={styles.downloadModal}
              role="dialog"
              aria-modal="true"
              aria-labelledby="download-report-title"
              onClick={(event) => event.stopPropagation()}
            >
              <button
                type="button"
                className={styles.modalClose}
                onClick={() => setDownloadModalOpen(false)}
                disabled={isDownloading}
                aria-label="Close download options"
              >
                <X size={18} />
              </button>
              <span className={styles.modalEyebrow}>Export PDF</span>
              <h2 id="download-report-title">Choose your report theme</h2>
              {downloadError && <p role="alert">{downloadError}</p>}
              <div className={styles.reportStyleGrid}>
                <button
                  type="button"
                  className={`${styles.reportStyleCard} ${styles.lightStyle}`}
                  disabled={isDownloading}
                  onClick={() => downloadReport("light")}
                >
                  <Sun size={22} />
                  <strong>{isDownloading ? "Generating..." : "Light PDF"}</strong>
                  <span>Print-friendly white theme</span>
                </button>
                <button
                  type="button"
                  className={`${styles.reportStyleCard} ${styles.darkStyle}`}
                  disabled={isDownloading}
                  onClick={() => downloadReport("dark")}
                >
                  <Moon size={22} />
                  <strong>{isDownloading ? "Generating..." : "Dark PDF"}</strong>
                  <span>High-contrast slate theme</span>
                </button>
              </div>
              <button
                type="button"
                className={styles.modalCancel}
                disabled={isDownloading}
                onClick={() => setDownloadModalOpen(false)}
              >
                Cancel
              </button>
            </section>
          </div>
        )}

        <section className={styles.hero}>
          <div className={styles.heroInfo}>
            <span className={styles.eyebrow}>AI Interview Preparation Report</span>
            <h1 className={styles.candidateName}>{report.candidateName}</h1>
            <p className={styles.positionLine}>
              <Briefcase size={15} />
              {report.position}
            </p>
            <div className={styles.metaRow}>
              <span>
                <CalendarDays size={13} />
                {formatDate(report.createdAt)}
              </span>
              <span className={styles.metaDot}>·</span>
              <span>
                <Clock size={13} />
                {formatTime(report.createdAt)}
              </span>
              <span className={styles.metaDot}>·</span>
              <span>
                <Hash size={13} />
                {report._id}
              </span>
            </div>
            <div className={styles.kpiStrip}>
              <span className={styles.kpiPill}>{technicalQuestions.length} Technical Qs</span>
              <span className={styles.kpiPill}>{behavioralQuestions.length} Behavioral Qs</span>
              {atsAnalysis && (
                <span className={styles.kpiPill}>{Math.round(atsAnalysis.atsScore || 0)}% ATS Fit</span>
              )}
              <span className={styles.kpiPill}>
                {practiceAttempts.length}/{totalQuestionsCount} Practiced
              </span>
              <span className={styles.kpiPill}>{planProgress.percentage}% Plan Complete</span>
              {report.experienceLevel && (
                <span className={styles.kpiPill}>
                  {formatExperienceLabel(report.experienceLevel)}
                </span>
              )}
              {report.focusMode && (
                <span className={styles.kpiPill}>{formatFocusLabel(report.focusMode)}</span>
              )}
            </div>
          </div>

          <div className={styles.scoreCard}>
            <span className={styles.scoreLabel}>Overall Match Score</span>
            <ScoreDial score={report.matchScore} />
          </div>
        </section>

        <section className={styles.feedbackPanel}>
          <div className={styles.botIcon}>
            <Bot size={20} />
          </div>
          <div className={styles.feedbackBody}>
            <h2 className={styles.feedbackTitle}>AI Interviewer Feedback</h2>
            <p className={styles.feedbackText}>{report.interviewerFeedback}</p>
          </div>
        </section>

        <div className={styles.sectionStack}>
          <AccordionSection
            id="technical-questions"
            title="Technical Questions"
            badge={`${technicalQuestions.length}`}
            icon={Code2}
            iconClass="chipBlue"
            isOpen={openSections.technical}
            onToggle={() => toggleSection("technical")}
          >
            <div className={styles.summaryStrip} aria-label="Technical question difficulty breakdown">
              <span className={`${styles.summaryChip} ${styles.good}`}>
                Easy: {difficultyCounts.easy}
              </span>
              <span className={`${styles.summaryChip} ${styles.mid}`}>
                Medium: {difficultyCounts.medium}
              </span>
              <span className={`${styles.summaryChip} ${styles.low}`}>
                Hard: {difficultyCounts.hard}
              </span>
            </div>
            <div className={styles.qStack}>
              {technicalQuestions.map((q, i) => (
                <QuestionCard
                  key={`${q.question}-${i}`}
                  index={i}
                  data={q}
                  type="technical"
                  reportId={report._id}
                  practiceAttempt={findPracticeAttempt(practiceAttempts, "technical", i)}
                  onPracticeSaved={handlePracticeSaved}
                />
              ))}
            </div>
          </AccordionSection>

          <AccordionSection
            id="behavioral-questions"
            title="Behavioral Questions"
            badge={`${behavioralQuestions.length}`}
            icon={Users}
            iconClass="chipPurple"
            isOpen={openSections.behavioral}
            onToggle={() => toggleSection("behavioral")}
          >
            <div className={styles.qStack}>
              {behavioralQuestions.map((q, i) => (
                <QuestionCard
                  key={`${q.question}-${i}`}
                  index={i}
                  data={q}
                  type="behavioral"
                  reportId={report._id}
                  practiceAttempt={findPracticeAttempt(practiceAttempts, "behavioral", i)}
                  onPracticeSaved={handlePracticeSaved}
                />
              ))}
            </div>
          </AccordionSection>

          {atsAnalysis && (
            <AccordionSection
              id="ats-analysis"
              title="ATS Resume Check & Bullet Rewrites"
              badge={`${Math.round(atsAnalysis.atsScore || 0)}% ATS`}
              icon={FileCheck2}
              iconClass="chipGreen"
              isOpen={openSections.ats}
              onToggle={() => toggleSection("ats")}
            >
              <div className={styles.atsOverview}>
                <div className={styles.atsScoreHead}>
                  <span>ATS Resume Alignment Score</span>
                  <strong>{Math.round(atsAnalysis.atsScore || 0)} / 100</strong>
                </div>
                <div className={styles.progressBarTrack}>
                  <div
                    className={styles.progressBarFill}
                    style={{
                      width: `${Math.min(100, Math.max(0, Number(atsAnalysis.atsScore) || 0))}%`,
                    }}
                  />
                </div>
              </div>

              <div className={styles.atsKeywordGrid}>
                <div className={styles.atsKeywordPanel}>
                  <h3>Matched Keywords ({atsAnalysis.matchedKeywords?.length || 0})</h3>
                  <div className={styles.keywordChipList}>
                    {atsAnalysis.matchedKeywords?.length > 0 ? (
                      atsAnalysis.matchedKeywords.map((kw, idx) => {
                        const isActive = selectedAtsKeyword === kw;
                        return (
                          <button
                            key={`${kw}-${idx}`}
                            type="button"
                            onClick={() =>
                              handleSelectAtsKeyword(kw, `"${kw}" matched in resume text`)
                            }
                            className={`${styles.summaryChip} ${styles.summaryChipBtn} ${styles.good} ${
                              isActive ? styles.keywordActive : ""
                            }`}
                            aria-pressed={isActive}
                            title={`Click to highlight bullet rewrites mentioning ${kw}`}
                          >
                            {kw}
                          </button>
                        );
                      })
                    ) : (
                      <span className={styles.emptyMeta}>No exact keyword matches captured.</span>
                    )}
                  </div>
                </div>

                <div className={styles.atsKeywordPanel}>
                  <h3>Missing High-Signal Keywords ({atsAnalysis.missingKeywords?.length || 0})</h3>
                  <div className={styles.keywordChipList}>
                    {atsAnalysis.missingKeywords?.length > 0 ? (
                      atsAnalysis.missingKeywords.map((kw, idx) => {
                        const isActive = selectedAtsKeyword === kw;
                        return (
                          <button
                            key={`${kw}-${idx}`}
                            type="button"
                            onClick={() =>
                              handleSelectAtsKeyword(kw, `Consider weaving "${kw}" into a bullet above`)
                            }
                            className={`${styles.summaryChip} ${styles.summaryChipBtn} ${styles.low} ${
                              isActive ? styles.keywordActive : ""
                            }`}
                            aria-pressed={isActive}
                            title={`Click to locate bullet rewrites for ${kw}`}
                          >
                            {kw}
                          </button>
                        );
                      })
                    ) : (
                      <span className={styles.emptyMeta}>Strong keyword coverage — no critical omissions.</span>
                    )}
                  </div>
                </div>
              </div>

              {selectedAtsKeyword && (
                <div className={styles.atsFilterBar}>
                  <span>
                    Highlighting bullets mentioning <strong>{selectedAtsKeyword}</strong>
                  </span>
                  <button
                    type="button"
                    className={styles.clearKeywordBtn}
                    onClick={() => setSelectedAtsKeyword(null)}
                  >
                    Clear focus
                  </button>
                </div>
              )}

              {atsAnalysis.bulletRewrites?.length > 0 && (
                <div className={styles.bulletList}>
                  {atsAnalysis.bulletRewrites.map((item, idx) => {
                    const needle = selectedAtsKeyword?.toLowerCase() || "";
                    const isHighlighted = Boolean(
                      needle &&
                        `${item.original} ${item.improved} ${item.reason}`
                          .toLowerCase()
                          .includes(needle)
                    );
                    return (
                      <AtsBulletCard
                        key={idx}
                        item={item}
                        index={idx}
                        highlighted={isHighlighted}
                        cardRef={(el) => {
                          atsBulletRefs.current[idx] = el;
                        }}
                      />
                    );
                  })}
                </div>
              )}
            </AccordionSection>
          )}

          <AccordionSection
            id="skill-gaps"
            title="Skill Gaps"
            badge={`${skillGaps.length}`}
            icon={Target}
            iconClass="chipPink"
            isOpen={openSections.skills}
            onToggle={() => toggleSection("skills")}
          >
            {skillGaps.length > 0 && (
              <div className={styles.summaryStrip} aria-label="Skill gap severity summary">
                <span className={`${styles.summaryChip} ${styles.low}`}>
                  High Priority: {severityCounts.high}
                </span>
                <span className={`${styles.summaryChip} ${styles.mid}`}>
                  Medium: {severityCounts.medium}
                </span>
                <span className={`${styles.summaryChip} ${styles.good}`}>
                  Low: {severityCounts.low}
                </span>
              </div>
            )}

            <ul className={styles.gapList}>
              {skillGaps.map((g, i) => {
                const band = SEVERITY_TO_BAND[g.severity];
                const filled = SEVERITY_TO_SEGMENTS[g.severity];
                return (
                  <li key={`${g.skill}-${i}`} className={styles.gapItem}>
                    <span className={`${styles.gapIcon} ${styles[band]}`}>
                      <Target size={15} />
                    </span>
                    <div className={styles.gapBody}>
                      <div className={styles.gapHead}>
                        <span className={styles.gapSkill}>{g.skill}</span>
                        <span className={`${styles.severityTag} ${styles[band]}`}>
                          {g.severity[0].toUpperCase() + g.severity.slice(1)}
                        </span>
                      </div>
                      <p className={styles.gapDesc}>{gapHint(g.severity)}</p>
                      <div className={styles.segmentBar}>
                        {[1, 2, 3].map((seg) => (
                          <span
                            key={seg}
                            className={`${styles.segment} ${seg <= filled ? styles[band] : ""}`}
                          />
                        ))}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>

            <p className={styles.gapFooter}>
              Focus on closing high-priority gaps first to strengthen alignment for this role.
            </p>
          </AccordionSection>

          <AccordionSection
            id="roadmap"
            title="Preparation Roadmap"
            badge={`${preparationPlan.length} phases`}
            icon={BookOpen}
            iconClass="chipBlue"
            isOpen={openSections.roadmap}
            onToggle={() => toggleSection("roadmap")}
          >
            {planProgress.total > 0 && (
              <div className={styles.progressWrap}>
                <div className={styles.progressHeader}>
                  <span>
                    Preparation progress: <strong>{planProgress.completed}</strong> of{" "}
                    <strong>{planProgress.total}</strong> tasks
                  </span>
                  <span className={styles.progressPct}>{planProgress.percentage}%</span>
                </div>
                <div
                  className={styles.progressBarTrack}
                  role="progressbar"
                  aria-valuenow={planProgress.percentage}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className={styles.progressBarFill}
                    style={{ width: `${planProgress.percentage}%` }}
                  />
                </div>
                {progressError && (
                  <p className={styles.progressError} role="alert">
                    {progressError}
                  </p>
                )}
              </div>
            )}

            <ol className={styles.planList}>
              {preparationPlan.map((p, i) => {
                const Icon = focusIcon(p.focus);
                const isLast = i === preparationPlan.length - 1;
                return (
                  <li key={`${p.day}-${i}`} className={styles.planDay}>
                    <div className={styles.planTimeline}>
                      <span className={styles.planDayCircle}>Phase {p.day}</span>
                      {!isLast && <span className={styles.planLine} />}
                    </div>
                    <div className={styles.planCard}>
                      <div className={styles.planCardHead}>
                        <span className={styles.planFocus}>{p.focus}</span>
                        <Icon size={20} className={styles.planIcon} />
                      </div>
                      <ul className={styles.planTasks}>
                        {p.tasks.map((t, ti) => {
                          const taskKey = makeTaskKey(p.day, ti);
                          const checked = completedTasks.includes(taskKey);
                          return (
                            <li key={`${t}-${ti}`}>
                              <label className={styles.planTaskLabel}>
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleTaskCompletion(taskKey)}
                                />
                                <span className={checked ? styles.planTaskDone : ""}>{t}</span>
                              </label>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  </li>
                );
              })}
            </ol>
          </AccordionSection>
        </div>

        <footer className={styles.disclaimer}>
          <Info size={14} />
          This report is AI-generated from your submitted resume, self-description, and job description.
        </footer>
      </div>
    </div>
  );
}
