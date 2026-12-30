import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { AuthContext } from "../../auth/auth.context.definition.js";
import { InterviewProvider } from "../interview.context.jsx";
import { ThemeProvider } from "../../../context/ThemeContext.jsx";
import ThemeToggle from "../../../components/ThemeToggle.jsx";
import Home from "./Home.jsx";
import InterviewReport from "./interview.jsx";
import History from "./History.jsx";
import ProfilePage from "../../auth/pages/Profile.jsx";
import ErrorBoundary from "../../../components/ErrorBoundary.jsx";
import LoadingScreen from "../../../components/LoadingScreen.jsx";
import { ToastProvider } from "../../../components/ToastContext.jsx";
import { useToast } from "../../../components/toast.context.js";
import FeedbackModal from "../../feedback/FeedbackModal.jsx";
import ReviewsBoard from "../../../components/ReviewsBoard.jsx";
import AppHeader from "../../../components/AppHeader.jsx";
import { FeedbackContext } from "../../feedback/feedback.context.js";
import AdminDashboard from "../../admin/pages/AdminDashboard.jsx";
import AdminRoute from "../../auth/components/AdminRoute.jsx";
import * as adminApi from "../../admin/services/admin.api.js";
import * as feedbackApi from "../../feedback/services/feedback.api.js";
import * as interviewApi from "../services/interview.api.js";

vi.mock("../../admin/services/admin.api.js", () => ({
  getAdminOverview: vi.fn(),
  getAdminUsers: vi.fn(),
  toggleAdminUserBlock: vi.fn(),
  resetAdminUserQuota: vi.fn(),
  deleteAdminUser: vi.fn(),
  getAdminSystemUsage: vi.fn(),
  purgeAdminStaleCache: vi.fn(),
  getAdminFeedbackModeration: vi.fn(),
  updateAdminBugStatus: vi.fn(),
  deleteAdminBug: vi.fn(),
  toggleAdminReviewVisibility: vi.fn(),
  deleteAdminReview: vi.fn(),
}));

vi.mock("../../feedback/services/feedback.api.js", () => ({
  getPublicReviews: vi.fn(),
  getMyReview: vi.fn(),
  saveReview: vi.fn(),
  deleteMyReview: vi.fn(),
  getMyBugReports: vi.fn(),
  deleteBugReport: vi.fn(),
  submitBugReport: vi.fn(),
}));

vi.mock("../services/interview.api.js", () => ({
  generateInterviewReport: vi.fn(),
  getInterviewReportById: vi.fn(),
  getAllInterviewReports: vi.fn(),
  getInterviewAnalytics: vi.fn(),
  deleteInterviewReport: vi.fn(),
  updateReportProgress: vi.fn(),
  practiceMockQuestion: vi.fn(),
  getReportJobStatus: vi.fn(),
}));

const sampleUser = {
  id: "u-1",
  username: "atul",
  email: "atul@example.com",
  displayName: "Atul Kumar",
  photoURL: "",
  authProvider: "local",
  defaultSelfDescription: "Full-stack Node.js and React engineer",
  hasSavedResume: true,
  savedResumeName: "atul-resume.pdf",
  preferredExperienceLevel: "mid",
};

const sampleReport = {
  _id: "rep-1",
  candidateName: "Atul Kumar",
  position: "Backend Engineer",
  experienceLevel: "mid",
  focusMode: "system_design",
  matchScore: 86,
  interviewerFeedback: "Solid Node.js fundamentals and strong API design instincts.",
  createdAt: "2026-12-01T10:00:00.000Z",
  technicalQuestions: [
    {
      question: "How does Redis prevent rate-limit race conditions?",
      topic: "Caching",
      difficulty: "medium",
      reason: "JD mentions distributed API protection",
      intention: "Check atomic Redis execution understanding",
      answer: "Atomic Lua scripts execute INCR and EXPIRE together on the Redis single thread.",
    },
  ],
  behavioralQuestions: [
    {
      question: "Tell me about a production bug you debugged.",
      category: "Ownership",
      reason: "Evaluates debugging rigor",
      intention: "Look for STAR structure and root-cause isolation",
      answer: "I isolated an SSE reconnection loop by inspecting server logs and adding event deduping.",
    },
  ],
  skillGaps: [{ skill: "Kubernetes", severity: "medium" }],
  preparationPlan: [
    { day: 1, focus: "Distributed Caching", tasks: ["Review Redis Lua scripting"] },
  ],
  completedTasks: [],
  practiceAttempts: [],
  atsAnalysis: {
    atsScore: 84,
    matchedKeywords: ["Node.js", "Redis"],
    missingKeywords: ["Kubernetes"],
    bulletRewrites: [
      {
        original: "Made backend APIs faster with cache.",
        improved: "Reduced p95 API latency by introducing Redis read caching and TTL invalidation.",
        reason: "Adds clear engineering action and architectural specificity.",
      },
      {
        original: "Built authentication flow.",
        improved: "Engineered rotating HttpOnly refresh sessions with replay detection.",
        reason: "Highlights security depth.",
      },
    ],
  },
};

function renderWithProviders(ui, { initialEntries = ["/dashboard"], user = sampleUser } = {}) {
  const authValue = {
    user,
    setUser: vi.fn(),
    initializing: false,
    loading: false,
    actionLoading: false,
    setActionLoading: vi.fn(),
  };

  return render(
    <ThemeProvider initialTheme="dark">
      <AuthContext.Provider value={authValue}>
        <InterviewProvider>
          <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
        </InterviewProvider>
      </AuthContext.Provider>
    </ThemeProvider>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  document.documentElement.removeAttribute("data-theme");
});

describe("Tier 2, 3, and 4 Frontend UI Flows", () => {
  it("Home workspace supports 1-click saved profile and experience/focus customization", () => {
    renderWithProviders(<Home />);

    expect(screen.getByText(/Saved Candidate Profile/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Experience Level/i)).toHaveValue("mid");
    expect(screen.getByLabelText(/Round Focus/i)).toHaveValue("full");

    fireEvent.click(screen.getByRole("button", { name: /Use Saved Profile/i }));
    expect(screen.getByLabelText(/Self Description/i)).toHaveValue(
      "Full-stack Node.js and React engineer"
    );
    expect(screen.getByText(/Using saved profile resume/i)).toBeInTheDocument();
  });

  it("InterviewReport hides sample answers initially and exposes Practice & View Sample Answer options", async () => {
    interviewApi.getInterviewReportById.mockResolvedValue({ interviewReport: sampleReport });

    renderWithProviders(
      <Routes>
        <Route path="/interview/:id" element={<InterviewReport />} />
      </Routes>,
      { initialEntries: ["/interview/rep-1"] }
    );

    expect(await screen.findByText("Backend Engineer")).toBeInTheDocument();
    const hiddenAnswerText = /Atomic Lua scripts execute INCR and EXPIRE/i;
    expect(screen.queryByText(hiddenAnswerText)).not.toBeInTheDocument();

    fireEvent.click(screen.getAllByRole("button", { name: /View Sample Answer/i })[0]);
    expect(screen.getByText(hiddenAnswerText)).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole("button", { name: /Hide Sample Answer/i })[0]);
    expect(screen.queryByText(hiddenAnswerText)).not.toBeInTheDocument();

    fireEvent.click(screen.getAllByRole("button", { name: /Practice Answer/i })[0]);
    expect(screen.getByText(/Interactive Mock Practice/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /ATS Resume Check & Bullet Rewrites/i }));
    expect(screen.getByText(/Reduced p95 API latency/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Redis" }));
    expect(screen.getByText(/Highlighting bullets mentioning/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Clear focus/i }));
    expect(screen.queryByText(/Highlighting bullets mentioning/i)).not.toBeInTheDocument();
  });

  it("History page renders Readiness Analytics Dashboard alongside saved reports", async () => {
    interviewApi.getAllInterviewReports.mockResolvedValue({
      interviewReports: [
        {
          _id: "rep-1",
          position: "Backend Engineer",
          matchScore: 86,
          experienceLevel: "mid",
          focusMode: "system_design",
          jobDescription: "Build scalable APIs",
          createdAt: "2026-12-01T10:00:00.000Z",
        },
      ],
      pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
    });
    interviewApi.getInterviewAnalytics.mockResolvedValue({
      analytics: {
        totalReports: 2,
        averageMatchScore: 84,
        bestMatchScore: 88,
        latestMatchScore: 88,
        scoreDelta: 8,
        scoreTrend: [
          { id: "r0", position: "SDE", matchScore: 80, createdAt: "2026-11-30T10:00:00.000Z" },
          { id: "r1", position: "Backend", matchScore: 88, createdAt: "2026-12-01T10:00:00.000Z" },
        ],
        tasksCompleted: 3,
        totalTasks: 5,
        completionRate: 60,
        questionsPracticed: 4,
        averagePracticeScore: 87,
        topSkillGaps: [{ skill: "Redis", count: 2, highCount: 1, highestSeverity: "high" }],
      },
    });

    renderWithProviders(<History />, { initialEntries: ["/history"] });

    await waitFor(() => {
      expect(screen.getByText("84%")).toBeInTheDocument();
    });
    expect(screen.getByText(/\+8% latest/i)).toBeInTheDocument();
    expect(screen.getByText(/Match Score Trend/i)).toBeInTheDocument();
    expect(screen.getAllByText("Redis").length).toBeGreaterThan(0);

    const orbitBtn = screen.getByRole("button", { name: "3D Orbit" });
    const listBtn = screen.getByRole("button", { name: "List" });
    expect(orbitBtn).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(listBtn);
    expect(listBtn).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Redis")).toBeInTheDocument();
  });

  it("Profile page exposes Session Security and Danger Zone deletion controls", () => {
    renderWithProviders(<ProfilePage />, { initialEntries: ["/profile"] });

    expect(screen.getByRole("button", { name: /Sign Out All Devices/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Delete Account/i }));

    expect(screen.getByLabelText(/Current Password/i)).toBeInTheDocument();
    expect(screen.getByPlaceholderText("DELETE")).toBeInTheDocument();
  });

  it("ErrorBoundary renders fallback recovery UI when a child throws", () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    function Bomb() {
      throw new Error("Simulated render crash");
    }

    render(
      <ErrorBoundary>
        <Bomb />
      </ErrorBoundary>
    );

    expect(screen.getByRole("alert")).toHaveTextContent(/Something went wrong/i);
    expect(screen.getByRole("button", { name: /Reload Page/i })).toBeInTheDocument();
    consoleSpy.mockRestore();
  });

  it("LoadingScreen shows live SSE progress fallback cleanly without WebGL in jsdom", () => {
    render(<LoadingScreen message="Analyzing resume" progress={65} stage="Generating questions" />);
    expect(screen.getByText("Analyzing resume")).toBeInTheDocument();
    expect(screen.getByText("65%")).toBeInTheDocument();
    expect(screen.getByText("Generating questions")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "65");
  });

  it("ToastProvider renders and dismisses toast feedback cleanly", () => {
    function ToastTrigger() {
      const { showToast } = useToast();
      return (
        <button type="button" onClick={() => showToast("Profile applied cleanly", { type: "success" })}>
          Trigger Toast
        </button>
      );
    }

    render(
      <ToastProvider>
        <ToastTrigger />
      </ToastProvider>
    );

    fireEvent.click(screen.getByRole("button", { name: "Trigger Toast" }));
    expect(screen.getByRole("status")).toHaveTextContent("Profile applied cleanly");

    fireEvent.click(screen.getByRole("button", { name: /Dismiss notification/i }));
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("FeedbackModal submits reviews with stable star clicks and bug reports cleanly", async () => {
    feedbackApi.getMyReview.mockResolvedValue({ review: null });
    feedbackApi.submitBugReport.mockResolvedValue({ bugReport: { _id: "b-1", status: "open" } });
    feedbackApi.getMyBugReports.mockResolvedValue({
      bugReports: [
        { _id: "b-1", title: "Clip playback bug", severity: "high", status: "open", description: "Attached clip", attachments: [] },
      ],
    });

    const origCreateUrl = URL.createObjectURL;
    const origRevokeUrl = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn(() => "blob:mock-media");
    URL.revokeObjectURL = vi.fn();

    try {
      const onClose = vi.fn();
      renderWithProviders(<FeedbackModal initialTab="review" onClose={onClose} />);

      expect(screen.getByRole("dialog")).toBeInTheDocument();
      const threeStar = screen.getByRole("radio", { name: "3 stars" });
      fireEvent.click(threeStar);
      expect(threeStar).toHaveAttribute("aria-checked", "true");

      fireEvent.click(screen.getByRole("tab", { name: /Report a Bug/i }));
      const fileInput = document.querySelector('input[type="file"][multiple]');
      const mockImage = new File(["pngdata"], "bug.png", { type: "image/png" });
      fireEvent.change(fileInput, { target: { files: [mockImage] } });

      expect(screen.getByText("bug.png")).toBeInTheDocument();

      fireEvent.change(screen.getByLabelText(/Issue Title/i), { target: { value: "Clip playback bug" } });
      fireEvent.change(screen.getByLabelText(/What happened/i), {
        target: { value: "Attached screenshot showing UI clipping on tablet." },
      });
      fireEvent.click(screen.getByRole("button", { name: /Submit Bug Report/i }));

      await waitFor(() => {
        expect(feedbackApi.submitBugReport).toHaveBeenCalled();
      });
      expect(await screen.findByText("Clip playback bug")).toBeInTheDocument();
    } finally {
      URL.createObjectURL = origCreateUrl;
      URL.revokeObjectURL = origRevokeUrl;
    }
  });

  it("ReviewsBoard and FeedbackModal All Reviews tab render Flipkart-style 1-5 star breakdown", async () => {
    feedbackApi.getPublicReviews.mockResolvedValue({
      averageRating: 4.6,
      totalReviews: 14,
      ratingBreakdown: { 5: 10, 4: 2, 3: 1, 2: 0, 1: 1 },
      filteredCount: 14,
      totalPages: 2,
      reviews: [
        {
          _id: "r-1",
          authorName: "Riya Sharma",
          authorRole: "Frontend Developer",
          rating: 5,
          category: "ui_ux",
          headline: "Clean 3D workspace",
          comment: "Super responsive UI and accurate mock follow-ups.",
        },
      ],
    });

    const { unmount } = renderWithProviders(<ReviewsBoard compact showActions={false} />);
    expect(await screen.findByText("4.6")).toBeInTheDocument();
    expect(screen.getByText(/14 Ratings & Reviews/i)).toBeInTheDocument();
    expect(screen.getByTitle(/Filter by 5-star reviews \(10\)/i)).toBeInTheDocument();
    unmount();

    feedbackApi.getMyReview.mockResolvedValue({ review: null });
    renderWithProviders(<FeedbackModal initialTab="community" onClose={vi.fn()} />);
    expect(await screen.findByText("Riya Sharma")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /5★ \(10\)/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /5★ \(10\)/i }));
    await waitFor(() => {
      expect(feedbackApi.getPublicReviews).toHaveBeenLastCalledWith(
        expect.objectContaining({ rating: 5, page: 1 })
      );
    });
  });

  it("AdminRoute blocks non-admins and AdminDashboard manages users, quotas, and DB usage", async () => {
    renderWithProviders(
      <Routes>
        <Route
          path="/admin"
          element={
            <AdminRoute>
              <div>Admin Secret</div>
            </AdminRoute>
          }
        />
        <Route path="/dashboard" element={<div>Regular Workspace</div>} />
      </Routes>,
      { initialEntries: ["/admin"], user: { ...sampleUser, role: "user" } }
    );
    expect(screen.getByText("Regular Workspace")).toBeInTheDocument();

    adminApi.getAdminOverview.mockResolvedValue({
      overview: {
        totalUsers: 10,
        blockedUsers: 1,
        activeUsers: 9,
        totalReports: 40,
        openBugReports: 2,
        totalReviews: 6,
        reportsToday: 5,
        cacheHitsToday: 2,
        uncachedReportsToday: 3,
        dailyAiLimit: 15,
      },
    });
    adminApi.getAdminUsers.mockResolvedValue({
      users: [
        {
          id: "u-spam",
          username: "spammer",
          email: "spam@example.com",
          displayName: "Spammer",
          authProvider: "local",
          role: "user",
          isBlocked: false,
          blockedReason: "",
          reportsCount: 4,
          todayQuotaUsed: 14,
          dailyQuotaLimit: 15,
        },
      ],
      pagination: { page: 1, totalPages: 1, total: 1 },
    });
    adminApi.toggleAdminUserBlock.mockResolvedValue({
      message: "User blocked",
      user: { id: "u-spam", isBlocked: true, blockedReason: "Flooding API" },
    });
    adminApi.getAdminSystemUsage.mockResolvedValue({
      limits: {
        dailyAiReportLimit: 15,
        dailyGeminiGlobalLimit: 250,
        mongoStorageLimitMb: 512,
        cloudinaryStorageLimitMb: 1024,
        cloudinaryBandwidthLimitMb: 25600,
        redisMemoryLimitMb: 30,
        alertThresholdPct: 90,
        alertEmail: "author@gmail.com",
      },
      storageMeters: [
        {
          id: "mongo_storage",
          label: "MongoDB Atlas Storage",
          provider: "MongoDB",
          percentUsed: 12,
          usedLabel: "60.00 MB",
          limitLabel: "512.00 MB",
          status: "healthy",
          source: "live",
          details: ["Data 50 MB", "Indexes 10 MB"],
        },
        {
          id: "cloudinary_storage",
          label: "Cloudinary Media Storage",
          provider: "Cloudinary",
          percentUsed: 94,
          usedLabel: "962.00 MB",
          limitLabel: "1.00 GB",
          status: "critical",
          source: "live",
          details: ["142 media resources"],
          recommendation: "Purge older bug videos or raise Cloudinary Storage limit.",
        },
        {
          id: "redis_memory",
          label: "Redis Memory Store",
          provider: "Redis",
          percentUsed: 5,
          usedLabel: "1.40 MB",
          limitLabel: "30.00 MB",
          status: "healthy",
          source: "live",
          details: ["18 keys"],
        },
      ],
      cloudinaryUsage: {
        configured: true,
        source: "live",
        plan: "Free",
        bugAttachmentFiles: 2,
        bugAttachmentBytes: 1048576,
        rateLimitAllowed: 500,
        rateLimitRemaining: 498,
      },
      alerts: {
        thresholdPct: 90,
        recipient: "author@gmail.com",
        smtpConfigured: true,
        crossedCount: 1,
        recentAlertLogs: [
          {
            metricKey: "cloudinary_storage",
            resourceName: "Cloudinary Media Storage",
            percentUsed: 94,
            thresholdPct: 90,
            recipient: "author@gmail.com",
            sent: true,
            at: "2026-12-08T03:00:00.000Z",
          },
        ],
      },
      apiUsage: {
        dailyAiReportLimit: 15,
        dailyGeminiGlobalLimit: 250,
        aiCacheDays: 7,
        geminiModels: ["gemini-3.5-flash-lite"],
        jobStats: { uncachedAiCallsToday: 3, cachedHitsToday: 2, failedToday: 0 },
        rateLimiters: [
          {
            namespace: "interview",
            maxRequestsPerWindow: 20,
            windowMinutes: 15,
            totalRequests: 11,
            blockedRequests: 1,
            peakCount: 18,
            peakUsagePct: 90,
          },
        ],
        topConsumersToday: [],
      },
      databaseUsage: {
        mongo: {
          connected: true,
          dataSizeBytes: 5242880,
          indexSizeBytes: 1048576,
          totalSizeBytes: 6291456,
          atlasFreeTierLimitBytes: 536870912,
          objects: 120,
        },
        redis: { status: "ready", totalKeys: 18, usedMemoryHuman: "1.4M" },
        cloudinaryMedia: { configured: true, bugAttachmentFiles: 2, bugAttachmentBytes: 1048576 },
        collections: [{ name: "users", label: "Users", count: 10 }],
      },
    });
    renderWithProviders(<AdminDashboard />, {
      initialEntries: ["/admin"],
      user: { ...sampleUser, role: "admin" },
    });

    expect(await screen.findByText("spam@example.com")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Block$/i }));
    fireEvent.change(screen.getByLabelText(/Suspension Reason/i), {
      target: { value: "Flooding API" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Confirm Block User/i }));

    await waitFor(() => {
      expect(adminApi.toggleAdminUserBlock).toHaveBeenCalledWith("u-spam", {
        isBlocked: true,
        reason: "Flooding API",
      });
    });

    fireEvent.click(screen.getByRole("tab", { name: /API Limits & Database Usage/i }));
    expect(await screen.findByText(/gemini-3\.5-flash-lite/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Cloudinary Media Storage/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/1\.4M/i)).toBeInTheDocument();
    expect(screen.getAllByText(/author@gmail\.com/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByRole("button", { name: /Send Test Alert/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Save Limits & Alert Rules/i })).not.toBeInTheDocument();
  });

  it("ThemeProvider & ThemeToggle switch themes instantly, persist to localStorage, and honor system preference", () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query) => ({
      matches: query === "(prefers-color-scheme: light)",
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));

    try {
      const { unmount } = render(
        <ThemeProvider>
          <ThemeToggle showLabel />
        </ThemeProvider>
      );

      // Without stored localStorage preference, system light mode is automatically applied.
      expect(document.documentElement.getAttribute("data-theme")).toBe("light");
      expect(screen.getByRole("button", { name: /Switch to dark mode/i })).toBeInTheDocument();

      fireEvent.click(screen.getByTestId("theme-toggle"));
      expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
      expect(window.localStorage.getItem("rprep-theme")).toBe("dark");

      unmount();

      // Stored user preference overrides system light preference on reload/remount.
      render(
        <ThemeProvider>
          <ThemeToggle showLabel />
        </ThemeProvider>
      );
      expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it("AppHeader toggles the mobile drawer, locks document scroll, and dispatches drawer actions", () => {
    const openFeedback = vi.fn();
    document.body.style.overflow = "";
    document.documentElement.style.overflow = "";

    render(
      <ToastProvider>
        <ThemeProvider initialTheme="dark">
          <AuthContext.Provider
            value={{
              user: { ...sampleUser, role: "admin" },
              setUser: vi.fn(),
              initializing: false,
              loading: false,
              actionLoading: false,
              setActionLoading: vi.fn(),
            }}
          >
            <FeedbackContext.Provider
              value={{ openFeedback, closeFeedback: vi.fn(), lastAppError: "" }}
            >
              <MemoryRouter initialEntries={["/dashboard"]}>
                <AppHeader />
              </MemoryRouter>
            </FeedbackContext.Provider>
          </AuthContext.Provider>
        </ThemeProvider>
      </ToastProvider>
    );

    const drawer = document.getElementById("workspace-mobile-drawer");
    expect(drawer).not.toBeNull();
    expect(drawer).toHaveAttribute("aria-hidden", "true");
    expect(document.body.style.overflow).toBe("");

    fireEvent.click(screen.getByRole("button", { name: /Open navigation menu/i }));
    expect(drawer).toHaveAttribute("aria-hidden", "false");
    expect(drawer.className).toContain("is-open");
    expect(document.body.style.overflow).toBe("hidden");
    expect(screen.getByRole("link", { name: /Admin Console/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Reviews & Bug Reporter/i }));
    expect(openFeedback).toHaveBeenCalledWith("community");
    expect(drawer).toHaveAttribute("aria-hidden", "true");
    expect(document.body.style.overflow).toBe("");

    fireEvent.click(screen.getByRole("button", { name: /Open navigation menu/i }));
    expect(document.body.style.overflow).toBe("hidden");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(drawer).toHaveAttribute("aria-hidden", "true");
    expect(document.body.style.overflow).toBe("");
  });
});
