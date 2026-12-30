import { useCallback, useEffect, useRef, useState } from "react";
import {
  Bug,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Film,
  ImagePlus,
  Loader2,
  MessageSquareHeart,
  Monitor,
  Square,
  Star,
  Trash2,
  Upload,
  Video,
  X,
} from "lucide-react";
import { useAuth } from "../auth/hooks/useAuth";
import { useToast } from "../../components/toast.context";
import {
  deleteBugReport,
  deleteMyReview,
  getMyBugReports,
  getMyReview,
  saveReview,
  submitBugReport,
} from "./services/feedback.api";
import ReviewsBoard from "../../components/ReviewsBoard";
import "./feedback.scss";

const REVIEW_CATEGORIES = [
  { value: "overall", label: "Overall Experience" },
  { value: "ai_reports", label: "AI Reports" },
  { value: "ats_check", label: "ATS Check" },
  { value: "mock_practice", label: "Mock Practice" },
  { value: "ui_ux", label: "UI & 3D UX" },
];

const BUG_CATEGORIES = [
  { value: "ui_layout", label: "UI / Overflow / Layout" },
  { value: "ai_generation", label: "AI Report Generation" },
  { value: "mock_practice", label: "Mock Practice / Voice" },
  { value: "auth_session", label: "Auth / Profile / Session" },
  { value: "pdf_export", label: "PDF Export" },
  { value: "performance", label: "Speed / Performance" },
  { value: "other", label: "Other Issue" },
];

const SEVERITY_OPTIONS = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
  { value: "critical", label: "Critical" },
];

const MAX_FILES = 3;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_VIDEO_BYTES = 25 * 1024 * 1024;

function formatBytes(bytes) {
  if (!bytes) return "0 KB";
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function getCapturedEnvironment(lastAppError) {
  if (typeof window === "undefined") {
    return { pageUrl: "", routePath: "", viewport: "", userAgent: "", lastError: "" };
  }
  return {
    pageUrl: window.location.href.slice(0, 500),
    routePath: (window.location.pathname + window.location.search).slice(0, 200),
    viewport: `${window.innerWidth}x${window.innerHeight}`,
    userAgent: (window.navigator?.userAgent || "").slice(0, 350),
    lastError: String(lastAppError || "").slice(0, 400),
  };
}

export default function FeedbackModal({
  initialTab = "review",
  initialRatingFilter = null,
  lastAppError = "",
  onClose,
}) {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState(initialTab);
  const [formError, setFormError] = useState("");

  // Review state
  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState(0);
  const [reviewCategory, setReviewCategory] = useState("overall");
  const [authorRole, setAuthorRole] = useState("");
  const [headline, setHeadline] = useState("");
  const [comment, setComment] = useState("");
  const [isPublic, setIsPublic] = useState(true);
  const [hasExistingReview, setHasExistingReview] = useState(false);
  const [reviewSaving, setReviewSaving] = useState(false);

  // Bug report state
  const [bugTitle, setBugTitle] = useState("");
  const [bugCategory, setBugCategory] = useState("ui_layout");
  const [bugSeverity, setBugSeverity] = useState("medium");
  const [bugDescription, setBugDescription] = useState("");
  const [bugExpected, setBugExpected] = useState("");
  const [mediaItems, setMediaItems] = useState([]);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [bugSubmitting, setBugSubmitting] = useState(false);

  // Recording / screen capture state
  const [isRecording, setIsRecording] = useState(false);
  const [recordSecondsLeft, setRecordSecondsLeft] = useState(15);
  const mediaInputRef = useRef(null);
  const recorderRef = useRef(null);
  const recordStreamRef = useRef(null);
  const recordTimerRef = useRef(null);
  const mediaItemsRef = useRef([]);

  // My Bug Reports tab state
  const [myBugs, setMyBugs] = useState([]);
  const [loadingBugs, setLoadingBugs] = useState(false);
  const [deletingBugId, setDeletingBugId] = useState(null);

  const envSnapshot = getCapturedEnvironment(lastAppError);
  const canScreenCapture =
    typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getDisplayMedia);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    mediaItemsRef.current = mediaItems;
  }, [mediaItems]);

  const stopActiveRecording = useCallback(() => {
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      try {
        recorderRef.current.stop();
      } catch {
        // Ignore stop errors.
      }
    }
    if (recordStreamRef.current) {
      recordStreamRef.current.getTracks().forEach((track) => track.stop());
      recordStreamRef.current = null;
    }
    setIsRecording(false);
  }, []);

  useEffect(() => {
    return () => {
      stopActiveRecording();
      mediaItemsRef.current.forEach((item) => {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      });
    };
  }, [stopActiveRecording]);

  useEffect(() => {
    if (!user) return undefined;
    let cancelled = false;

    getMyReview()
      .then((data) => {
        if (cancelled || !data?.review) return;
        const rev = data.review;
        setHasExistingReview(true);
        setRating(rev.rating || 5);
        setReviewCategory(rev.category || "overall");
        setAuthorRole(rev.authorRole || "");
        setHeadline(rev.headline || "");
        setComment(rev.comment || "");
        setIsPublic(rev.isPublic !== false);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [user]);

  const loadMyBugReports = useCallback(async () => {
    if (!user) return;
    setLoadingBugs(true);
    try {
      const data = await getMyBugReports();
      setMyBugs(Array.isArray(data?.bugReports) ? data.bugReports : []);
    } catch {
      setMyBugs([]);
    } finally {
      setLoadingBugs(false);
    }
  }, [user]);

  useEffect(() => {
    if (activeTab === "history" && user) {
      loadMyBugReports();
    }
  }, [activeTab, user, loadMyBugReports]);

  useEffect(() => {
    const handleEscape = (event) => {
      if (event.key === "Escape" && !bugSubmitting && !reviewSaving) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [onClose, bugSubmitting, reviewSaving]);

  const addCandidateFiles = useCallback(
    (fileList) => {
      const incoming = Array.from(fileList || []);
      if (!incoming.length) return;
      setFormError("");

      setMediaItems((prev) => {
        const next = [...prev];
        for (const file of incoming) {
          if (next.length >= MAX_FILES) {
            setFormError(`Maximum ${MAX_FILES} attachments allowed per bug report.`);
            break;
          }
          const mime = String(file.type || "").split(";")[0].toLowerCase();
          const isImage = mime.startsWith("image/");
          const isVideo = mime.startsWith("video/");

          if (!isImage && !isVideo) {
            setFormError("Only PNG/JPG/WebP screenshots or MP4/WebM/MOV videos are supported.");
            continue;
          }
          if (isImage && file.size > MAX_IMAGE_BYTES) {
            setFormError(`Screenshot "${file.name}" exceeds the 5 MB image limit.`);
            continue;
          }
          if (isVideo && file.size > MAX_VIDEO_BYTES) {
            setFormError(`Video "${file.name}" exceeds the 25 MB clip limit.`);
            continue;
          }

          next.push({
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            file,
            kind: isVideo ? "video" : "image",
            previewUrl: URL.createObjectURL(file),
          });
        }
        return next;
      });
    },
    []
  );

  // Support Ctrl+V pasting screenshots directly inside the Bug tab!
  useEffect(() => {
    if (activeTab !== "bug") return undefined;

    const handlePaste = (event) => {
      const clipboardItems = event.clipboardData?.items;
      if (!clipboardItems) return;

      const pastedImages = [];
      for (const item of clipboardItems) {
        if (item.kind === "file" && item.type.startsWith("image/")) {
          const blob = item.getAsFile();
          if (blob) {
            const ext = item.type.split("/")[1] || "png";
            pastedImages.push(
              new File([blob], `pasted-screenshot-${Date.now()}.${ext}`, { type: item.type })
            );
          }
        }
      }

      if (pastedImages.length > 0) {
        event.preventDefault();
        addCandidateFiles(pastedImages);
        showToast("Screenshot pasted from clipboard", { type: "success" });
      }
    };

    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, [activeTab, addCandidateFiles, showToast]);

  const removeMediaItem = (id) => {
    setMediaItems((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((item) => item.id !== id);
    });
  };

  const handleCaptureScreenshot = async () => {
    if (!canScreenCapture || mediaItems.length >= MAX_FILES) return;
    setFormError("");
    let stream = null;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: { preferCurrentTab: true },
        audio: false,
      });
      const video = document.createElement("video");
      video.srcObject = stream;
      video.muted = true;
      await video.play();

      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth || 1280;
      canvas.height = video.videoHeight || 720;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      if (blob) {
        const file = new File([blob], `screen-capture-${Date.now()}.png`, { type: "image/png" });
        addCandidateFiles([file]);
        showToast("Screen capture attached", { type: "success" });
      }
    } catch {
      setFormError("Screen capture was cancelled or permission was denied.");
    } finally {
      if (stream) stream.getTracks().forEach((t) => t.stop());
    }
  };

  const handleToggleScreenRecord = async () => {
    if (isRecording) {
      stopActiveRecording();
      return;
    }
    if (!canScreenCapture || typeof MediaRecorder === "undefined" || mediaItems.length >= MAX_FILES) {
      return;
    }

    setFormError("");
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { preferCurrentTab: true, frameRate: { ideal: 24, max: 30 } },
        audio: false,
      });
      recordStreamRef.current = stream;

      const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
        ? "video/webm;codecs=vp9"
        : "video/webm";
      const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 1_500_000 });
      recorderRef.current = recorder;
      const chunks = [];

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) chunks.push(event.data);
      };

      recorder.onstop = () => {
        if (recordTimerRef.current) {
          clearInterval(recordTimerRef.current);
          recordTimerRef.current = null;
        }
        stream.getTracks().forEach((t) => t.stop());
        recordStreamRef.current = null;
        setIsRecording(false);

        if (chunks.length > 0) {
          const blob = new Blob(chunks, { type: "video/webm" });
          const file = new File([blob], `bug-recording-${Date.now()}.webm`, {
            type: "video/webm",
          });
          addCandidateFiles([file]);
          showToast("Screen recording attached", { type: "success" });
        }
      };

      const [videoTrack] = stream.getVideoTracks();
      if (videoTrack) {
        videoTrack.addEventListener("ended", () => stopActiveRecording());
      }

      setRecordSecondsLeft(15);
      setIsRecording(true);
      recorder.start(350);

      recordTimerRef.current = setInterval(() => {
        setRecordSecondsLeft((prev) => {
          if (prev <= 1) {
            stopActiveRecording();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } catch {
      stopActiveRecording();
      setFormError("Screen recording was cancelled or blocked by your browser.");
    }
  };

  const handleSaveReviewSubmit = async (event) => {
    event.preventDefault();
    if (!user) return;
    setFormError("");

    if (comment.trim().length < 8) {
      setFormError("Please write at least 8 characters describing your experience.");
      return;
    }

    setReviewSaving(true);
    try {
      await saveReview({
        rating,
        category: reviewCategory,
        authorRole: authorRole.trim(),
        headline: headline.trim(),
        comment: comment.trim(),
        isPublic,
      });
      setHasExistingReview(true);
      showToast("Review saved! Thank you for sharing.", { type: "success" });
      window.dispatchEvent(new CustomEvent("rprep:reviews-updated"));
      onClose();
    } catch (error) {
      setFormError(error.response?.data?.message || "Unable to save review right now.");
    } finally {
      setReviewSaving(false);
    }
  };

  const handleDeleteReview = async () => {
    setReviewSaving(true);
    setFormError("");
    try {
      await deleteMyReview();
      setHasExistingReview(false);
      setHeadline("");
      setComment("");
      setRating(5);
      showToast("Your review was removed", { type: "info" });
      window.dispatchEvent(new CustomEvent("rprep:reviews-updated"));
    } catch (error) {
      setFormError(error.response?.data?.message || "Unable to remove review.");
    } finally {
      setReviewSaving(false);
    }
  };

  const handleSubmitBug = async (event) => {
    event.preventDefault();
    if (!user) return;
    setFormError("");

    if (bugTitle.trim().length < 4) {
      setFormError("Please add a brief bug title (at least 4 characters).");
      return;
    }
    if (bugDescription.trim().length < 10) {
      setFormError("Please describe what happened (at least 10 characters).");
      return;
    }

    setBugSubmitting(true);
    setUploadPct(0);
    try {
      await submitBugReport({
        title: bugTitle.trim(),
        category: bugCategory,
        severity: bugSeverity,
        description: bugDescription.trim(),
        expectedBehavior: bugExpected.trim(),
        environment: envSnapshot,
        files: mediaItems.map((m) => m.file),
        onUploadProgress: setUploadPct,
      });

      mediaItems.forEach((m) => m.previewUrl && URL.revokeObjectURL(m.previewUrl));
      setMediaItems([]);
      setBugTitle("");
      setBugDescription("");
      setBugExpected("");
      setUploadPct(0);
      showToast("Bug report sent! Track progress in My Bug Reports.", { type: "success" });
      setActiveTab("history");
    } catch (error) {
      setFormError(error.response?.data?.message || "Unable to submit bug report right now.");
    } finally {
      setBugSubmitting(false);
    }
  };

  const handleDeleteBug = async (bugId) => {
    setDeletingBugId(bugId);
    try {
      await deleteBugReport(bugId);
      setMyBugs((prev) => prev.filter((item) => item._id !== bugId));
      showToast("Bug report removed", { type: "info" });
    } catch (error) {
      setFormError(error.response?.data?.message || "Unable to remove bug report.");
    } finally {
      setDeletingBugId(null);
    }
  };

  return (
    <div
      className="feedback-backdrop"
      role="presentation"
      onClick={() => {
        if (!bugSubmitting && !reviewSaving) onClose();
      }}
    >
      <div
        className="feedback-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="feedback-modal-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="feedback-modal-head">
          <div>
            <span className="feedback-eyebrow">RPREP AI COMMUNITY & QA</span>
            <h2 id="feedback-modal-title">Reviews & Bug Reporter</h2>
          </div>

          <button
            type="button"
            className="feedback-close-btn"
            onClick={onClose}
            disabled={bugSubmitting || reviewSaving}
            aria-label="Close feedback modal"
          >
            <X size={18} />
          </button>
        </div>

        <div className="feedback-tabs" role="tablist" aria-label="Feedback actions">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "review"}
            className={`feedback-tab ${activeTab === "review" ? "is-active" : ""}`}
            onClick={() => {
              setFormError("");
              setActiveTab("review");
            }}
          >
            <MessageSquareHeart size={15} />
            <span>Give Review</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "community"}
            className={`feedback-tab ${activeTab === "community" ? "is-active" : ""}`}
            onClick={() => {
              setFormError("");
              setActiveTab("community");
            }}
          >
            <Star size={15} />
            <span>All Reviews</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "bug"}
            className={`feedback-tab ${activeTab === "bug" ? "is-active" : ""}`}
            onClick={() => {
              setFormError("");
              setActiveTab("bug");
            }}
          >
            <Bug size={15} />
            <span>Report a Bug</span>
          </button>

          {user && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "history"}
              className={`feedback-tab ${activeTab === "history" ? "is-active" : ""}`}
              onClick={() => {
                setFormError("");
                setActiveTab("history");
              }}
            >
              <ClipboardCheck size={15} />
              <span>My Bug Reports</span>
            </button>
          )}
        </div>

        <div className="feedback-modal-body">
          {formError && (
            <div className="feedback-error-banner" role="alert">
              <span>{formError}</span>
              <button type="button" onClick={() => setFormError("")} aria-label="Dismiss error">
                <X size={14} />
              </button>
            </div>
          )}

          {!user && activeTab !== "history" && activeTab !== "community" && (
            <div className="feedback-auth-notice">
              <p>Sign in with your RPrep AI account to submit a verified review or upload bug screenshots & recordings.</p>
              <a className="button primary-button" href="/login" onClick={onClose}>
                Sign in to Continue
              </a>
            </div>
          )}

          {activeTab === "community" && (
            <ReviewsBoard compact initialRatingFilter={initialRatingFilter} showActions={false} />
          )}

          {user && activeTab === "review" && (
            <form className="feedback-form" onSubmit={handleSaveReviewSubmit}>
              <div className="feedback-star-row">
                <span className="feedback-label">Your Rating</span>
                <div className="feedback-stars" role="radiogroup" aria-label="Star rating">
                  {[1, 2, 3, 4, 5].map((value) => {
                    const active = (hoverRating || rating) >= value;
                    return (
                      <button
                        key={value}
                        type="button"
                        role="radio"
                        aria-checked={rating === value}
                        aria-label={`${value} star${value > 1 ? "s" : ""}`}
                        className={`feedback-star-btn ${active ? "is-lit" : ""}`}
                        onMouseEnter={() => setHoverRating(value)}
                        onMouseLeave={() => setHoverRating(0)}
                        onClick={() => setRating(value)}
                      >
                        <Star size={22} fill={active ? "currentColor" : "none"} />
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="feedback-two-col">
                <div className="feedback-field">
                  <label htmlFor="review-category">Focus Area</label>
                  <select
                    id="review-category"
                    value={reviewCategory}
                    onChange={(e) => setReviewCategory(e.target.value)}
                  >
                    {REVIEW_CATEGORIES.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="feedback-field">
                  <label htmlFor="review-role">Your Role / Target Track (Optional)</label>
                  <input
                    id="review-role"
                    type="text"
                    maxLength={80}
                    value={authorRole}
                    onChange={(e) => setAuthorRole(e.target.value)}
                    placeholder="e.g., B.Tech CSE · Backend Engineer"
                  />
                </div>
              </div>

              <div className="feedback-field">
                <label htmlFor="review-headline">Headline (Optional)</label>
                <input
                  id="review-headline"
                  type="text"
                  maxLength={100}
                  value={headline}
                  onChange={(e) => setHeadline(e.target.value)}
                  placeholder="Quick summary of what worked well..."
                />
              </div>

              <div className="feedback-field">
                <label htmlFor="review-comment">Detailed Review</label>
                <textarea
                  id="review-comment"
                  rows={3}
                  maxLength={1000}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="How did RPrep AI help your interview preparation?"
                />
              </div>

              <label className="feedback-checkbox">
                <input
                  type="checkbox"
                  checked={isPublic}
                  onChange={(e) => setIsPublic(e.target.checked)}
                />
                <span>Feature my verified review on the public RPrep AI landing page</span>
              </label>

              <div className="feedback-submit-row">
                {hasExistingReview && (
                  <button
                    type="button"
                    className="feedback-danger-link"
                    onClick={handleDeleteReview}
                    disabled={reviewSaving}
                  >
                    <Trash2 size={14} />
                    <span>Remove Review</span>
                  </button>
                )}
                <button
                  type="submit"
                  className="button primary-button feedback-submit-btn"
                  disabled={reviewSaving}
                >
                  {reviewSaving ? (
                    <>
                      <Loader2 size={15} className="spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <span>{hasExistingReview ? "Update Review" : "Publish Review"}</span>
                  )}
                </button>
              </div>
            </form>
          )}

          {user && activeTab === "bug" && (
            <form className="feedback-form" onSubmit={handleSubmitBug}>
              <div className="feedback-three-col">
                <div className="feedback-field feedback-span-2">
                  <label htmlFor="bug-title">Issue Title</label>
                  <input
                    id="bug-title"
                    type="text"
                    maxLength={120}
                    value={bugTitle}
                    onChange={(e) => setBugTitle(e.target.value)}
                    placeholder="e.g., Skill gap cards overlap on mobile"
                  />
                </div>

                <div className="feedback-field">
                  <label htmlFor="bug-severity">Severity</label>
                  <select
                    id="bug-severity"
                    value={bugSeverity}
                    onChange={(e) => setBugSeverity(e.target.value)}
                  >
                    {SEVERITY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="feedback-two-col">
                <div className="feedback-field">
                  <label htmlFor="bug-category">Category</label>
                  <select
                    id="bug-category"
                    value={bugCategory}
                    onChange={(e) => setBugCategory(e.target.value)}
                  >
                    {BUG_CATEGORIES.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="feedback-field">
                  <label htmlFor="bug-expected">Expected Behavior (Optional)</label>
                  <input
                    id="bug-expected"
                    type="text"
                    maxLength={1000}
                    value={bugExpected}
                    onChange={(e) => setBugExpected(e.target.value)}
                    placeholder="What should happen instead?"
                  />
                </div>
              </div>

              <div className="feedback-field">
                <label htmlFor="bug-description">What happened? (Steps or issue details)</label>
                <textarea
                  id="bug-description"
                  rows={3}
                  maxLength={3000}
                  value={bugDescription}
                  onChange={(e) => setBugDescription(e.target.value)}
                  placeholder="Describe the bug and steps to reproduce it..."
                />
              </div>

              <div
                className={`feedback-dropzone ${isDragging ? "is-dragging" : ""}`}
                onDragEnter={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  addCandidateFiles(e.dataTransfer.files);
                }}
              >
                <div className="feedback-dropzone-copy">
                  <div className="feedback-dropzone-icon">
                    <ImagePlus size={18} />
                    <Film size={16} />
                  </div>
                  <div>
                    <strong>Attach Screenshots or Screen Recording Video (up to 3)</strong>
                    <p>
                      Drag & drop files, press <kbd>Ctrl+V</kbd> to paste a screenshot, or capture directly.
                      PNG/JPG/WebP ≤ 5 MB · MP4/WebM ≤ 25 MB.
                    </p>
                  </div>
                </div>

                <div className="feedback-media-actions">
                  <button
                    type="button"
                    className="feedback-tool-btn"
                    onClick={() => mediaInputRef.current?.click()}
                    disabled={mediaItems.length >= MAX_FILES || bugSubmitting}
                  >
                    <Upload size={14} />
                    <span>Upload Image / Video</span>
                  </button>

                  {canScreenCapture && (
                    <>
                      <button
                        type="button"
                        className="feedback-tool-btn"
                        onClick={handleCaptureScreenshot}
                        disabled={mediaItems.length >= MAX_FILES || isRecording || bugSubmitting}
                      >
                        <Camera size={14} />
                        <span>Capture Screen</span>
                      </button>

                      <button
                        type="button"
                        className={`feedback-tool-btn ${isRecording ? "is-recording" : ""}`}
                        onClick={handleToggleScreenRecord}
                        disabled={(!isRecording && mediaItems.length >= MAX_FILES) || bugSubmitting}
                      >
                        {isRecording ? <Square size={13} /> : <Video size={14} />}
                        <span>{isRecording ? `Stop (${recordSecondsLeft}s)` : "Record 15s Clip"}</span>
                      </button>
                    </>
                  )}
                </div>

                <input
                  hidden
                  ref={mediaInputRef}
                  type="file"
                  multiple
                  accept="image/png,image/jpeg,image/webp,video/mp4,video/webm,video/quicktime"
                  onChange={(e) => {
                    addCandidateFiles(e.target.files);
                    e.target.value = "";
                  }}
                />
              </div>

              {mediaItems.length > 0 && (
                <div className="feedback-media-grid">
                  {mediaItems.map((item) => (
                    <div key={item.id} className="feedback-media-card">
                      {item.kind === "video" ? (
                        <video src={item.previewUrl} controls muted className="feedback-media-thumb" />
                      ) : (
                        <img src={item.previewUrl} alt={item.file.name} className="feedback-media-thumb" />
                      )}
                      <div className="feedback-media-meta">
                        <span title={item.file.name}>{item.file.name}</span>
                        <small>{formatBytes(item.file.size)}</small>
                      </div>
                      <button
                        type="button"
                        className="feedback-media-remove"
                        onClick={() => removeMediaItem(item.id)}
                        aria-label={`Remove ${item.file.name}`}
                      >
                        <X size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="feedback-env-bar">
                <Monitor size={13} />
                <span>
                  Auto-diagnostics: Route <code>{envSnapshot.routePath || "/"}</code> · Screen{" "}
                  <code>{envSnapshot.viewport}</code>
                  {envSnapshot.lastError ? " · Recent error context attached" : ""}
                </span>
              </div>

              {bugSubmitting && uploadPct > 0 && (
                <div className="feedback-progress-wrap" role="progressbar" aria-valuenow={uploadPct}>
                  <div className="feedback-progress-fill" style={{ width: `${uploadPct}%` }} />
                </div>
              )}

              <div className="feedback-submit-row">
                <button
                  type="submit"
                  className="button primary-button feedback-submit-btn"
                  disabled={bugSubmitting || isRecording}
                >
                  {bugSubmitting ? (
                    <>
                      <Loader2 size={15} className="spin" />
                      <span>
                        {uploadPct > 0 ? `Uploading Media (${uploadPct}%)...` : "Submitting Bug..."}
                      </span>
                    </>
                  ) : (
                    <span>Submit Bug Report</span>
                  )}
                </button>
              </div>
            </form>
          )}

          {user && activeTab === "history" && (
            <div className="feedback-history-list">
              {loadingBugs ? (
                <div className="feedback-history-state">
                  <Loader2 size={18} className="spin" />
                  <span>Loading your reported bugs...</span>
                </div>
              ) : myBugs.length === 0 ? (
                <div className="feedback-history-state">
                  <CheckCircle2 size={24} />
                  <p>No bug reports submitted yet. Everything running smoothly!</p>
                </div>
              ) : (
                myBugs.map((bug) => (
                  <article key={bug._id} className="feedback-bug-card">
                    <div className="feedback-bug-top">
                      <div>
                        <span className={`bug-sev sev-${bug.severity}`}>{bug.severity}</span>
                        <span className={`bug-status status-${bug.status}`}>
                          {bug.status.replace("_", " ")}
                        </span>
                        {bug.environment?.routePath && (
                          <code className="bug-route">{bug.environment.routePath}</code>
                        )}
                      </div>
                      <button
                        type="button"
                        className="feedback-danger-link"
                        onClick={() => handleDeleteBug(bug._id)}
                        disabled={deletingBugId === bug._id}
                        aria-label={`Delete bug report ${bug.title}`}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>

                    <h3>{bug.title}</h3>
                    <p>{bug.description}</p>

                    {bug.attachments?.length > 0 && (
                      <div className="feedback-bug-media">
                        {bug.attachments.map((att, idx) =>
                          att.resourceType === "video" ? (
                            <video key={idx} src={att.url} controls muted className="feedback-bug-clip" />
                          ) : (
                            <a key={idx} href={att.url} target="_blank" rel="noreferrer">
                              <img src={att.url} alt={att.originalName || "Bug screenshot"} />
                            </a>
                          )
                        )}
                      </div>
                    )}
                  </article>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
