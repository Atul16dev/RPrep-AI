import { expect, test } from "@playwright/test";

const mockUser = {
  id: "u-e2e-1",
  username: "atul",
  email: "atul@example.com",
  displayName: "Atul Kumar",
  photoURL: "",
  authProvider: "local",
  defaultSelfDescription: "Built scalable Node.js and React services with Redis queues.",
  hasSavedResume: true,
  savedResumeName: "atul-resume.pdf",
  preferredExperienceLevel: "mid",
};

const mockReport = {
  _id: "rep-e2e-1",
  candidateName: "Atul Kumar",
  position: "Backend Engineer",
  experienceLevel: "senior",
  focusMode: "system_design",
  matchScore: 89,
  interviewerFeedback: "Strong distributed systems instincts and clear backend fundamentals.",
  createdAt: "2026-12-07T10:00:00.000Z",
  technicalQuestions: [
    {
      question: "How do you prevent refresh token replay attacks?",
      topic: "Authentication",
      difficulty: "hard",
      reason: "Role emphasizes API security",
      intention: "Evaluate token rotation and family revocation strategy",
      answer: "Consume refresh tokens atomically and revoke the token family on replay.",
    },
  ],
  behavioralQuestions: [
    {
      question: "Describe an architecture decision you changed based on metrics.",
      category: "Ownership",
      reason: "Tests pragmatic tradeoffs",
      intention: "Assess STAR depth and measurable engineering thinking",
      answer: "Moved slow report generation to async jobs backed by Redis and SSE.",
    },
  ],
  skillGaps: [{ skill: "Kafka", severity: "medium" }],
  preparationPlan: [
    { day: 1, focus: "Event Streaming", tasks: ["Design an outbox pattern prototype"] },
  ],
  completedTasks: [],
  practiceAttempts: [],
  atsAnalysis: {
    atsScore: 88,
    matchedKeywords: ["Node.js", "Redis", "MongoDB"],
    missingKeywords: ["Kafka"],
    bulletRewrites: [
      {
        original: "Worked on job queues.",
        improved: "Architected an async AI report worker queue with SSE progress updates and Redis Pub/Sub.",
        reason: "Quantifies architectural ownership and concrete stack keywords.",
      },
      {
        original: "Built login system.",
        improved: "Implemented 15m JWT access cookies with 7d rotating refresh sessions.",
        reason: "Demonstrates modern session lifecycle security.",
      },
    ],
  },
};

async function installApiMocks(page) {
  await page.route("**/api/auth/get-me", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ user: mockUser }),
    })
  );

  await page.route(
    (url) => url.pathname === "/api/interview/" || url.pathname === "/api/interview",
    (route) => {
      if (route.request().method() === "POST") {
        return route.fulfill({
          status: 202,
          contentType: "application/json",
          body: JSON.stringify({
            jobId: "job-e2e-1",
            status: "queued",
            progress: 5,
            stageMessage: "Queued for processing...",
          }),
        });
      }

      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          interviewReports: [
            {
              _id: "rep-e2e-1",
              position: "Backend Engineer",
              matchScore: 89,
              experienceLevel: "senior",
              focusMode: "system_design",
              jobDescription: "Build distributed Node.js systems",
              createdAt: "2026-12-07T10:00:00.000Z",
            },
          ],
          pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
        }),
      });
    }
  );

  await page.route("**/api/interview/jobs/job-e2e-1/stream", (route) =>
    route.fulfill({
      status: 200,
      contentType: "text/event-stream",
      body: `event: progress\ndata: ${JSON.stringify({
        id: "job-e2e-1",
        status: "completed",
        progress: 100,
        stageMessage: "Interview report ready!",
        reportId: "rep-e2e-1",
        cacheHit: false,
      })}\n\n`,
    })
  );

  await page.route("**/api/interview/jobs/job-e2e-1", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        job: {
          id: "job-e2e-1",
          status: "completed",
          progress: 100,
          reportId: "rep-e2e-1",
        },
      }),
    })
  );

  await page.route("**/api/interview/analytics", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        analytics: {
          totalReports: 1,
          averageMatchScore: 89,
          bestMatchScore: 89,
          latestMatchScore: 89,
          scoreDelta: null,
          scoreTrend: [
            {
              id: "rep-e2e-1",
              position: "Backend Engineer",
              matchScore: 89,
              createdAt: "2026-12-07T10:00:00.000Z",
            },
          ],
          tasksCompleted: 0,
          totalTasks: 1,
          completionRate: 0,
          questionsPracticed: 0,
          averagePracticeScore: null,
          topSkillGaps: [{ skill: "Kafka", count: 1, highCount: 0, highestSeverity: "medium" }],
        },
      }),
    })
  );

  await page.route("**/api/interview/rep-e2e-1/practice", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        attempt: {
          questionType: "technical",
          questionIndex: 0,
          overallScore: 91,
          scores: { clarity: 9, depth: 9, accuracy: 9, structure: 9 },
          modelFeedback: "Excellent explanation covering atomic deletion and family revocation.",
          strengths: ["Mentions atomic single-use rotation"],
          improvements: ["Mention cookie path scoping"],
          followUpQuestions: ["How do you handle concurrent mobile network retries?"],
        },
        practiceAttempts: [
          {
            questionType: "technical",
            questionIndex: 0,
            userAnswer:
              "We store SHA-256 token hashes per familyId and delete atomically on refresh.",
            overallScore: 91,
            scores: { clarity: 9, depth: 9, accuracy: 9, structure: 9 },
            modelFeedback: "Excellent explanation covering atomic deletion and family revocation.",
            strengths: ["Mentions atomic single-use rotation"],
            improvements: ["Mention cookie path scoping"],
            followUpQuestions: ["How do you handle concurrent mobile network retries?"],
          },
        ],
      }),
    })
  );

  await page.route("**/api/interview/rep-e2e-1", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ interviewReport: mockReport }),
    })
  );

  await page.route("**/api/feedback/reviews/me", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ review: null }) })
  );

  await page.route("**/api/feedback/reviews?*", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        averageRating: 4.7,
        totalReviews: 5,
        ratingBreakdown: { 5: 3, 4: 1, 3: 1, 2: 0, 1: 0 },
        filteredCount: 5,
        totalPages: 1,
        reviews: [
          {
            _id: "rev-e2e-1",
            authorName: "Atul Kumar",
            authorRole: "Backend Engineer",
            rating: 5,
            category: "ai_reports",
            headline: "Great ATS checks",
            comment: "Super useful prep plan and rubric scoring.",
          },
        ],
      }),
    })
  );

  await page.route("**/api/feedback/reviews", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        averageRating: 4.7,
        totalReviews: 5,
        ratingBreakdown: { 5: 3, 4: 1, 3: 1, 2: 0, 1: 0 },
        filteredCount: 5,
        totalPages: 1,
        reviews: [
          {
            _id: "rev-e2e-1",
            authorName: "Atul Kumar",
            authorRole: "Backend Engineer",
            rating: 5,
            category: "ai_reports",
            headline: "Great ATS checks",
            comment: "Super useful prep plan and rubric scoring.",
          },
        ],
      }),
    })
  );

  await page.route("**/api/feedback/bugs/me", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        bugReports: [
          {
            _id: "bug-e2e-1",
            title: "Sample bug clip check",
            severity: "medium",
            status: "open",
            description: "Clip attached successfully",
            environment: { routePath: "/profile" },
            attachments: [],
          },
        ],
      }),
    })
  );

  await page.route("**/api/feedback/bugs", (route) =>
    route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({ message: "Bug report submitted!", bugReport: { _id: "bug-e2e-1", status: "open" } }),
    })
  );
}

test("Landing page adapts cleanly on mobile viewport without horizontal overflow", async ({
  page,
}) => {
  await page.route("**/api/auth/get-me", (route) =>
    route.fulfill({ status: 401, contentType: "application/json", body: "{}" })
  );
  await page.route("**/api/feedback/reviews*", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        averageRating: 5,
        totalReviews: 1,
        ratingBreakdown: { 5: 1, 4: 0, 3: 0, 2: 0, 1: 0 },
        filteredCount: 1,
        totalPages: 1,
        reviews: [],
      }),
    })
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");

  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const hasOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1
  );
  expect(hasOverflow).toBe(false);
});

test("End-to-end Workspace -> Async Queue -> Hidden Answers -> Mock Practice -> History & Profile flow", async ({
  page,
}) => {
  await installApiMocks(page);

  await page.goto("/dashboard");
  await expect(page.getByRole("button", { name: /Use Saved Profile/i })).toBeVisible();

  await page.getByRole("button", { name: /Use Saved Profile/i }).click();
  await page.getByLabel(/Experience Level/i).selectOption("senior");
  await page.getByLabel(/Round Focus/i).selectOption("system_design");
  await page.getByLabel(/Job Description/i).fill("Looking for a Senior Backend Engineer with Redis and queues.");

  await page.getByRole("button", { name: /Generate Interview Report/i }).click();

  await page.waitForURL("**/interview/rep-e2e-1");
  await expect(page.getByRole("heading", { name: "Atul Kumar" })).toBeVisible();

  // Sample answers start hidden; user can either Practice Answer or View Sample Answer.
  const benchmarkText = page.getByText(/Consume refresh tokens atomically/i);
  await expect(benchmarkText).toHaveCount(0);

  await page.getByRole("button", { name: /View Sample Answer/i }).first().click();
  await expect(benchmarkText).toBeVisible();
  await page.getByRole("button", { name: /Hide Sample Answer/i }).first().click();
  await expect(benchmarkText).toHaveCount(0);

  // Interactive Mock Practice evaluation flow.
  await page.getByRole("button", { name: /Practice Answer/i }).first().click();
  await page
    .getByPlaceholder(/Explain the concept/i)
    .fill("We store SHA-256 token hashes per familyId and delete atomically on refresh.");
  await page.getByRole("button", { name: /Evaluate with AI Coach/i }).click();

  await expect(page.getByText("91 / 100")).toBeVisible();
  await expect(page.getByText(/How do you handle concurrent mobile network retries/i)).toBeVisible();

  // ATS Resume Check section.
  await page.getByRole("button", { name: /ATS Resume Check/i }).click();
  await expect(page.getByText(/Architected an async AI report worker queue/i)).toBeVisible();

  // History analytics & Profile danger zone.
  await page.getByRole("link", { name: /History/i }).first().click();
  await page.waitForURL("**/history");
  await expect(page.getByText(/Match Score Trend/i)).toBeVisible();
  await expect(page.getByText("89%").first()).toBeVisible();

  await page.getByRole("link", { name: /Profile/i }).first().click();
  await page.waitForURL("**/profile");
  await expect(page.getByRole("button", { name: /Sign Out All Devices/i })).toBeVisible();

  const profileOverflow = await page.evaluate(() => ({
    verticalOverflow: document.documentElement.scrollHeight - document.documentElement.clientHeight,
    horizontalOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  }));
  expect(profileOverflow.verticalOverflow).toBeLessThanOrEqual(0);
  expect(profileOverflow.horizontalOverflow).toBeLessThanOrEqual(0);

  await page.getByRole("button", { name: /Delete Account/i }).click();
  await expect(page.getByPlaceholder("DELETE")).toBeVisible();

  // Global Reviews & Bug Reporting Hub Modal check
  await page.getByRole("button", { name: /Feedback or report a bug/i }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByText(/5 Ratings & Reviews/i)).toBeVisible();
  await expect(page.getByText("Great ATS checks")).toBeVisible();

  await page.getByRole("tab", { name: /Report a Bug/i }).click();
  await expect(page.getByText(/Auto-diagnostics:/i)).toBeVisible();
  await page.getByPlaceholder(/e\.g\., Skill gap cards overlap/i).fill("Quick video upload test");
  await page.getByPlaceholder(/Describe the bug and steps/i).fill("Tested screenshot & clip dropzone rendering.");
  await page.getByRole("button", { name: /Submit Bug Report/i }).click();
  await expect(page.getByText(/Sample bug clip check/i)).toBeVisible();
  await page.getByRole("button", { name: /Close feedback modal/i }).click();

  // Regular user cannot see or enter /admin console cleanly.
  await expect(page.getByRole("link", { name: /^Admin$/i })).toHaveCount(0);
  await page.goto("/admin");
  await page.waitForURL("**/dashboard");
});

test("Light and Dark modes persist across reload, honor system preference, and keep contrast & layout clean", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  await installApiMocks(page);

  await page.route("**/api/admin/overview", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        overview: {
          totalUsers: 12,
          blockedUsers: 0,
          activeUsers: 12,
          totalReports: 30,
          openBugReports: 1,
          totalReviews: 5,
          reportsToday: 4,
          cacheHitsToday: 2,
          uncachedReportsToday: 2,
          dailyAiLimit: 15,
        },
      }),
    })
  );
  await page.route("**/api/admin/users*", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ users: [], pagination: { page: 1, totalPages: 1, total: 0 } }),
    })
  );
  await page.route("**/api/admin/usage", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        limits: { dailyAiReportLimit: 15, dailyGeminiGlobalLimit: 250, alertThresholdPct: 90, alertEmail: "admin@gmail.com" },
        storageMeters: [
          {
            id: "mongo_storage",
            label: "MongoDB Storage",
            provider: "MongoDB Atlas",
            percentUsed: 14,
            usedLabel: "70 MB",
            limitLabel: "512 MB",
            status: "healthy",
            source: "Live db.stats()",
            details: ["Data: 60 MB"],
          },
        ],
        cloudinaryUsage: { configured: true, plan: "Free", bugAttachmentFiles: 1, bugAttachmentBytes: 256000 },
        alerts: { thresholdPct: 90, recipient: "admin@gmail.com", smtpConfigured: true, crossedCount: 0, recentAlertLogs: [] },
        apiUsage: {
          dailyAiReportLimit: 15,
          dailyGeminiGlobalLimit: 250,
          aiCacheDays: 7,
          geminiModels: ["gemini-3.5-flash-lite"],
          jobStats: { uncachedAiCallsToday: 2, cachedHitsToday: 2, failedToday: 0 },
          rateLimiters: [{ namespace: "interview", maxRequestsPerWindow: 20, windowMinutes: 15, totalRequests: 5, blockedRequests: 0, peakUsagePct: 25 }],
          topConsumersToday: [],
        },
        databaseUsage: {
          mongo: { totalSizeBytes: 70 * 1024 * 1024, atlasFreeTierLimitBytes: 512 * 1024 * 1024 },
          redis: { status: "ready", totalKeys: 10, usedMemoryHuman: "1.2M" },
          cloudinaryMedia: { configured: true, bugAttachmentFiles: 1, bugAttachmentBytes: 256000 },
          collections: [{ name: "users", label: "Users", count: 12 }],
        },
      }),
    })
  );

  // 1. Respects OS light mode when no stored preference exists & avoids FOUC.
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  const landingLightStyles = await page.evaluate(() => ({
    bg: getComputedStyle(document.body).backgroundColor,
    color: getComputedStyle(document.body).color,
  }));
  expect(landingLightStyles.bg).toBe("rgb(248, 250, 252)");
  expect(landingLightStyles.color).toBe("rgb(15, 23, 42)");

  // 2. Toggle to Dark Mode on Landing, verify persistence across reload, then switch back to Light Mode.
  await page.getByTestId("theme-toggle").first().click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  expect(await page.evaluate(() => window.localStorage.getItem("rprep-theme"))).toBe("dark");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  await page.getByTestId("theme-toggle").first().click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  expect(await page.evaluate(() => window.localStorage.getItem("rprep-theme"))).toBe("light");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");

  // 3. Verify all authenticated routes render cleanly in Light Mode & Dark Mode with zero overflow.
  for (const routePath of ["/dashboard", "/history", "/interview/rep-e2e-1", "/profile"]) {
    await page.goto(routePath);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(overflow).toBe(false);
  }

  // Toggle theme from Profile settings & inspect Admin view + auth pages.
  await page.getByTestId("theme-toggle").last().click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByTestId("theme-toggle").last().click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");

  // Auth pages (/login, /register) in Light Mode when logged out.
  await page.unroute("**/api/auth/get-me");
  await page.route("**/api/auth/get-me", (route) =>
    route.fulfill({ status: 401, contentType: "application/json", body: "{}" })
  );
  await page.goto("/login");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(page.getByRole("heading", { name: /Welcome Back/i })).toBeVisible();
  await page.goto("/register");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(page.getByRole("heading", { name: /Create Account/i })).toBeVisible();
});

test("Responsive layout, mobile drawers, and zero overflow hold across all 9 viewports in Light and Dark modes", async ({
  page,
}) => {
  test.setTimeout(90_000);

  const VIEWPORTS = [
    { name: "small-mobile", width: 320, height: 568 },
    { name: "mobile", width: 375, height: 667 },
    { name: "modern-mobile", width: 390, height: 844 },
    { name: "large-mobile", width: 430, height: 932 },
    { name: "tablet-portrait", width: 768, height: 1024 },
    { name: "tablet-landscape", width: 1024, height: 768 },
    { name: "laptop", width: 1280, height: 800 },
    { name: "desktop", width: 1440, height: 900 },
    { name: "wide-desktop", width: 1920, height: 1080 },
  ];

  const consoleErrors = [];
  const pageErrors = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });

  await installApiMocks(page);

  await page.route("**/api/auth/get-me", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ user: { ...mockUser, role: "admin" } }),
    })
  );

  await page.route("**/api/admin/overview", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        overview: {
          totalUsers: 18,
          blockedUsers: 1,
          activeUsers: 17,
          totalReports: 42,
          openBugReports: 2,
          totalReviews: 5,
          reportsToday: 4,
          cacheHitsToday: 2,
          uncachedReportsToday: 2,
          dailyAiLimit: 15,
        },
      }),
    })
  );

  await page.route("**/api/admin/users*", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        users: [
          {
            id: "u-adm-row-1",
            username: "priya",
            displayName: "Priya Sharma",
            email: "priya.sharma.longaddress@example.com",
            authProvider: "google",
            role: "user",
            reportsCount: 6,
            todayQuotaUsed: 3,
            dailyQuotaLimit: 15,
            isBlocked: false,
            blockedReason: "",
            createdAt: "2026-11-20T09:00:00.000Z",
          },
        ],
        pagination: { page: 1, totalPages: 1, total: 1 },
      }),
    })
  );

  await page.route("**/api/admin/usage", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        limits: {
          dailyAiReportLimit: 15,
          dailyGeminiGlobalLimit: 250,
          alertThresholdPct: 90,
          alertEmail: "admin@gmail.com",
        },
        storageMeters: [
          {
            id: "mongo_storage",
            label: "MongoDB Storage",
            provider: "MongoDB Atlas",
            percentUsed: 18,
            usedLabel: "90 MB",
            limitLabel: "512 MB",
            status: "healthy",
            source: "Live db.stats()",
            details: ["Data: 80 MB"],
          },
        ],
        cloudinaryUsage: { configured: true, plan: "Free", bugAttachmentFiles: 2, bugAttachmentBytes: 512000 },
        alerts: {
          thresholdPct: 90,
          recipient: "admin@gmail.com",
          smtpConfigured: true,
          crossedCount: 0,
          recentAlertLogs: [],
        },
        apiUsage: {
          dailyAiReportLimit: 15,
          dailyGeminiGlobalLimit: 250,
          aiCacheDays: 7,
          geminiModels: ["gemini-3.5-flash-lite"],
          jobStats: { uncachedAiCallsToday: 2, cachedHitsToday: 2, failedToday: 0 },
          rateLimiters: [
            {
              namespace: "POST:/api/interview/generate",
              maxRequestsPerWindow: 20,
              windowMinutes: 15,
              totalRequests: 8,
              blockedRequests: 0,
              peakUsagePct: 40,
            },
          ],
          topConsumersToday: [{ userId: "u-adm-row-1", name: "Priya Sharma", email: "priya@example.com", count: 3 }],
        },
        databaseUsage: {
          mongo: { totalSizeBytes: 90 * 1024 * 1024, atlasFreeTierLimitBytes: 512 * 1024 * 1024 },
          redis: { status: "ready", totalKeys: 10, usedMemoryHuman: "1.2M" },
          cloudinaryMedia: { configured: true, bugAttachmentFiles: 2, bugAttachmentBytes: 512000 },
          collections: [{ name: "users", label: "Users", count: 18 }],
        },
      }),
    })
  );

  const assertLayoutIntegrity = async (label) => {
    const audit = await page.evaluate(() => {
      const vw = window.innerWidth;
      const horizontalOverflow = document.documentElement.scrollWidth - vw;
      const header = document.querySelector("header");
      const overlaps = [];
      if (header) {
        const items = [...header.querySelectorAll("a, button")].filter((el) => {
          if (el.closest('[aria-hidden="true"]')) return false;
          const st = getComputedStyle(el);
          if (st.display === "none" || st.visibility === "hidden" || Number(st.opacity) === 0) {
            return false;
          }
          const r = el.getBoundingClientRect();
          return r.width > 1 && r.height > 1 && r.right > 0 && r.left < vw;
        });
        for (let i = 0; i < items.length; i += 1) {
          for (let j = i + 1; j < items.length; j += 1) {
            const a = items[i].getBoundingClientRect();
            const b = items[j].getBoundingClientRect();
            const ix = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
            const iy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
            if (ix > 2 && iy > 2) {
              overlaps.push(`${items[i].textContent?.trim() || items[i].getAttribute("aria-label")} vs ${items[j].textContent?.trim() || items[j].getAttribute("aria-label")}`);
            }
          }
        }
      }
      return { horizontalOverflow, overlaps };
    });

    expect(audit.horizontalOverflow, `${label} horizontal overflow`).toBeLessThanOrEqual(1);
    expect(audit.overlaps, `${label} header element overlaps`).toEqual([]);
  };

  const routesToAudit = ["/", "/dashboard", "/history", "/interview/rep-e2e-1", "/profile", "/admin"];

  for (const routePath of routesToAudit) {
    await page.goto(routePath);

    for (let i = 0; i < VIEWPORTS.length; i += 1) {
      const vp = VIEWPORTS[i];
      const theme = i % 2 === 0 ? "light" : "dark";
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.emulateMedia({ colorScheme: theme });
      await page.evaluate(
        (t) =>
          new Promise((resolve) => {
            window.localStorage.setItem("rprep-theme", t);
            document.documentElement.setAttribute("data-theme", t);
            requestAnimationFrame(() => requestAnimationFrame(resolve));
          }),
        theme
      );

      await assertLayoutIntegrity(`${vp.name} (${vp.width}x${vp.height}) [${theme}] ${routePath}`);
    }
  }

  // Test interactive mobile drawers, Feedback modal 2x2 tabs, and Light/Dark toggle on smallest phone (320x568).
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ colorScheme: "light" });

  // Landing mobile drawer + scroll lock
  await page.goto("/");
  await page.locator("label.hamburger").click();
  await expect(page.locator("#mobile-navigation")).toHaveAttribute("aria-hidden", "false");
  expect(await page.evaluate(() => document.body.style.overflow)).toBe("hidden");
  await page.keyboard.press("Escape");
  await expect(page.locator("#mobile-navigation")).toHaveAttribute("aria-hidden", "true");
  expect(await page.evaluate(() => document.body.style.overflow)).toBe("");

  // Workspace mobile drawer + Dark Mode toggle inside drawer + Feedback Modal tabs fit
  await page.goto("/dashboard");
  await page.getByRole("button", { name: /Open navigation menu/i }).click();
  const drawer = page.locator("#workspace-mobile-drawer");
  await expect(drawer).toHaveClass(/is-open/);
  expect(await page.evaluate(() => document.body.style.overflow)).toBe("hidden");
  await drawer.getByTestId("theme-toggle").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await drawer.getByRole("button", { name: /Reviews & Bug Reporter/i }).click();
  await expect(page.getByRole("dialog")).toBeVisible();

  const tabFitOk = await page.evaluate(() => {
    const tabs = [...document.querySelectorAll(".feedback-tab")];
    return tabs.length === 4 && tabs.every((t) => t.getBoundingClientRect().right <= window.innerWidth + 1);
  });
  expect(tabFitOk).toBe(true);
  await page.getByRole("button", { name: /Close feedback modal/i }).click();

  // Admin Rate Limiters tab at 320px
  await page.goto("/admin");
  await page.getByRole("tab", { name: /API Limits & Database Usage/i }).click();
  await expect(page.getByText(/Endpoint Rate Limiters/i)).toBeVisible();
  await assertLayoutIntegrity("320px Admin Usage");

  // Assert zero console/page errors across all 9 viewports, drawers, modals, and Admin tabs
  expect(consoleErrors, "Console errors across responsive viewports").toEqual([]);
  expect(pageErrors, "Uncaught page errors across responsive viewports").toEqual([]);

  // Logged-out auth pages on small mobile (320px) & tablet (768px)
  await page.unroute("**/api/auth/get-me");
  await page.route("**/api/auth/get-me", (route) =>
    route.fulfill({ status: 401, contentType: "application/json", body: "{}" })
  );
  await page.route("**/api/auth/refresh", (route) =>
    route.fulfill({ status: 401, contentType: "application/json", body: "{}" })
  );
  for (const authVp of [
    { width: 320, height: 568 },
    { width: 768, height: 1024 },
  ]) {
    await page.setViewportSize(authVp);
    await page.goto("/login");
    await assertLayoutIntegrity(`${authVp.width}x${authVp.height} /login`);
    await page.goto("/register");
    await assertLayoutIntegrity(`${authVp.width}x${authVp.height} /register`);
  }

  expect(pageErrors, "Uncaught page errors on responsive auth pages").toEqual([]);
});
