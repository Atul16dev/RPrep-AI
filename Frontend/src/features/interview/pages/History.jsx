import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  History as HistoryIcon,
  Plus,
  Search,
  Trash2,
  X,
  TrendingUp,
  CheckCircle2,
  MessageSquareCode,
  Target,
} from "lucide-react";
import { Link } from "react-router";
import { useInterview } from "../hooks/useInterview";
import { formatExperienceLabel, formatFocusLabel, scoreBand } from "../utils/reportUtils";
import AppHeader from "../../../components/AppHeader";
import SkillGapOrbit3D from "../../../components/three/SkillGapOrbit3D";
import { useToast } from "../../../components/toast.context.js";
import styles from "../style/history.module.scss";

function formatDate(iso) {
  return new Date(iso).toLocaleDateString("en-US", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatTime(iso) {
  return new Date(iso).toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function queryPreview(query) {
  if (!query) return "No job description saved for this report.";
  return query.replace(/\s+/g, " ").trim();
}

export default function History() {
  const {
    loading,
    reports,
    reportsPagination,
    historyError,
    analytics,
    getReports,
    getAnalytics,
    deleteReport,
  } = useInterview();
  const { showToast } = useToast();
  const [searchTerm, setSearchTerm] = useState("");
  const [activeQuery, setActiveQuery] = useState("");
  const [gapViewMode, setGapViewMode] = useState("orbit");
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [deleteError, setDeleteError] = useState("");
  const initialLoadDone = useRef(false);

  const currentPage = reportsPagination?.page || 1;
  const totalPages = reportsPagination?.totalPages || 1;
  const safeReports = Array.isArray(reports) ? reports : [];

  useEffect(() => {
    getReports(1, "");
    getAnalytics();
    initialLoadDone.current = true;
  }, [getReports, getAnalytics]);

  useEffect(() => {
    if (!initialLoadDone.current) return undefined;
    const trimmed = searchTerm.trim();
    if (trimmed === activeQuery) return undefined;

    const timer = setTimeout(() => {
      setActiveQuery(trimmed);
      getReports(1, trimmed);
    }, 300);

    return () => clearTimeout(timer);
  }, [searchTerm, activeQuery, getReports]);

  const changePage = (page) => {
    if (page < 1 || page > totalPages || page === currentPage) return;
    setConfirmDeleteId(null);
    getReports(page, activeQuery);
  };

  const handleConfirmDelete = async (reportId) => {
    setDeleteError("");
    setDeletingId(reportId);
    try {
      const remainingOnPage = safeReports.length - 1;
      await deleteReport(reportId);
      setConfirmDeleteId(null);
      showToast("Interview report deleted", { type: "success" });
      await getAnalytics();
      if (remainingOnPage === 0 && currentPage > 1) {
        await getReports(currentPage - 1, activeQuery);
      }
    } catch (error) {
      setDeleteError(
        error.response?.data?.message || "Unable to delete report. Please try again."
      );
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className={styles.shell}>
      <AppHeader />

      <main className={styles.page}>
        <section className={styles.content}>
          <div className={styles.headingRow}>
            <div>
              <span className={styles.eyebrow}>
                <HistoryIcon size={13} /> Saved Reports
              </span>
              <h1>Report History</h1>
              <p>Review past interview plans, track study progress, or export PDFs.</p>
            </div>

            <div className={styles.headingActions}>
              {reportsPagination?.total > 0 && (
                <span className={styles.count}>
                  {reportsPagination.total} {reportsPagination.total === 1 ? "report" : "reports"}
                </span>
              )}
              <Link className={styles.newReport} to="/dashboard">
                <Plus size={16} />
                New Report
              </Link>
            </div>
          </div>

          {analytics && analytics.totalReports > 0 && (
            <section className={styles.analyticsSection} aria-label="Readiness Analytics">
              <div className={styles.kpiGrid}>
                <div className={styles.kpiCard}>
                  <span className={styles.kpiLabel}>
                    <TrendingUp size={14} /> Avg Match Score
                  </span>
                  <div className={styles.kpiValueRow}>
                    <strong>{analytics.averageMatchScore}%</strong>
                    {analytics.scoreDelta !== null && (
                      <span
                        className={`${styles.deltaBadge} ${
                          analytics.scoreDelta >= 0 ? styles.good : styles.low
                        }`}
                      >
                        {analytics.scoreDelta >= 0 ? `+${analytics.scoreDelta}%` : `${analytics.scoreDelta}%`} latest
                      </span>
                    )}
                  </div>
                  <span className={styles.kpiSub}>Best match: {analytics.bestMatchScore}%</span>
                </div>

                <div className={styles.kpiCard}>
                  <span className={styles.kpiLabel}>
                    <CheckCircle2 size={14} /> Prep Completion
                  </span>
                  <div className={styles.kpiValueRow}>
                    <strong>{analytics.completionRate}%</strong>
                  </div>
                  <span className={styles.kpiSub}>
                    {analytics.tasksCompleted} of {analytics.totalTasks} tasks done
                  </span>
                </div>

                <div className={styles.kpiCard}>
                  <span className={styles.kpiLabel}>
                    <MessageSquareCode size={14} /> Mock Practice
                  </span>
                  <div className={styles.kpiValueRow}>
                    <strong>{analytics.questionsPracticed}</strong>
                  </div>
                  <span className={styles.kpiSub}>
                    {analytics.averagePracticeScore !== null
                      ? `Avg answer score: ${analytics.averagePracticeScore}/100`
                      : "Practice Qs inside any report"}
                  </span>
                </div>

                <div className={styles.kpiCard}>
                  <span className={styles.kpiLabel}>
                    <Target size={14} /> Applications
                  </span>
                  <div className={styles.kpiValueRow}>
                    <strong>{analytics.totalReports}</strong>
                  </div>
                  <span className={styles.kpiSub}>
                    Latest score: {analytics.latestMatchScore ?? 0}%
                  </span>
                </div>
              </div>

              <div className={styles.insightsGrid}>
                <div className={styles.insightCard}>
                  <div className={styles.insightHead}>
                    <h2>Match Score Trend</h2>
                    <span>Recent {analytics.scoreTrend.length} reports</span>
                  </div>
                  <div className={styles.trendBars}>
                    {analytics.scoreTrend.map((point) => {
                      const band = scoreBand(point.matchScore);
                      return (
                        <Link
                          key={point.id}
                          to={`/interview/${point.id}`}
                          state={{ from: "history" }}
                          className={styles.trendCol}
                          title={`${point.position} — ${point.matchScore}% (${formatDate(point.createdAt)})`}
                        >
                          <span className={styles.trendScore}>{point.matchScore}%</span>
                          <div className={styles.trendTrack}>
                            <div
                              className={`${styles.trendFill} ${styles[band]}`}
                              style={{ height: `${Math.max(12, Math.min(100, point.matchScore))}%` }}
                            />
                          </div>
                          <span className={styles.trendLabel}>{point.position}</span>
                        </Link>
                      );
                    })}
                  </div>
                </div>

                <div className={styles.insightCard}>
                  <div className={styles.insightHead}>
                    <h2>Recurring Skill Gaps</h2>
                    <div className={styles.insightHeadControls}>
                      {analytics.topSkillGaps?.length > 0 && (
                        <div className={styles.viewToggle} role="group" aria-label="Skill gap view mode">
                          <button
                            type="button"
                            className={`${styles.viewToggleBtn} ${
                              gapViewMode === "orbit" ? styles.viewToggleActive : ""
                            }`}
                            onClick={() => setGapViewMode("orbit")}
                            aria-pressed={gapViewMode === "orbit"}
                          >
                            3D Orbit
                          </button>
                          <button
                            type="button"
                            className={`${styles.viewToggleBtn} ${
                              gapViewMode === "list" ? styles.viewToggleActive : ""
                            }`}
                            onClick={() => setGapViewMode("list")}
                            aria-pressed={gapViewMode === "list"}
                          >
                            List
                          </button>
                        </div>
                      )}
                      <span>Focus areas across roles</span>
                    </div>
                  </div>
                  {analytics.topSkillGaps?.length > 0 ? (
                    gapViewMode === "orbit" ? (
                      <SkillGapOrbit3D gaps={analytics.topSkillGaps} className={styles.orbitContainer} />
                    ) : (
                      <div className={styles.gapChipGrid}>
                        {analytics.topSkillGaps.map((gap) => {
                          const band =
                            gap.highestSeverity === "high"
                              ? "low"
                              : gap.highestSeverity === "medium"
                                ? "mid"
                                : "good";
                          return (
                            <span key={gap.skill} className={`${styles.gapAnalyticsChip} ${styles[band]}`}>
                              {gap.skill}
                              <strong>{gap.count}x</strong>
                            </span>
                          );
                        })}
                      </div>
                    )
                  ) : (
                    <p className={styles.emptyInsight}>No recurring skill gaps logged yet.</p>
                  )}
                </div>
              </div>
            </section>
          )}

          <div className={styles.searchBar}>
            <Search size={16} className={styles.searchIcon} aria-hidden="true" />
            <input
              type="search"
              className={styles.searchInput}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search by job title or description..."
              aria-label="Search report history"
            />
            {searchTerm && (
              <button
                type="button"
                className={styles.clearSearch}
                onClick={() => {
                  setSearchTerm("");
                  setActiveQuery("");
                  getReports(1, "");
                }}
                aria-label="Clear search"
              >
                <X size={16} />
              </button>
            )}
          </div>

          {deleteError && (
            <div className={styles.inlineError} role="alert">
              <span>{deleteError}</span>
              <button type="button" onClick={() => setDeleteError("")} aria-label="Dismiss error">
                <X size={15} />
              </button>
            </div>
          )}

          {loading && (
            <div className={styles.state} role="status">
              <span className={styles.spinner} />
              Loading your reports...
            </div>
          )}

          {!loading && historyError && (
            <div className={styles.state} role="alert">
              <FileText size={28} />
              <h2>History is unavailable</h2>
              <p>{historyError}</p>
              <button
                type="button"
                className={styles.primaryAction}
                onClick={() => getReports(currentPage, activeQuery)}
              >
                Try again
              </button>
            </div>
          )}

          {!loading && !historyError && safeReports.length === 0 && (
            <div className={styles.state}>
              <FileText size={28} />
              <h2>{activeQuery ? "No matching reports" : "No reports yet"}</h2>
              <p>
                {activeQuery
                  ? `No reports matched "${activeQuery}". Try a different keyword.`
                  : "Generate your first interview report and it will appear here."}
              </p>
              {activeQuery ? (
                <button
                  type="button"
                  className={styles.primaryAction}
                  onClick={() => {
                    setSearchTerm("");
                    setActiveQuery("");
                    getReports(1, "");
                  }}
                >
                  Reset search
                </button>
              ) : (
                <Link className={styles.primaryAction} to="/dashboard">
                  Create a report <ArrowRight size={15} />
                </Link>
              )}
            </div>
          )}

          {!loading && !historyError && safeReports.length > 0 && (
            <>
              <div className={styles.list}>
                {safeReports.map((report) => {
                  const isConfirming = confirmDeleteId === report._id;
                  const isDeleting = deletingId === report._id;
                  const band = scoreBand(report.matchScore);

                  return (
                    <div className={styles.reportRow} key={report._id}>
                      <Link
                        className={styles.reportItem}
                        to={`/interview/${report._id}`}
                        state={{ from: "history" }}
                      >
                        <div className={styles.reportIcon}>
                          <FileText size={19} />
                        </div>
                        <div className={styles.reportBody}>
                          <div className={styles.reportTitleRow}>
                            <h2>{report.position || "Interview report"}</h2>
                            <span className={`${styles.score} ${styles[band]}`}>
                              {report.matchScore}% match
                            </span>
                          </div>
                          <p className={styles.query}>{queryPreview(report.jobDescription)}</p>
                          <div className={styles.meta}>
                            <span>
                              <CalendarDays size={13} /> {formatDate(report.createdAt)}
                            </span>
                            <span>
                              <Clock size={13} /> {formatTime(report.createdAt)}
                            </span>
                            {report.experienceLevel && (
                              <span className={styles.metaTag}>
                                {formatExperienceLabel(report.experienceLevel)}
                              </span>
                            )}
                            {report.focusMode && report.focusMode !== "full" && (
                              <span className={styles.metaTag}>
                                {formatFocusLabel(report.focusMode)}
                              </span>
                            )}
                          </div>
                        </div>
                        <ArrowRight className={styles.arrow} size={18} />
                      </Link>

                      <div className={styles.rowActions}>
                        {isConfirming ? (
                          <div className={styles.confirmGroup}>
                            <button
                              type="button"
                              className={styles.confirmDeleteBtn}
                              disabled={isDeleting}
                              onClick={() => handleConfirmDelete(report._id)}
                            >
                              {isDeleting ? "Deleting..." : "Delete"}
                            </button>
                            <button
                              type="button"
                              className={styles.cancelDeleteBtn}
                              disabled={isDeleting}
                              onClick={() => setConfirmDeleteId(null)}
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            className={styles.deleteBtn}
                            aria-label={`Delete report for ${report.position || "interview"}`}
                            title="Delete report"
                            onClick={() => {
                              setDeleteError("");
                              setConfirmDeleteId(report._id);
                            }}
                          >
                            <Trash2 size={16} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <nav className={styles.pagination} aria-label="Report history pages">
                <button
                  type="button"
                  className={styles.paginationButton}
                  onClick={() => changePage(currentPage - 1)}
                  disabled={loading || currentPage === 1}
                >
                  <ChevronLeft size={16} />
                  Previous
                </button>
                <span>
                  Page {currentPage} of {totalPages}
                </span>
                <button
                  type="button"
                  className={styles.paginationButton}
                  onClick={() => changePage(currentPage + 1)}
                  disabled={loading || currentPage === totalPages}
                >
                  Next
                  <ChevronRight size={16} />
                </button>
              </nav>
            </>
          )}
        </section>
      </main>
    </div>
  );
}
