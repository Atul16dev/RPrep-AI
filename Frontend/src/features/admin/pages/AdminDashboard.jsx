import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  Ban,
  BellRing,
  Bug,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Database,
  Eye,
  EyeOff,
  HardDrive,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  Users,
  X,
} from "lucide-react";
import AppHeader from "../../../components/AppHeader";
import { useToast } from "../../../components/toast.context";
import { useAuth } from "../../auth/hooks/useAuth";
import {
  deleteAdminBug,
  deleteAdminReview,
  deleteAdminUser,
  getAdminFeedbackModeration,
  getAdminOverview,
  getAdminSystemUsage,
  getAdminUsers,
  purgeAdminStaleCache,
  resetAdminUserQuota,
  toggleAdminReviewVisibility,
  toggleAdminUserBlock,
  updateAdminBugStatus,
} from "../services/admin.api";
import styles from "../admin.module.scss";

function formatBytes(bytes) {
  const num = Number(bytes) || 0;
  if (num >= 1024 * 1024 * 1024) return `${(num / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (num >= 1024 * 1024) return `${(num / (1024 * 1024)).toFixed(2)} MB`;
  if (num >= 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${num} B`;
}

function formatShortDate(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-US", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatShortDateTime(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-US", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function AdminDashboard() {
  const { user: currentUser } = useAuth();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState("users");
  const [overview, setOverview] = useState(null);
  const [loadingOverview, setLoadingOverview] = useState(true);

  // Users tab state
  const [users, setUsers] = useState([]);
  const [usersPagination, setUsersPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [userSearch, setUserSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [userStatusFilter, setUserStatusFilter] = useState("all");
  const [loadingUsers, setLoadingUsers] = useState(false);

  // Block modal state
  const [blockTarget, setBlockTarget] = useState(null);
  const [blockReason, setBlockReason] = useState("");
  const [blockingUserId, setBlockingUserId] = useState(null);
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState(null);
  const [busyActionId, setBusyActionId] = useState(null);

  // Usage tab state
  const [usageData, setUsageData] = useState(null);
  const [loadingUsage, setLoadingUsage] = useState(false);
  const [purgingCache, setPurgingCache] = useState(false);

  // Moderation tab state
  const [moderation, setModeration] = useState({ bugReports: [], reviews: [] });
  const [loadingModeration, setLoadingModeration] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoadingOverview(true);
    try {
      const data = await getAdminOverview();
      setOverview(data?.overview || null);
    } catch (error) {
      showToast(error.response?.data?.message || "Unable to load admin overview", { type: "error" });
    } finally {
      setLoadingOverview(false);
    }
  }, [showToast]);

  const loadUsers = useCallback(
    async (page = 1, q = appliedSearch, status = userStatusFilter) => {
      setLoadingUsers(true);
      try {
        const data = await getAdminUsers({ page, limit: 12, q, status });
        setUsers(Array.isArray(data?.users) ? data.users : []);
        setUsersPagination(data?.pagination || { page: 1, totalPages: 1, total: 0 });
      } catch (error) {
        showToast(error.response?.data?.message || "Unable to load users", { type: "error" });
      } finally {
        setLoadingUsers(false);
      }
    },
    [appliedSearch, userStatusFilter, showToast]
  );

  const loadUsage = useCallback(async () => {
    setLoadingUsage(true);
    try {
      const data = await getAdminSystemUsage();
      setUsageData(data || null);
    } catch (error) {
      showToast(error.response?.data?.message || "Unable to fetch API & DB usage", { type: "error" });
    } finally {
      setLoadingUsage(false);
    }
  }, [showToast]);

  const loadModeration = useCallback(async () => {
    setLoadingModeration(true);
    try {
      const data = await getAdminFeedbackModeration();
      setModeration({
        bugReports: Array.isArray(data?.bugReports) ? data.bugReports : [],
        reviews: Array.isArray(data?.reviews) ? data.reviews : [],
      });
    } catch (error) {
      showToast(error.response?.data?.message || "Unable to load bugs & reviews", { type: "error" });
    } finally {
      setLoadingModeration(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (activeTab === "users") {
      loadUsers(1, appliedSearch, userStatusFilter);
    } else if (activeTab === "usage") {
      loadUsage();
    } else if (activeTab === "moderation") {
      loadModeration();
    }
  }, [activeTab, appliedSearch, userStatusFilter, loadUsers, loadUsage, loadModeration]);

  useEffect(() => {
    const trimmed = userSearch.trim();
    if (trimmed === appliedSearch) return undefined;
    const timer = setTimeout(() => {
      setAppliedSearch(trimmed);
    }, 300);
    return () => clearTimeout(timer);
  }, [userSearch, appliedSearch]);

  const handleConfirmBlock = async (event) => {
    event.preventDefault();
    if (!blockTarget) return;
    setBlockingUserId(blockTarget.id);
    try {
      const res = await toggleAdminUserBlock(blockTarget.id, {
        isBlocked: !blockTarget.isBlocked,
        reason: blockReason.trim(),
      });
      setUsers((prev) =>
        prev.map((u) => (u.id === blockTarget.id ? { ...u, ...res.user } : u))
      );
      showToast(res.message || "User access updated", { type: "success" });
      setBlockTarget(null);
      setBlockReason("");
      loadOverview();
    } catch (error) {
      showToast(error.response?.data?.message || "Unable to update user status", { type: "error" });
    } finally {
      setBlockingUserId(null);
    }
  };

  const handleResetQuota = async (targetUser) => {
    setBusyActionId(targetUser.id);
    try {
      const res = await resetAdminUserQuota(targetUser.id);
      showToast(res.message || "Daily quota reset", { type: "success" });
      loadUsers(usersPagination.page, appliedSearch, userStatusFilter);
    } catch (error) {
      showToast(error.response?.data?.message || "Unable to reset quota", { type: "error" });
    } finally {
      setBusyActionId(null);
    }
  };

  const handleDeleteUser = async (userId) => {
    setBusyActionId(userId);
    try {
      await deleteAdminUser(userId);
      setConfirmDeleteUserId(null);
      showToast("User account and associated data deleted", { type: "success" });
      loadOverview();
      loadUsers(usersPagination.page, appliedSearch, userStatusFilter);
    } catch (error) {
      showToast(error.response?.data?.message || "Unable to delete user", { type: "error" });
    } finally {
      setBusyActionId(null);
    }
  };

  const handlePurgeCache = async () => {
    setPurgingCache(true);
    try {
      const res = await purgeAdminStaleCache();
      showToast(res.message || "Stale cache cleared", { type: "success" });
      loadUsage();
      loadOverview();
    } catch (error) {
      showToast(error.response?.data?.message || "Unable to purge cache", { type: "error" });
    } finally {
      setPurgingCache(false);
    }
  };

  const handleBugStatusChange = async (bugId, status) => {
    try {
      const res = await updateAdminBugStatus(bugId, status);
      setModeration((prev) => ({
        ...prev,
        bugReports: prev.bugReports.map((b) => (b._id === bugId ? res.bugReport : b)),
      }));
      showToast(`Bug marked as ${status.replace("_", " ")}`, { type: "success" });
      loadOverview();
    } catch (error) {
      showToast(error.response?.data?.message || "Unable to update bug status", { type: "error" });
    }
  };

  const handleDeleteBug = async (bugId) => {
    try {
      await deleteAdminBug(bugId);
      setModeration((prev) => ({
        ...prev,
        bugReports: prev.bugReports.filter((b) => b._id !== bugId),
      }));
      showToast("Bug report deleted", { type: "info" });
      loadOverview();
    } catch (error) {
      showToast(error.response?.data?.message || "Unable to delete bug", { type: "error" });
    }
  };

  const handleToggleReviewVisibility = async (review) => {
    try {
      const res = await toggleAdminReviewVisibility(review._id, !review.isPublic);
      setModeration((prev) => ({
        ...prev,
        reviews: prev.reviews.map((r) => (r._id === review._id ? res.review : r)),
      }));
      showToast(res.review.isPublic ? "Review visible in public feed" : "Review hidden from feed", {
        type: "success",
      });
    } catch (error) {
      showToast(error.response?.data?.message || "Unable to update review visibility", {
        type: "error",
      });
    }
  };

  const handleDeleteReview = async (reviewId) => {
    try {
      await deleteAdminReview(reviewId);
      setModeration((prev) => ({
        ...prev,
        reviews: prev.reviews.filter((r) => r._id !== reviewId),
      }));
      showToast("Review deleted", { type: "info" });
      loadOverview();
    } catch (error) {
      showToast(error.response?.data?.message || "Unable to delete review", { type: "error" });
    }
  };

  const mongoUsedPct =
    usageData?.databaseUsage?.mongo?.atlasFreeTierLimitBytes > 0
      ? Math.min(
          100,
          Math.round(
            (usageData.databaseUsage.mongo.totalSizeBytes /
              usageData.databaseUsage.mongo.atlasFreeTierLimitBytes) *
              100
          )
        )
      : 0;

  const maxCollectionCount = Math.max(
    1,
    ...((usageData?.databaseUsage?.collections || []).map((c) => c.count) || [1])
  );

  const alertSummary = usageData?.alerts || {
    thresholdPct: usageData?.limits?.alertThresholdPct ?? 90,
    recipient: usageData?.limits?.alertEmail || "",
    smtpConfigured: false,
    crossedCount: 0,
    recentAlertLogs: [],
  };

  const storageMeters = Array.isArray(usageData?.storageMeters) && usageData.storageMeters.length > 0
    ? usageData.storageMeters
    : usageData
      ? [
          {
            id: "mongo_storage",
            label: "MongoDB Atlas Storage",
            provider: "MongoDB",
            percentUsed: mongoUsedPct,
            usedLabel: formatBytes(usageData.databaseUsage?.mongo?.totalSizeBytes),
            limitLabel: formatBytes(usageData.databaseUsage?.mongo?.atlasFreeTierLimitBytes || 512 * 1024 * 1024),
            status: mongoUsedPct >= 90 ? "critical" : mongoUsedPct >= 65 ? "warning" : "healthy",
            source: "live",
            details: [
              `Data ${formatBytes(usageData.databaseUsage?.mongo?.dataSizeBytes)}`,
              `Indexes ${formatBytes(usageData.databaseUsage?.mongo?.indexSizeBytes)}`,
            ],
          },
        ]
      : [];

  const cloudinaryInfo = usageData?.cloudinaryUsage || usageData?.databaseUsage?.cloudinaryMedia || {};

  return (
    <div className={styles.shell}>
      <AppHeader />

      <main className={styles.page}>
        <div className={styles.container}>
          <div className={styles.heroRow}>
            <div>
              <span className={styles.eyebrow}>
                <ShieldAlert size={13} aria-hidden="true" /> ADMINISTRATOR CONSOLE
              </span>
              <h1>System Operations &amp; User Control</h1>
              <p>
                Manage accounts, suspend spammers immediately, monitor AI rate limits &amp; DB storage, and triage bug reports.
              </p>
            </div>

            <button
              type="button"
              className={styles.refreshBtn}
              onClick={() => {
                loadOverview();
                if (activeTab === "users") loadUsers(usersPagination.page);
                else if (activeTab === "usage") loadUsage();
                else loadModeration();
              }}
            >
              <RefreshCw size={14} />
              <span>Refresh Data</span>
            </button>
          </div>

          <section className={styles.kpiGrid} aria-label="Platform KPI overview">
            <div className={styles.kpiCard}>
              <div className={styles.kpiHead}>
                <span>Total Users</span>
                <Users size={16} className={styles.iconCyan} />
              </div>
              <strong>{loadingOverview ? "—" : overview?.totalUsers ?? 0}</strong>
              <small>
                {overview?.activeUsers ?? 0} active ·{" "}
                <span className={overview?.blockedUsers > 0 ? styles.textDanger : ""}>
                  {overview?.blockedUsers ?? 0} blocked
                </span>
              </small>
            </div>

            <div className={styles.kpiCard}>
              <div className={styles.kpiHead}>
                <span>AI Activity Today</span>
                <Sparkles size={16} className={styles.iconEmerald} />
              </div>
              <strong>{loadingOverview ? "—" : overview?.reportsToday ?? 0}</strong>
              <small>
                {overview?.uncachedReportsToday ?? 0} live Gemini · {overview?.cacheHitsToday ?? 0} cache hits
              </small>
            </div>

            <div className={styles.kpiCard}>
              <div className={styles.kpiHead}>
                <span>Total Reports Saved</span>
                <Activity size={16} className={styles.iconViolet} />
              </div>
              <strong>{loadingOverview ? "—" : overview?.totalReports ?? 0}</strong>
              <small>Daily quota cap: {overview?.dailyAiLimit ?? 15} / user</small>
            </div>

            <div className={styles.kpiCard}>
              <div className={styles.kpiHead}>
                <span>Bugs &amp; Reviews</span>
                <Bug size={16} className={styles.iconAmber} />
              </div>
              <strong>{loadingOverview ? "—" : overview?.openBugReports ?? 0}</strong>
              <small>open bugs · {overview?.totalReviews ?? 0} user reviews</small>
            </div>
          </section>

          <div className={styles.tabBar} role="tablist" aria-label="Admin sections">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "users"}
              className={`${styles.tabBtn} ${activeTab === "users" ? styles.tabActive : ""}`}
              onClick={() => setActiveTab("users")}
            >
              <Users size={15} />
              <span>Users &amp; Spam Control</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "usage"}
              className={`${styles.tabBtn} ${activeTab === "usage" ? styles.tabActive : ""}`}
              onClick={() => setActiveTab("usage")}
            >
              <Database size={15} />
              <span>API Limits &amp; Database Usage</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "moderation"}
              className={`${styles.tabBtn} ${activeTab === "moderation" ? styles.tabActive : ""}`}
              onClick={() => setActiveTab("moderation")}
            >
              <Bug size={15} />
              <span>Bugs &amp; Reviews</span>
            </button>
          </div>

          {activeTab === "users" && (
            <section className={styles.panel}>
              <div className={styles.usersToolbar}>
                <div className={styles.searchWrap}>
                  <Search size={15} />
                  <input
                    type="search"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Search user by name or email..."
                    aria-label="Search users"
                  />
                </div>

                <div className={styles.filterPills}>
                  {["all", "active", "blocked", "google", "local"].map((filter) => (
                    <button
                      key={filter}
                      type="button"
                      className={`${styles.filterChip} ${
                        userStatusFilter === filter ? styles.filterActive : ""
                      }`}
                      onClick={() => setUserStatusFilter(filter)}
                    >
                      {filter[0].toUpperCase() + filter.slice(1)}
                    </button>
                  ))}
                </div>
              </div>

              {loadingUsers ? (
                <div className={styles.stateBox}>Loading user directory...</div>
              ) : users.length === 0 ? (
                <div className={styles.stateBox}>No users matched this search/filter.</div>
              ) : (
                <div className={styles.tableWrap}>
                  <table className={styles.userTable}>
                    <thead>
                      <tr>
                        <th>User</th>
                        <th>Auth &amp; Role</th>
                        <th>Reports</th>
                        <th>Today AI Quota</th>
                        <th>Status</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {users.map((u) => {
                        const isSelf = String(u.id) === String(currentUser?.id);
                        const quotaPct = Math.min(
                          100,
                          Math.round((u.todayQuotaUsed / Math.max(1, u.dailyQuotaLimit)) * 100)
                        );
                        return (
                          <tr key={u.id} className={u.isBlocked ? styles.rowBlocked : ""}>
                            <td data-label="User">
                              <div className={styles.userCell}>
                                <span className={styles.userAvatar}>
                                  {u.photoURL ? (
                                    <img src={u.photoURL} alt="" />
                                  ) : (
                                    (u.displayName || u.username || "U").charAt(0).toUpperCase()
                                  )}
                                </span>
                                <div>
                                  <strong>{u.displayName || u.username}</strong>
                                  <span>{u.email}</span>
                                </div>
                              </div>
                            </td>
                            <td data-label="Auth & Role">
                              <div className={styles.badgesCol}>
                                <span className={styles.miniPill}>{u.authProvider}</span>
                                {u.role === "admin" && (
                                  <span className={`${styles.miniPill} ${styles.pillAdmin}`}>
                                    Admin
                                  </span>
                                )}
                              </div>
                            </td>
                            <td data-label="Reports">
                              <strong>{u.reportsCount}</strong>
                              <span className={styles.joinedSub}>
                                Joined {formatShortDate(u.createdAt)}
                              </span>
                            </td>
                            <td data-label="Daily Quota">
                              <div className={styles.quotaCell}>
                                <span>
                                  {u.todayQuotaUsed} / {u.dailyQuotaLimit}
                                </span>
                                <div className={styles.quotaTrack}>
                                  <div
                                    className={
                                      quotaPct >= 85 ? styles.quotaHigh : styles.quotaNormal
                                    }
                                    style={{ width: `${quotaPct}%` }}
                                  />
                                </div>
                              </div>
                            </td>
                            <td data-label="Status">
                              {u.isBlocked ? (
                                <div className={styles.statusStack}>
                                  <span className={`${styles.statusPill} ${styles.statusBlocked}`}>
                                    Blocked
                                  </span>
                                  {u.blockedReason && (
                                    <small title={u.blockedReason}>{u.blockedReason}</small>
                                  )}
                                </div>
                              ) : (
                                <span className={`${styles.statusPill} ${styles.statusActive}`}>
                                  Active
                                </span>
                              )}
                            </td>
                            <td data-label="Actions">
                              <div className={styles.rowActions}>
                                {!isSelf && u.role !== "admin" && (
                                  <>
                                    <button
                                      type="button"
                                      className={
                                        u.isBlocked ? styles.btnRestore : styles.btnBlock
                                      }
                                      onClick={() => {
                                        setBlockTarget(u);
                                        setBlockReason(u.blockedReason || "");
                                      }}
                                      disabled={busyActionId === u.id}
                                    >
                                      {u.isBlocked ? (
                                        <>
                                          <ShieldCheck size={13} />
                                          <span>Unblock</span>
                                        </>
                                      ) : (
                                        <>
                                          <Ban size={13} />
                                          <span>Block</span>
                                        </>
                                      )}
                                    </button>

                                    <button
                                      type="button"
                                      className={styles.btnGhost}
                                      onClick={() => handleResetQuota(u)}
                                      disabled={busyActionId === u.id}
                                      title="Reset today's daily AI quota"
                                    >
                                      <RotateCcw size={13} />
                                    </button>

                                    {confirmDeleteUserId === u.id ? (
                                      <button
                                        type="button"
                                        className={styles.btnDangerSolid}
                                        onClick={() => handleDeleteUser(u.id)}
                                        disabled={busyActionId === u.id}
                                      >
                                        Confirm
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        className={styles.btnGhostDanger}
                                        onClick={() => setConfirmDeleteUserId(u.id)}
                                        title="Permanently delete user"
                                      >
                                        <Trash2 size={13} />
                                      </button>
                                    )}
                                  </>
                                )}
                                {(isSelf || u.role === "admin") && (
                                  <span className={styles.protectedNote}>Protected</span>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {usersPagination.totalPages > 1 && (
                <div className={styles.pagination}>
                  <button
                    type="button"
                    disabled={usersPagination.page <= 1}
                    onClick={() => loadUsers(usersPagination.page - 1)}
                  >
                    <ChevronLeft size={14} /> Previous
                  </button>
                  <span>
                    Page {usersPagination.page} of {usersPagination.totalPages} ({usersPagination.total} users)
                  </span>
                  <button
                    type="button"
                    disabled={usersPagination.page >= usersPagination.totalPages}
                    onClick={() => loadUsers(usersPagination.page + 1)}
                  >
                    Next <ChevronRight size={14} />
                  </button>
                </div>
              )}
            </section>
          )}

          {activeTab === "usage" && (
            <section className={styles.usageStack}>
              {loadingUsage || !usageData ? (
                <div className={styles.stateBox}>Collecting live API limits and storage telemetry...</div>
              ) : (
                <>
                  <div
                    className={`${styles.autoMonitorNote} ${
                      alertSummary.crossedCount > 0 ? styles.autoMonitorDanger : ""
                    }`}
                  >
                    <div className={styles.autoMonitorMain}>
                      <BellRing size={14} />
                      <span>
                        {alertSummary.crossedCount > 0
                          ? `Alert: ${alertSummary.crossedCount} resource(s) reached >= ${alertSummary.thresholdPct}% capacity. Automatic Gmail alert dispatched to ${alertSummary.recipient || "configured admin email"}.`
                          : `Automatic Alerts Active: An email is automatically sent to ${alertSummary.recipient || "ADMIN_EMAILS"} whenever any storage, API rate limit, or server memory reaches ${alertSummary.thresholdPct}%.`}
                      </span>
                    </div>
                    {alertSummary.recentAlertLogs?.length > 0 && (
                      <div className={styles.alertLogsList}>
                        {alertSummary.recentAlertLogs.slice(0, 3).map((entry, idx) => (
                          <span key={`${entry.metricKey}-${idx}`} className={styles.alertLogChip}>
                            {entry.resourceName} · {entry.percentUsed}% ({formatShortDateTime(entry.at)})
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Per-Storage & Service Capacity Bars */}
                  <div className={styles.storageMetersGrid}>
                    {storageMeters.map((meter) => {
                      const pct = Math.min(100, Math.max(0, Number(meter.percentUsed) || 0));
                      const isCritical = meter.status === "critical" || pct >= alertSummary.thresholdPct;
                      const isWarning = !isCritical && (meter.status === "warning" || pct >= 65);
                      return (
                        <article
                          key={meter.id}
                          className={`${styles.meterCard} ${isCritical ? styles.meterCardCritical : ""}`}
                        >
                          <div className={styles.meterCardTop}>
                            <div>
                              <span className={styles.meterProvider}>{meter.provider}</span>
                              <h3>{meter.label}</h3>
                            </div>
                            <span
                              className={`${styles.statusPill} ${
                                isCritical
                                  ? styles.statusBlocked
                                  : isWarning
                                    ? styles.statusWarn
                                    : styles.statusActive
                              }`}
                            >
                              {pct}%
                            </span>
                          </div>

                          <div className={styles.meterNumbers}>
                            <strong>{meter.usedLabel}</strong>
                            <span>of {meter.limitLabel}</span>
                          </div>

                          <div className={styles.storageTrack}>
                            <div
                              className={
                                isCritical
                                  ? styles.meterDanger
                                  : isWarning
                                    ? styles.meterWarn
                                    : styles.meterGood
                              }
                              style={{ width: `${Math.max(2, pct)}%` }}
                            />
                          </div>

                          <div className={styles.meterMetaRow}>
                            <span className={styles.meterDetailText}>{meter.source}</span>
                            {meter.details?.slice(0, 2).map((detail) => (
                              <span key={detail} className={styles.meterDetailText}>
                                · {detail}
                              </span>
                            ))}
                          </div>
                        </article>
                      );
                    })}
                  </div>

                  <div className={styles.usageGrid}>
                    <div className={styles.panel}>
                      <div className={styles.panelHead}>
                        <div>
                          <span className={styles.panelEyebrow}>
                            <Cpu size={14} /> API &amp; GEMINI QUOTAS
                          </span>
                          <h2>AI Rate Limits &amp; Endpoint Usage</h2>
                        </div>
                        <span className={styles.miniPill}>
                          Cache TTL: {usageData.apiUsage.aiCacheDays}d
                        </span>
                      </div>

                      <div className={styles.statMiniGrid}>
                        <div className={styles.statMiniBox}>
                          <span>Daily Cap / User</span>
                          <strong>{usageData.apiUsage.dailyAiReportLimit}</strong>
                        </div>
                        <div className={styles.statMiniBox}>
                          <span>Global Gemini Cap / Day</span>
                          <strong>{usageData.apiUsage.dailyGeminiGlobalLimit ?? 250}</strong>
                        </div>
                        <div className={styles.statMiniBox}>
                          <span>Live Gemini Calls (Today)</span>
                          <strong>{usageData.apiUsage.jobStats.uncachedAiCallsToday}</strong>
                        </div>
                        <div className={styles.statMiniBox}>
                          <span>Cache Hits Saved (Today)</span>
                          <strong>{usageData.apiUsage.jobStats.cachedHitsToday}</strong>
                        </div>
                      </div>

                      <div className={styles.subBlock}>
                        <h3>Gemini Failover Model Chain</h3>
                        <div className={styles.chipRow}>
                          {usageData.apiUsage.geminiModels.map((model, idx) => (
                            <span key={model} className={styles.modelChip}>
                              #{idx + 1} {model}
                            </span>
                          ))}
                        </div>
                      </div>

                      <div className={styles.subBlock}>
                        <h3>Endpoint Rate Limiters</h3>
                        <div className={styles.miniTableWrap}>
                          <table className={styles.compactTable}>
                            <thead>
                              <tr>
                                <th>Scope</th>
                                <th>Limit / Window</th>
                                <th>Hits</th>
                                <th>Peak %</th>
                                <th>429</th>
                              </tr>
                            </thead>
                            <tbody>
                              {usageData.apiUsage.rateLimiters.map((rl) => {
                                const peakPct = Number(rl.peakUsagePct) || 0;
                                return (
                                  <tr key={rl.namespace}>
                                    <td data-label="Scope">
                                      <code>{rl.namespace}</code>
                                    </td>
                                    <td data-label="Limit / Window">
                                      {rl.maxRequestsPerWindow} / {rl.windowMinutes}m
                                    </td>
                                    <td data-label="Hits">{rl.totalRequests}</td>
                                    <td
                                      data-label="Peak %"
                                      className={
                                        peakPct >= alertSummary.thresholdPct ? styles.textDanger : ""
                                      }
                                    >
                                      {peakPct}%
                                    </td>
                                    <td
                                      data-label="429"
                                      className={rl.blockedRequests > 0 ? styles.textDanger : ""}
                                    >
                                      {rl.blockedRequests}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>

                      {usageData.apiUsage.topConsumersToday?.length > 0 && (
                        <div className={styles.subBlock}>
                          <h3>Top AI Consumers Today</h3>
                          <div className={styles.consumerList}>
                            {usageData.apiUsage.topConsumersToday.map((c) => (
                              <div key={c.userId} className={styles.consumerItem}>
                                <div>
                                  <strong>{c.name}</strong>
                                  <span>{c.email}</span>
                                </div>
                                <strong>
                                  {c.used} / {c.limit}
                                </strong>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    <div className={styles.panel}>
                      <div className={styles.panelHead}>
                        <div>
                          <span className={styles.panelEyebrow}>
                            <HardDrive size={14} /> DATABASE &amp; MEDIA STORAGE
                          </span>
                          <h2>Infrastructure &amp; Collections</h2>
                        </div>

                        <button
                          type="button"
                          className={styles.purgeBtn}
                          onClick={handlePurgeCache}
                          disabled={purgingCache}
                        >
                          <Trash2 size={13} />
                          <span>{purgingCache ? "Purging..." : "Purge AI Cache"}</span>
                        </button>
                      </div>

                      <div className={styles.infraSplit}>
                        <div className={styles.infraCard}>
                          <span>Redis Store</span>
                          <strong>{usageData.databaseUsage.redis.status}</strong>
                          <small>
                            {usageData.databaseUsage.redis.totalKeys} keys ·{" "}
                            {usageData.databaseUsage.redis.usedMemoryHuman}
                          </small>
                        </div>
                        <div className={styles.infraCard}>
                          <span>Cloudinary Media</span>
                          <strong>
                            {cloudinaryInfo.plan
                              ? `${cloudinaryInfo.plan} Plan`
                              : cloudinaryInfo.configured
                                ? "Configured"
                                : "Not Configured"}
                          </strong>
                          <small>
                            Bug media: {formatBytes(cloudinaryInfo.bugAttachmentBytes || 0)} (
                            {cloudinaryInfo.bugAttachmentFiles || 0} files)
                            {cloudinaryInfo.rateLimitAllowed
                              ? ` · API ${cloudinaryInfo.rateLimitRemaining}/${cloudinaryInfo.rateLimitAllowed}`
                              : ""}
                          </small>
                        </div>
                      </div>

                      <div className={styles.subBlock}>
                        <h3>Document Counts per Collection</h3>
                        <div className={styles.collectionBars}>
                          {usageData.databaseUsage.collections.map((col) => {
                            const w = Math.max(4, Math.round((col.count / maxCollectionCount) * 100));
                            return (
                              <div key={col.name} className={styles.collectionRow}>
                                <span className={styles.collectionName}>{col.label}</span>
                                <div className={styles.collectionTrack}>
                                  <div style={{ width: `${w}%` }} />
                                </div>
                                <strong className={styles.collectionCount}>{col.count}</strong>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </section>
          )}

          {activeTab === "moderation" && (
            <section className={styles.moderationGrid}>
              {loadingModeration ? (
                <div className={styles.stateBox}>Loading bug reports and user reviews...</div>
              ) : (
                <>
                  <div className={styles.panel}>
                    <div className={styles.panelHead}>
                      <div>
                        <span className={styles.panelEyebrow}>
                          <Bug size={14} /> BUG REPORTS TRIAGE
                        </span>
                        <h2>Submitted Bug Reports ({moderation.bugReports.length})</h2>
                      </div>
                    </div>

                    {moderation.bugReports.length === 0 ? (
                      <div className={styles.stateBox}>
                        <CheckCircle2 size={20} /> No bug reports in queue.
                      </div>
                    ) : (
                      <div className={styles.modList}>
                        {moderation.bugReports.map((bug) => (
                          <article key={bug._id} className={styles.modCard}>
                            <div className={styles.modCardTop}>
                              <div className={styles.badgesCol}>
                                <span className={`${styles.miniPill} ${styles[`sev-${bug.severity}`]}`}>
                                  {bug.severity}
                                </span>
                                <span className={styles.miniPill}>{bug.category}</span>
                                {bug.environment?.viewport && (
                                  <code>{bug.environment.viewport}</code>
                                )}
                              </div>

                              <div className={styles.modControls}>
                                <select
                                  aria-label={`Status for ${bug.title}`}
                                  value={bug.status}
                                  onChange={(e) => handleBugStatusChange(bug._id, e.target.value)}
                                >
                                  <option value="open">Open</option>
                                  <option value="in_review">In Review</option>
                                  <option value="resolved">Resolved</option>
                                </select>
                                <button
                                  type="button"
                                  className={styles.btnGhostDanger}
                                  onClick={() => handleDeleteBug(bug._id)}
                                  aria-label={`Delete bug ${bug.title}`}
                                >
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            </div>

                            <h3>{bug.title}</h3>
                            <p>{bug.description}</p>
                            <small className={styles.reporterLine}>
                              By {bug.reporterName || "User"} ({bug.reporterEmail || "—"}) · Route{" "}
                              <code>{bug.environment?.routePath || "/"}</code>
                            </small>

                            {bug.attachments?.length > 0 && (
                              <div className={styles.bugMediaRow}>
                                {bug.attachments.map((att, idx) =>
                                  att.resourceType === "video" ? (
                                    <video key={idx} src={att.url} controls muted />
                                  ) : (
                                    <a key={idx} href={att.url} target="_blank" rel="noreferrer">
                                      <img src={att.url} alt={att.originalName || "Screenshot"} />
                                    </a>
                                  )
                                )}
                              </div>
                            )}
                          </article>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className={styles.panel}>
                    <div className={styles.panelHead}>
                      <div>
                        <span className={styles.panelEyebrow}>
                          <Star size={14} /> REVIEW MODERATION
                        </span>
                        <h2>Candidate Reviews ({moderation.reviews.length})</h2>
                      </div>
                    </div>

                    {moderation.reviews.length === 0 ? (
                      <div className={styles.stateBox}>No candidate reviews submitted yet.</div>
                    ) : (
                      <div className={styles.modList}>
                        {moderation.reviews.map((rev) => (
                          <article key={rev._id} className={styles.modCard}>
                            <div className={styles.modCardTop}>
                              <div className={styles.badgesCol}>
                                <span className={styles.starBadge}>{rev.rating} ★</span>
                                <span className={styles.miniPill}>
                                  {rev.isPublic ? "Public" : "Hidden"}
                                </span>
                                <span className={styles.miniPill}>{rev.category}</span>
                              </div>

                              <div className={styles.modControls}>
                                <button
                                  type="button"
                                  className={styles.btnGhost}
                                  onClick={() => handleToggleReviewVisibility(rev)}
                                  title={rev.isPublic ? "Hide review from users" : "Make review public"}
                                >
                                  {rev.isPublic ? <EyeOff size={13} /> : <Eye size={13} />}
                                  <span>{rev.isPublic ? "Hide" : "Show"}</span>
                                </button>
                                <button
                                  type="button"
                                  className={styles.btnGhostDanger}
                                  onClick={() => handleDeleteReview(rev._id)}
                                  aria-label={`Delete review by ${rev.authorName}`}
                                >
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            </div>

                            {rev.headline && <h3>{rev.headline}</h3>}
                            <p>{rev.comment}</p>
                            <small className={styles.reporterLine}>
                              By {rev.authorName} · {rev.authorRole || "Candidate"}
                            </small>
                          </article>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </section>
          )}
        </div>

        {blockTarget && (
          <div
            className={styles.modalBackdrop}
            role="presentation"
            onClick={() => {
              if (!blockingUserId) setBlockTarget(null);
            }}
          >
            <form
              className={styles.modalCard}
              role="dialog"
              aria-modal="true"
              aria-labelledby="block-modal-title"
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleConfirmBlock}
            >
              <div className={styles.modalHead}>
                <h2 id="block-modal-title">
                  {blockTarget.isBlocked ? "Unblock User Account?" : "Block Spamming User?"}
                </h2>
                <button
                  type="button"
                  className={styles.btnGhost}
                  onClick={() => setBlockTarget(null)}
                  disabled={Boolean(blockingUserId)}
                  aria-label="Close block modal"
                >
                  <X size={16} />
                </button>
              </div>
              <p>
                Target: <strong>{blockTarget.email}</strong>
                {!blockTarget.isBlocked &&
                  " — Blocking revokes all active JWT and refresh sessions immediately."}
              </p>

              {!blockTarget.isBlocked && (
                <div className={styles.modalField}>
                  <label htmlFor="block-reason-input">Suspension Reason (shown on login)</label>
                  <input
                    id="block-reason-input"
                    type="text"
                    maxLength={300}
                    value={blockReason}
                    onChange={(e) => setBlockReason(e.target.value)}
                    placeholder="e.g., Automated request spamming"
                  />
                </div>
              )}

              <div className={styles.modalActions}>
                <button
                  type="button"
                  className={styles.btnGhost}
                  onClick={() => setBlockTarget(null)}
                  disabled={Boolean(blockingUserId)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className={blockTarget.isBlocked ? styles.btnRestore : styles.btnDangerSolid}
                  disabled={Boolean(blockingUserId)}
                >
                  {blockingUserId
                    ? "Applying..."
                    : blockTarget.isBlocked
                      ? "Restore User Access"
                      : "Confirm Block User"}
                </button>
              </div>
            </form>
          </div>
        )}
      </main>
    </div>
  );
}
