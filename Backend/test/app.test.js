const assert = require("node:assert/strict")
const { after, before, test } = require("node:test")
const bcrypt = require("bcryptjs")
const jwt = require("jsonwebtoken")
const userModel = require("../src/models/user.model")
const refreshSessionModel = require("../src/models/refreshSession.model")
const tokenBlacklistModel = require("../src/models/blacklist.model")
const interviewReportModel = require("../src/models/interviewReport.model")
const reportJobModel = require("../src/models/reportJob.model")
const aiCacheModel = require("../src/models/aiCache.model")
const reviewModel = require("../src/models/review.model")
const bugReportModel = require("../src/models/bugReport.model")
const { interviewReportSchema, mockEvaluationSchema, validateUniqueQuestions, getModelFallbackChain, isBusyOrTransientError } = require("../src/services/ai.service")
const { hashReportInputs, getCachedReport, consumeDailyAiQuota } = require("../src/services/aiCache.service")
const { createRateLimiter } = require("../src/middlewares/rateLimit.middleware")
const nodemailer = require("nodemailer")
const { checkAndNotifyQuotaThreshold, clearAlertLogsForTest, getRecentAlertLogs } = require("../src/services/quotaAlert.service")
const { collectSystemUsageSnapshot } = require("../src/services/systemUsage.service")
const cloudinary = require("../src/config/cloudinary")
const app = require("../src/app")

let server
let baseUrl

before(async () => {
    server = app.listen(0)
    await new Promise((resolve) => server.once("listening", resolve))
    baseUrl = `http://127.0.0.1:${server.address().port}`
})

after(async () => {
    if (typeof server.closeAllConnections === "function") {
        server.closeAllConnections()
    }
    await new Promise((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve())
    })
})

test("health endpoint reports MongoDB readiness and sets security headers", async () => {
    const response = await fetch(`${baseUrl}/health`)
    const body = await response.json()

    assert.equal(response.status, 503)
    assert.deepEqual(body, {
        status: "unavailable",
        database: "disconnected",
        redis: "disabled"
    })
    assert.equal(response.headers.get("x-content-type-options"), "nosniff")
    assert.equal(response.headers.get("x-frame-options"), "DENY")
    assert.equal(response.headers.get("x-powered-by"), null)
})

test("unknown API routes return JSON 404 responses", async () => {
    const response = await fetch(`${baseUrl}/api/not-found`)
    const body = await response.json()

    assert.equal(response.status, 404)
    assert.deepEqual(body, { message: "API route not found" })
})

test("malformed JSON returns a client error as JSON", async () => {
    const response = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{"
    })
    const body = await response.json()

    assert.equal(response.status, 400)
    assert.equal(typeof body.message, "string")
})

test("login normalizes email and avoids account enumeration on invalid credentials", async () => {
    const originalFindOne = userModel.findOne
    const originalRefreshCreate = refreshSessionModel.create
    const originalJwtSecret = process.env.JWT_SECRET
    const password = "ValidPassword123"
    const hashedPassword = await bcrypt.hash(password, 4)

    process.env.JWT_SECRET = "test-only-secret"
    refreshSessionModel.create = async (doc) => doc

    try {
        userModel.findOne = async ({ email }) => {
            assert.equal(email, "user@example.com")
            return {
                _id: "test-user-id",
                username: "test-user",
                email,
                displayName: "",
                photoURL: "",
                tokenVersion: 0,
                password: hashedPassword
            }
        }

        const successRes = await fetch(`${baseUrl}/api/auth/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: " User@Example.com ", password })
        })

        assert.equal(successRes.status, 201)
        assert.equal((await successRes.json()).user.email, "user@example.com")
        const cookiesHeader = successRes.headers.getSetCookie
            ? successRes.headers.getSetCookie().join("; ")
            : successRes.headers.get("set-cookie")
        assert.match(cookiesHeader, /token=/)
        assert.match(cookiesHeader, /refreshToken=/)

        const wrongPassRes = await fetch(`${baseUrl}/api/auth/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: "user@example.com", password: "WrongPassword123" })
        })
        const wrongPassBody = await wrongPassRes.json()

        userModel.findOne = async () => null
        const missingUserRes = await fetch(`${baseUrl}/api/auth/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: "nobody@example.com", password: "WrongPassword123" })
        })
        const missingUserBody = await missingUserRes.json()

        assert.equal(wrongPassRes.status, 400)
        assert.equal(missingUserRes.status, 400)
        assert.equal(wrongPassBody.message, missingUserBody.message)
    } finally {
        userModel.findOne = originalFindOne
        refreshSessionModel.create = originalRefreshCreate
        if (originalJwtSecret === undefined) {
            delete process.env.JWT_SECRET
        } else {
            process.env.JWT_SECRET = originalJwtSecret
        }
    }
})

test("get-me returns 401 when user record no longer exists instead of crashing", async () => {
    const originalBlacklistFindOne = tokenBlacklistModel.findOne
    const originalUserFindById = userModel.findById
    const originalJwtSecret = process.env.JWT_SECRET

    process.env.JWT_SECRET = "test-only-secret"
    const token = jwt.sign({ id: "deleted-user-id", username: "ghost" }, process.env.JWT_SECRET, { expiresIn: "1h" })

    tokenBlacklistModel.findOne = () => ({ lean: async () => null })
    userModel.findById = () => ({
        select: () => ({
            lean: async () => null
        })
    })

    try {
        const res = await fetch(`${baseUrl}/api/auth/get-me`, {
            headers: { cookie: `token=${token}` }
        })
        assert.equal(res.status, 401)
        const body = await res.json()
        assert.equal(typeof body.message, "string")
    } finally {
        tokenBlacklistModel.findOne = originalBlacklistFindOne
        userModel.findById = originalUserFindById
        if (originalJwtSecret === undefined) {
            delete process.env.JWT_SECRET
        } else {
            process.env.JWT_SECRET = originalJwtSecret
        }
    }
})

test("register validates username length and password strength", async () => {
    const shortNameRes = await fetch(`${baseUrl}/api/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: "A", email: "valid@example.com", password: "Password1" })
    })
    assert.equal(shortNameRes.status, 400)

    const weakPassRes = await fetch(`${baseUrl}/api/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: "Alice", email: "valid@example.com", password: "lowercaseonly" })
    })
    assert.equal(weakPassRes.status, 400)
})

test("interview endpoints reject unauthenticated requests, invalid IDs, and fake PDFs", async () => {
    const unauthRes = await fetch(`${baseUrl}/api/interview`)
    assert.equal(unauthRes.status, 401)

    const originalBlacklistFindOne = tokenBlacklistModel.findOne
    const originalFindOneReport = interviewReportModel.findOne
    const originalJwtSecret = process.env.JWT_SECRET

    process.env.JWT_SECRET = "test-only-secret"
    const token = jwt.sign({ id: "507f1f77bcf86cd799439011", username: "tester" }, process.env.JWT_SECRET, { expiresIn: "1h" })
    tokenBlacklistModel.findOne = () => ({ lean: async () => null })
    interviewReportModel.findOne = () => ({ lean: async () => null })

    try {
        const invalidIdRes = await fetch(`${baseUrl}/api/interview/not-an-object-id`, {
            headers: { cookie: `token=${token}` }
        })
        assert.equal(invalidIdRes.status, 400)

        const missingReportRes = await fetch(`${baseUrl}/api/interview/507f1f77bcf86cd799439011`, {
            headers: { cookie: `token=${token}` }
        })
        assert.equal(missingReportRes.status, 404)

        const formData = new FormData()
        formData.append("jobDescription", "Backend Engineer")
        formData.append("selfDescription", "Node.js developer")
        formData.append("resume", new Blob(["NOT-A-PDF"], { type: "application/pdf" }), "fake.pdf")

        const fakePdfRes = await fetch(`${baseUrl}/api/interview`, {
            method: "POST",
            headers: { cookie: `token=${token}` },
            body: formData
        })
        assert.equal(fakePdfRes.status, 400)
        assert.match((await fakePdfRes.json()).message, /valid PDF/i)
    } finally {
        tokenBlacklistModel.findOne = originalBlacklistFindOne
        interviewReportModel.findOne = originalFindOneReport
        if (originalJwtSecret === undefined) {
            delete process.env.JWT_SECRET
        } else {
            process.env.JWT_SECRET = originalJwtSecret
        }
    }
})

test("AI report schema rejects empty strings and duplicate questions", () => {
    const validQuestions = Array.from({ length: 5 }, (_, i) => ({
        question: `Explain concept number ${i + 1} in distributed systems architecture?`,
        topic: "Architecture",
        difficulty: "medium",
        reason: "Required by JD",
        intention: "Evaluate depth",
        answer: "Detailed candidate answer"
    }))

    assert.doesNotThrow(() => validateUniqueQuestions(validQuestions, "Technical"))

    const duplicateQuestions = [
        ...validQuestions.slice(0, 4),
        { ...validQuestions[0] }
    ]
    assert.throws(() => validateUniqueQuestions(duplicateQuestions, "Technical"), /duplicate/)

    const invalidReport = {
        candidateName: "   ",
        position: "Engineer",
        matchScore: 80,
        interviewerFeedback: "Good",
        technicalQuestions: validQuestions,
        behavioralQuestions: validQuestions.map((q, i) => ({
            question: `Describe behavioral scenario ${i + 1} at work?`,
            category: "Ownership",
            reason: "Role fit",
            intention: "Assess teamwork",
            answer: "Candidate story"
        })),
        skillGaps: [{ skill: "Docker", severity: "low" }],
        preparationPlan: [{ day: 1, focus: "Containers", tasks: ["Practice Dockerfiles"] }]
    }

    assert.throws(() => interviewReportSchema.parse(invalidReport))
})

test("responses include X-Request-Id correlation header", async () => {
    const customId = "req-audit-123"
    const res = await fetch(`${baseUrl}/health`, {
        headers: { "X-Request-Id": customId }
    })
    assert.equal(res.headers.get("x-request-id"), customId)

    const generatedRes = await fetch(`${baseUrl}/health`)
    assert.ok(generatedRes.headers.get("x-request-id"))
})

test("DELETE /api/interview/:id and PATCH /progress validate IDs, ownership, and payload", async () => {
    const originalBlacklistFindOne = tokenBlacklistModel.findOne
    const originalFindOneAndDelete = interviewReportModel.findOneAndDelete
    const originalFindOneAndUpdate = interviewReportModel.findOneAndUpdate
    const originalJwtSecret = process.env.JWT_SECRET

    process.env.JWT_SECRET = "test-only-secret"
    const token = jwt.sign({ id: "507f1f77bcf86cd799439011", username: "tester" }, process.env.JWT_SECRET, { expiresIn: "1h" })
    tokenBlacklistModel.findOne = () => ({ lean: async () => null })

    try {
        const badDeleteRes = await fetch(`${baseUrl}/api/interview/bad-id`, {
            method: "DELETE",
            headers: { cookie: `token=${token}` }
        })
        assert.equal(badDeleteRes.status, 400)

        interviewReportModel.findOneAndDelete = () => ({ lean: async () => null })
        const missingDeleteRes = await fetch(`${baseUrl}/api/interview/507f1f77bcf86cd799439011`, {
            method: "DELETE",
            headers: { cookie: `token=${token}` }
        })
        assert.equal(missingDeleteRes.status, 404)

        interviewReportModel.findOneAndDelete = () => ({
            lean: async () => ({ _id: "507f1f77bcf86cd799439011" })
        })
        const okDeleteRes = await fetch(`${baseUrl}/api/interview/507f1f77bcf86cd799439011`, {
            method: "DELETE",
            headers: { cookie: `token=${token}` }
        })
        assert.equal(okDeleteRes.status, 200)
        assert.equal((await okDeleteRes.json()).deletedId, "507f1f77bcf86cd799439011")

        const badProgressRes = await fetch(`${baseUrl}/api/interview/507f1f77bcf86cd799439011/progress`, {
            method: "PATCH",
            headers: {
                "Content-Type": "application/json",
                cookie: `token=${token}`
            },
            body: JSON.stringify({ completedTasks: "not-an-array" })
        })
        assert.equal(badProgressRes.status, 400)

        interviewReportModel.findOneAndUpdate = () => ({
            select: () => ({
                lean: async () => ({ completedTasks: ["1::0"] })
            })
        })
        const okProgressRes = await fetch(`${baseUrl}/api/interview/507f1f77bcf86cd799439011/progress`, {
            method: "PATCH",
            headers: {
                "Content-Type": "application/json",
                cookie: `token=${token}`
            },
            body: JSON.stringify({ completedTasks: ["1::0", "1::0", ""] })
        })
        assert.equal(okProgressRes.status, 200)
        assert.deepEqual((await okProgressRes.json()).completedTasks, ["1::0"])
    } finally {
        tokenBlacklistModel.findOne = originalBlacklistFindOne
        interviewReportModel.findOneAndDelete = originalFindOneAndDelete
        interviewReportModel.findOneAndUpdate = originalFindOneAndUpdate
        if (originalJwtSecret === undefined) {
            delete process.env.JWT_SECRET
        } else {
            process.env.JWT_SECRET = originalJwtSecret
        }
    }
})

test("GET /api/interview supports ReDoS-safe search query q", async () => {
    const originalBlacklistFindOne = tokenBlacklistModel.findOne
    const originalFind = interviewReportModel.find
    const originalCountDocuments = interviewReportModel.countDocuments
    const originalJwtSecret = process.env.JWT_SECRET

    process.env.JWT_SECRET = "test-only-secret"
    const token = jwt.sign({ id: "507f1f77bcf86cd799439011", username: "tester" }, process.env.JWT_SECRET, { expiresIn: "1h" })
    tokenBlacklistModel.findOne = () => ({ lean: async () => null })

    let capturedFilter = null
    interviewReportModel.find = (filter) => {
        capturedFilter = filter
        return {
            sort: () => ({
                skip: () => ({
                    limit: () => ({
                        select: () => ({
                            lean: async () => []
                        })
                    })
                })
            })
        }
    }
    interviewReportModel.countDocuments = async () => 0

    try {
        const res = await fetch(`${baseUrl}/api/interview?q=node.js+(backend)`, {
            headers: { cookie: `token=${token}` }
        })
        assert.equal(res.status, 200)
        assert.ok(Array.isArray(capturedFilter.$or))
        assert.equal(capturedFilter.$or[0].position.test("Node.js (Backend) Engineer"), true)
    } finally {
        tokenBlacklistModel.findOne = originalBlacklistFindOne
        interviewReportModel.find = originalFind
        interviewReportModel.countDocuments = originalCountDocuments
        if (originalJwtSecret === undefined) {
            delete process.env.JWT_SECRET
        } else {
            process.env.JWT_SECRET = originalJwtSecret
        }
    }
})

test("crypto utilities hash and verify OTPs and validate image signatures", () => {
    const { hashOtp, verifyOtpHash, isValidImageSignature } = require("../src/utils/crypto.util")

    const otpHash = hashOtp("123456")
    assert.equal(verifyOtpHash("123456", otpHash), true)
    assert.equal(verifyOtpHash("654321", otpHash), false)
    assert.equal(verifyOtpHash(null, otpHash), false)

    const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])
    const fakePng = Buffer.from("not-an-image-at-all")
    assert.equal(isValidImageSignature(validPng), true)
    assert.equal(isValidImageSignature(fakePng), false)
})

test("POST /api/interview queues async job (202) and job status/stream endpoints validate and respond", async () => {
    const originalBlacklistFindOne = tokenBlacklistModel.findOne
    const originalJobCreate = reportJobModel.create
    const originalJobFindOne = reportJobModel.findOne
    const originalJobFindByIdAndUpdate = reportJobModel.findByIdAndUpdate
    const originalJwtSecret = process.env.JWT_SECRET

    process.env.JWT_SECRET = "test-only-secret"
    const token = jwt.sign({ id: "507f1f77bcf86cd799439011", username: "tester" }, process.env.JWT_SECRET, { expiresIn: "1h" })
    tokenBlacklistModel.findOne = () => ({ lean: async () => null })

    const fakeJobId = "507f1f77bcf86cd799439099"
    reportJobModel.create = async (doc) => ({
        _id: fakeJobId,
        ...doc,
    })
    reportJobModel.findByIdAndUpdate = () => ({
        lean: async () => ({
            _id: fakeJobId,
            status: "failed",
            progress: 100,
            stageMessage: "Failed in test",
            errorMessage: "Test PDF stop",
        }),
    })

    try {
        const formData = new FormData()
        formData.append("jobDescription", "Senior Node.js Engineer")
        formData.append("selfDescription", "Built distributed APIs")
        formData.append("resume", new Blob(["%PDF-1.4\n%fake-body"], { type: "application/pdf" }), "resume.pdf")

        const queueRes = await fetch(`${baseUrl}/api/interview`, {
            method: "POST",
            headers: { cookie: `token=${token}` },
            body: formData
        })
        assert.equal(queueRes.status, 202)
        const queueBody = await queueRes.json()
        assert.equal(queueBody.jobId, fakeJobId)
        assert.equal(queueBody.status, "queued")

        // Give the background worker a tick to settle on the invalid fake PDF body before restoring mocks.
        await new Promise((r) => setTimeout(r, 80))

        const invalidJobRes = await fetch(`${baseUrl}/api/interview/jobs/bad-job-id`, {
            headers: { cookie: `token=${token}` }
        })
        assert.equal(invalidJobRes.status, 400)

        reportJobModel.findOne = () => ({
            lean: async () => ({
                _id: fakeJobId,
                status: "completed",
                progress: 100,
                stageMessage: "Interview report ready!",
                reportId: "507f1f77bcf86cd799439012",
                cacheHit: true,
                errorMessage: "",
            })
        })

        const statusRes = await fetch(`${baseUrl}/api/interview/jobs/${fakeJobId}`, {
            headers: { cookie: `token=${token}` }
        })
        assert.equal(statusRes.status, 200)
        const statusBody = await statusRes.json()
        assert.equal(statusBody.job.status, "completed")
        assert.equal(statusBody.job.cacheHit, true)

        const sseRes = await fetch(`${baseUrl}/api/interview/jobs/${fakeJobId}/stream`, {
            headers: { cookie: `token=${token}` }
        })
        assert.equal(sseRes.status, 200)
        assert.match(sseRes.headers.get("content-type"), /text\/event-stream/)
        const sseText = await sseRes.text()
        assert.match(sseText, /event: progress/)
        assert.match(sseText, /"status":"completed"/)
    } finally {
        tokenBlacklistModel.findOne = originalBlacklistFindOne
        reportJobModel.create = originalJobCreate
        reportJobModel.findOne = originalJobFindOne
        reportJobModel.findByIdAndUpdate = originalJobFindByIdAndUpdate
        if (originalJwtSecret === undefined) {
            delete process.env.JWT_SECRET
        } else {
            process.env.JWT_SECRET = originalJwtSecret
        }
    }
})

test("GET /api/interview supports cursor pagination and text search mode", async () => {
    const originalBlacklistFindOne = tokenBlacklistModel.findOne
    const originalFind = interviewReportModel.find
    const originalCountDocuments = interviewReportModel.countDocuments
    const originalJwtSecret = process.env.JWT_SECRET

    process.env.JWT_SECRET = "test-only-secret"
    const token = jwt.sign({ id: "507f1f77bcf86cd799439011", username: "tester" }, process.env.JWT_SECRET, { expiresIn: "1h" })
    tokenBlacklistModel.findOne = () => ({ lean: async () => null })

    let capturedQuery = null
    const sampleDate = new Date("2026-12-01T10:00:00.000Z")
    interviewReportModel.find = (query) => {
        capturedQuery = query
        return {
            sort: () => ({
                limit: () => ({
                    select: () => ({
                        lean: async () => [
                            { _id: "507f1f77bcf86cd799439021", position: "Backend", matchScore: 85, createdAt: sampleDate },
                            { _id: "507f1f77bcf86cd799439022", position: "Frontend", matchScore: 75, createdAt: sampleDate },
                        ]
                    })
                })
            })
        }
    }
    interviewReportModel.countDocuments = async () => 5

    try {
        const cursorParam = encodeURIComponent(`${sampleDate.toISOString()}|507f1f77bcf86cd799439020`)
        const res = await fetch(`${baseUrl}/api/interview?limit=1&cursor=${cursorParam}&q=backend&searchMode=text`, {
            headers: { cookie: `token=${token}` }
        })
        assert.equal(res.status, 200)
        const body = await res.json()
        assert.equal(body.interviewReports.length, 1)
        assert.equal(body.pagination.hasMore, true)
        assert.ok(body.pagination.nextCursor)
        assert.deepEqual(capturedQuery.$and[0].$text, { $search: "backend" })
    } finally {
        tokenBlacklistModel.findOne = originalBlacklistFindOne
        interviewReportModel.find = originalFind
        interviewReportModel.countDocuments = originalCountDocuments
        if (originalJwtSecret === undefined) {
            delete process.env.JWT_SECRET
        } else {
            process.env.JWT_SECRET = originalJwtSecret
        }
    }
})

test("AI cache hashing, cache fallback lookup, daily quota, and rate limiter headers work", async () => {
    const h1 = hashReportInputs({ resume: "Node   JS", selfDescription: "Hi", jobDescription: "Dev" })
    const h2 = hashReportInputs({ resume: "Node JS", selfDescription: " Hi ", jobDescription: "Dev" })
    assert.equal(h1, h2)

    const originalCacheFindOne = aiCacheModel.findOne
    const originalJobCount = reportJobModel.countDocuments
    aiCacheModel.findOne = () => ({ lean: async () => ({ reportPayload: { matchScore: 92 } }) })
    reportJobModel.countDocuments = async () => 2

    try {
        const cached = await getCachedReport(h1)
        assert.deepEqual(cached, { matchScore: 92 })

        const quota = await consumeDailyAiQuota("user-123")
        assert.equal(quota.allowed, true)
        assert.equal(quota.used, 3)
    } finally {
        aiCacheModel.findOne = originalCacheFindOne
        reportJobModel.countDocuments = originalJobCount
    }

    const limiter = createRateLimiter({ windowMs: 60_000, max: 1, namespace: "unit" })
    const headers = {}
    const makeRes = () => ({
        statusCode: 200,
        setHeader(k, v) { headers[k] = v },
        status(code) { this.statusCode = code; return this },
        json(payload) { this.body = payload; return this },
    })

    let nextCalled = false
    await limiter({ ip: "10.0.0.1" }, makeRes(), () => { nextCalled = true })
    assert.equal(nextCalled, true)
    assert.equal(headers["X-RateLimit-Remaining"], "0")

    const blockedRes = makeRes()
    await limiter({ ip: "10.0.0.1" }, blockedRes, () => {})
    assert.equal(blockedRes.statusCode, 429)
    assert.ok(headers["Retry-After"])
})

test("malformed REDIS_URL degrades gracefully without crashing", () => {
    const { getRedisClient, getRedisStatus } = require("../src/config/redis")
    const prevRedisUrl = process.env.REDIS_URL
    process.env.REDIS_URL = "redis://redis-cli --tls -u redis://default:pass@example.upstash.io:6379"
    try {
        assert.equal(getRedisClient(), null)
        assert.equal(getRedisStatus(), "degraded")
    } finally {
        if (prevRedisUrl === undefined) {
            delete process.env.REDIS_URL
        } else {
            process.env.REDIS_URL = prevRedisUrl
        }
    }
})

test("Tier 2 schemas, calibration hashes, analytics endpoint, and practice validation work", async () => {
    const fresherHash = hashReportInputs({
        resume: "React Node",
        selfDescription: "Fresher",
        jobDescription: "SDE",
        experienceLevel: "fresher",
        focusMode: "full",
    })
    const seniorHash = hashReportInputs({
        resume: "React Node",
        selfDescription: "Fresher",
        jobDescription: "SDE",
        experienceLevel: "senior",
        focusMode: "system_design",
    })
    assert.equal(fresherHash, fresherHash)
    assert.notEqual(fresherHash, seniorHash)

    const fallbackModels = getModelFallbackChain()
    assert.ok(fallbackModels.includes("gemini-3.5-flash"))
    assert.ok(fallbackModels.includes("gemini-3.5-flash-lite"))
    assert.equal(isBusyOrTransientError({ status: 503, message: "UNAVAILABLE" }), true)
    assert.equal(isBusyOrTransientError({ status: 400, message: "Invalid argument" }), false)

    assert.doesNotThrow(() =>
        mockEvaluationSchema.parse({
            overallScore: 84,
            scores: { clarity: 9, depth: 8, accuracy: 8, structure: 9 },
            modelFeedback: "Strong explanation with clear tradeoff analysis.",
            strengths: ["Clear STAR structure"],
            improvements: ["Quantify latency improvement"],
            followUpQuestions: ["How would you handle cache stampedes?"],
        })
    )
    assert.throws(() =>
        mockEvaluationSchema.parse({
            overallScore: 150,
            scores: { clarity: 9, depth: 8, accuracy: 8, structure: 9 },
            modelFeedback: "",
            strengths: [],
            improvements: ["x"],
            followUpQuestions: ["q"],
        })
    )

    const originalBlacklistFindOne = tokenBlacklistModel.findOne
    const originalFind = interviewReportModel.find
    const originalFindOne = interviewReportModel.findOne
    const originalUserFindById = userModel.findById
    const originalJwtSecret = process.env.JWT_SECRET

    process.env.JWT_SECRET = "test-only-secret"
    const token = jwt.sign({ id: "507f1f77bcf86cd799439011", username: "tester" }, process.env.JWT_SECRET, { expiresIn: "1h" })
    tokenBlacklistModel.findOne = () => ({ lean: async () => null })

    try {
        const unauthAnalytics = await fetch(`${baseUrl}/api/interview/analytics`)
        assert.equal(unauthAnalytics.status, 401)

        interviewReportModel.find = () => ({
            sort: () => ({
                select: () => ({
                    lean: async () => [
                        {
                            _id: "507f1f77bcf86cd799439022",
                            position: "Backend Engineer",
                            matchScore: 88,
                            skillGaps: [{ skill: "Redis", severity: "high" }],
                            preparationPlan: [{ day: 1, focus: "Cache", tasks: ["Task A", "Task B"] }],
                            completedTasks: ["1::0"],
                            practiceAttempts: [{ overallScore: 85 }],
                            createdAt: new Date("2026-12-02T10:00:00Z"),
                        },
                        {
                            _id: "507f1f77bcf86cd799439021",
                            position: "Full Stack Intern",
                            matchScore: 76,
                            skillGaps: [{ skill: "Redis", severity: "medium" }, { skill: "Docker", severity: "low" }],
                            preparationPlan: [{ day: 1, focus: "Containers", tasks: ["Task C"] }],
                            completedTasks: ["1::0"],
                            practiceAttempts: [],
                            createdAt: new Date("2026-12-01T10:00:00Z"),
                        },
                    ],
                }),
            }),
        })

        const analyticsRes = await fetch(`${baseUrl}/api/interview/analytics`, {
            headers: { cookie: `token=${token}` },
        })
        assert.equal(analyticsRes.status, 200)
        const analyticsJson = (await analyticsRes.json()).analytics
        assert.equal(analyticsJson.totalReports, 2)
        assert.equal(analyticsJson.averageMatchScore, 82)
        assert.equal(analyticsJson.scoreDelta, 12)
        assert.equal(analyticsJson.tasksCompleted, 2)
        assert.equal(analyticsJson.totalTasks, 3)
        assert.equal(analyticsJson.questionsPracticed, 1)
        assert.equal(analyticsJson.averagePracticeScore, 85)
        assert.equal(analyticsJson.topSkillGaps[0].skill, "Redis")
        assert.equal(analyticsJson.topSkillGaps[0].count, 2)

        const badPracticeIdRes = await fetch(`${baseUrl}/api/interview/not-an-id/practice`, {
            method: "POST",
            headers: { "Content-Type": "application/json", cookie: `token=${token}` },
            body: JSON.stringify({ questionType: "technical", questionIndex: 0, userAnswer: "Long enough sample answer text" }),
        })
        assert.equal(badPracticeIdRes.status, 400)

        const shortPracticeRes = await fetch(`${baseUrl}/api/interview/507f1f77bcf86cd799439022/practice`, {
            method: "POST",
            headers: { "Content-Type": "application/json", cookie: `token=${token}` },
            body: JSON.stringify({ questionType: "technical", questionIndex: 0, userAnswer: "short" }),
        })
        assert.equal(shortPracticeRes.status, 400)

        interviewReportModel.findOne = () => ({ lean: async () => null })
        const missingPracticeRes = await fetch(`${baseUrl}/api/interview/507f1f77bcf86cd799439022/practice`, {
            method: "POST",
            headers: { "Content-Type": "application/json", cookie: `token=${token}` },
            body: JSON.stringify({ questionType: "technical", questionIndex: 0, userAnswer: "Detailed answer explaining architecture tradeoffs." }),
        })
        assert.equal(missingPracticeRes.status, 404)

        userModel.findById = () => ({
            select: () => ({ lean: async () => ({ savedResumeText: "" }) }),
        })
        const savedForm = new FormData()
        savedForm.append("jobDescription", "Backend Engineer")
        savedForm.append("selfDescription", "Node dev")
        savedForm.append("useSavedResume", "true")
        const missingSavedRes = await fetch(`${baseUrl}/api/interview`, {
            method: "POST",
            headers: { cookie: `token=${token}` },
            body: savedForm,
        })
        assert.equal(missingSavedRes.status, 400)

        const badLevelForm = new FormData()
        badLevelForm.append("jobDescription", "Backend Engineer")
        badLevelForm.append("selfDescription", "Node dev")
        badLevelForm.append("experienceLevel", "invalid_level")
        const badLevelRes = await fetch(`${baseUrl}/api/interview`, {
            method: "POST",
            headers: { cookie: `token=${token}` },
            body: badLevelForm,
        })
        assert.equal(badLevelRes.status, 400)
    } finally {
        tokenBlacklistModel.findOne = originalBlacklistFindOne
        interviewReportModel.find = originalFind
        interviewReportModel.findOne = originalFindOne
        userModel.findById = originalUserFindById
        if (originalJwtSecret === undefined) {
            delete process.env.JWT_SECRET
        } else {
            process.env.JWT_SECRET = originalJwtSecret
        }
    }
})

test("POST /api/auth/refresh rotates refresh tokens and detects reuse attacks", async () => {
    const crypto = require("node:crypto")
    const originalRefreshFindOne = refreshSessionModel.findOne
    const originalRefreshDeleteOne = refreshSessionModel.deleteOne
    const originalRefreshDeleteMany = refreshSessionModel.deleteMany
    const originalRefreshCreate = refreshSessionModel.create
    const originalUserFindById = userModel.findById
    const originalJwtSecret = process.env.JWT_SECRET

    process.env.JWT_SECRET = "test-only-secret"
    const rawToken = "initial-refresh-secret-token"
    const initialHash = crypto.createHash("sha256").update(rawToken).digest("hex")

    const storedSessions = new Map([
        [
            initialHash,
            {
                _id: "sess-1",
                user: "507f1f77bcf86cd799439011",
                familyId: "fam-123",
                tokenHash: initialHash,
                expiresAt: new Date(Date.now() + 60_000),
            },
        ],
    ])

    let familyRevoked = false

    refreshSessionModel.findOne = ({ tokenHash }) => ({
        lean: async () => storedSessions.get(tokenHash) || null,
    })
    refreshSessionModel.deleteOne = async ({ _id }) => {
        for (const [k, v] of storedSessions.entries()) {
            if (v._id === _id) {
                storedSessions.delete(k)
                return { deletedCount: 1 }
            }
        }
        return { deletedCount: 0 }
    }
    refreshSessionModel.deleteMany = async ({ familyId }) => {
        if (familyId === "fam-123") familyRevoked = true
        return { deletedCount: 1 }
    }
    refreshSessionModel.create = async (doc) => {
        const record = { _id: "sess-2", ...doc }
        storedSessions.set(doc.tokenHash, record)
        return record
    }
    userModel.findById = () => ({
        select: () => ({
            lean: async () => ({
                _id: "507f1f77bcf86cd799439011",
                username: "tester",
                email: "tester@example.com",
                tokenVersion: 0,
                authProvider: "local",
            }),
        }),
    })

    try {
        const missingCookieRes = await fetch(`${baseUrl}/api/auth/refresh`, { method: "POST" })
        assert.equal(missingCookieRes.status, 401)

        const okRes = await fetch(`${baseUrl}/api/auth/refresh`, {
            method: "POST",
            headers: { cookie: `refreshToken=${rawToken}` },
        })
        assert.equal(okRes.status, 200)
        const okBody = await okRes.json()
        assert.equal(okBody.user.email, "tester@example.com")
        assert.equal(storedSessions.has(initialHash), false)
        assert.equal(storedSessions.size, 1)

        const setCookies = okRes.headers.getSetCookie ? okRes.headers.getSetCookie().join("; ") : ""
        assert.match(setCookies, /token=/)
        assert.match(setCookies, /refreshToken=/)
        assert.ok(!setCookies.includes(rawToken))

        // Simulate concurrent replay where findOne returns a row that deleteOne already consumed.
        refreshSessionModel.findOne = () => ({
            lean: async () => ({
                _id: "already-consumed-id",
                user: "507f1f77bcf86cd799439011",
                familyId: "fam-123",
                expiresAt: new Date(Date.now() + 60_000),
            }),
        })
        const reuseRes = await fetch(`${baseUrl}/api/auth/refresh`, {
            method: "POST",
            headers: { cookie: "refreshToken=replayed-token" },
        })
        assert.equal(reuseRes.status, 401)
        assert.equal(familyRevoked, true)
    } finally {
        refreshSessionModel.findOne = originalRefreshFindOne
        refreshSessionModel.deleteOne = originalRefreshDeleteOne
        refreshSessionModel.deleteMany = originalRefreshDeleteMany
        refreshSessionModel.create = originalRefreshCreate
        userModel.findById = originalUserFindById
        if (originalJwtSecret === undefined) {
            delete process.env.JWT_SECRET
        } else {
            process.env.JWT_SECRET = originalJwtSecret
        }
    }
})

test("logout-all revokes older tokenVersion JWTs, Zod validates payloads, and DELETE /account cascades", async () => {
    const originalBlacklistFindOne = tokenBlacklistModel.findOne
    const originalBlacklistUpdateOne = tokenBlacklistModel.updateOne
    const originalUserFindById = userModel.findById
    const originalUserFindByIdAndUpdate = userModel.findByIdAndUpdate
    const originalUserDeleteOne = userModel.deleteOne
    const originalReportDeleteMany = interviewReportModel.deleteMany
    const originalJobDeleteMany = reportJobModel.deleteMany
    const originalRefreshDeleteMany = refreshSessionModel.deleteMany
    const originalReviewDeleteMany = reviewModel.deleteMany
    const originalBugFind = bugReportModel.find
    const originalBugDeleteMany = bugReportModel.deleteMany
    const originalJwtSecret = process.env.JWT_SECRET

    process.env.JWT_SECRET = "test-only-secret"
    const oldToken = jwt.sign(
        { id: "507f1f77bcf86cd799439055", username: "secuser", ver: 0 },
        process.env.JWT_SECRET,
        { expiresIn: "15m" }
    )
    const freshToken = jwt.sign(
        { id: "507f1f77bcf86cd799439056", username: "deluser", ver: 0 },
        process.env.JWT_SECRET,
        { expiresIn: "15m" }
    )

    tokenBlacklistModel.findOne = () => ({ lean: async () => null })
    tokenBlacklistModel.updateOne = async () => ({ acknowledged: true })
    userModel.findByIdAndUpdate = () => ({
        select: () => ({ lean: async () => ({ tokenVersion: 1 }) }),
    })

    const deletedCounts = { reports: 0, jobs: 0, sessions: 0, reviews: 0, bugs: 0, users: 0 }
    interviewReportModel.deleteMany = async () => { deletedCounts.reports += 1; return { deletedCount: 2 } }
    reportJobModel.deleteMany = async () => { deletedCounts.jobs += 1; return { deletedCount: 1 } }
    refreshSessionModel.deleteMany = async () => { deletedCounts.sessions += 1; return { deletedCount: 1 } }
    reviewModel.deleteMany = async () => { deletedCounts.reviews += 1; return { deletedCount: 1 } }
    bugReportModel.find = () => ({ select: () => ({ lean: async () => [] }) })
    bugReportModel.deleteMany = async () => { deletedCounts.bugs += 1; return { deletedCount: 1 } }
    userModel.deleteOne = async () => { deletedCounts.users += 1; return { deletedCount: 1 } }

    try {
        const mismatchReset = await fetch(`${baseUrl}/api/auth/reset-password`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                email: "a@example.com",
                otp: "123456",
                newPassword: "StrongPassword1",
                confirmPassword: "DifferentPassword1",
            }),
        })
        assert.equal(mismatchReset.status, 400)
        assert.match((await mismatchReset.json()).message, /do not match/i)

        const logoutAllRes = await fetch(`${baseUrl}/api/auth/logout-all`, {
            method: "POST",
            headers: { cookie: `token=${oldToken}` },
        })
        assert.equal(logoutAllRes.status, 200)

        // Same version=0 token must now be rejected immediately by authUser middleware.
        userModel.findById = () => ({
            select: () => ({ lean: async () => ({ _id: "507f1f77bcf86cd799439055", username: "secuser", email: "s@e.com" }) }),
        })
        const revokedGetMe = await fetch(`${baseUrl}/api/auth/get-me`, {
            headers: { cookie: `token=${oldToken}` },
        })
        assert.equal(revokedGetMe.status, 401)

        // Account deletion validation & password verification + cascade cleanup.
        const badConfirmRes = await fetch(`${baseUrl}/api/auth/account`, {
            method: "DELETE",
            headers: { "Content-Type": "application/json", cookie: `token=${freshToken}` },
            body: JSON.stringify({ confirmText: "NOPE" }),
        })
        assert.equal(badConfirmRes.status, 400)

        const hashed = await bcrypt.hash("MySecret123", 4)
        userModel.findById = async () => ({
            _id: "507f1f77bcf86cd799439056",
            authProvider: "local",
            password: hashed,
            photoURL: "",
            tokenVersion: 0,
        })

        const wrongPassDel = await fetch(`${baseUrl}/api/auth/account`, {
            method: "DELETE",
            headers: { "Content-Type": "application/json", cookie: `token=${freshToken}` },
            body: JSON.stringify({ confirmText: "DELETE", password: "WrongPassword1" }),
        })
        assert.equal(wrongPassDel.status, 401)

        const okDelRes = await fetch(`${baseUrl}/api/auth/account`, {
            method: "DELETE",
            headers: { "Content-Type": "application/json", cookie: `token=${freshToken}` },
            body: JSON.stringify({ confirmText: "DELETE", password: "MySecret123" }),
        })
        assert.equal(okDelRes.status, 200)
        assert.deepEqual(deletedCounts, { reports: 1, jobs: 1, sessions: 2, reviews: 1, bugs: 1, users: 1 })
    } finally {
        tokenBlacklistModel.findOne = originalBlacklistFindOne
        tokenBlacklistModel.updateOne = originalBlacklistUpdateOne
        userModel.findById = originalUserFindById
        userModel.findByIdAndUpdate = originalUserFindByIdAndUpdate
        userModel.deleteOne = originalUserDeleteOne
        interviewReportModel.deleteMany = originalReportDeleteMany
        reportJobModel.deleteMany = originalJobDeleteMany
        refreshSessionModel.deleteMany = originalRefreshDeleteMany
        reviewModel.deleteMany = originalReviewDeleteMany
        bugReportModel.find = originalBugFind
        bugReportModel.deleteMany = originalBugDeleteMany
        if (originalJwtSecret === undefined) {
            delete process.env.JWT_SECRET
        } else {
            process.env.JWT_SECRET = originalJwtSecret
        }
    }
})

test("Sentry helper degrades to a safe no-op when SENTRY_DSN is unset", () => {
    const { isSentryEnabled, initSentry, captureException } = require("../src/config/sentry")
    const prevDsn = process.env.SENTRY_DSN
    delete process.env.SENTRY_DSN
    try {
        assert.equal(isSentryEnabled(), false)
        assert.equal(initSentry(), null)
        assert.doesNotThrow(() => captureException(new Error("test-error"), { scope: "unit" }))
    } finally {
        if (prevDsn !== undefined) {
            process.env.SENTRY_DSN = prevDsn
        }
    }
})

test("Feedback review and bug report APIs validate inputs, store trusted media, and isolate users", async () => {
    const originalBlacklistFindOne = tokenBlacklistModel.findOne
    const originalReviewFind = reviewModel.find
    const originalReviewCount = reviewModel.countDocuments
    const originalReviewAggregate = reviewModel.aggregate
    const originalReviewFindOneAndUpdate = reviewModel.findOneAndUpdate
    const originalUserFindById = userModel.findById
    const originalBugCreate = bugReportModel.create
    const originalBugFind = bugReportModel.find
    const originalJwtSecret = process.env.JWT_SECRET

    process.env.JWT_SECRET = "test-only-secret"
    tokenBlacklistModel.findOne = () => ({ lean: async () => null })
    const userId = "507f1f77bcf86cd799439088"
    const userToken = jwt.sign({ id: userId, username: "reviewer" }, process.env.JWT_SECRET, {
        expiresIn: "15m",
    })

    try {
        reviewModel.find = () => ({
            sort: () => ({
                skip: () => ({
                    limit: () => ({
                        select: () => ({
                            lean: async () => [
                                {
                                    _id: "rev-1",
                                    authorName: "Aarav",
                                    authorRole: "SDE",
                                    rating: 5,
                                    category: "mock_practice",
                                    headline: "Realistic rubric scoring",
                                    comment: "Helped me sharpen my Redis answers before onsite rounds.",
                                    createdAt: "2026-12-01T10:00:00.000Z",
                                },
                            ],
                        }),
                    }),
                }),
            }),
        })
        reviewModel.countDocuments = async () => 12
        reviewModel.aggregate = async () => [
            { _id: 5, count: 9 },
            { _id: 4, count: 2 },
            { _id: 2, count: 1 },
        ]

        const publicReviewsRes = await fetch(`${baseUrl}/api/feedback/reviews`)
        assert.equal(publicReviewsRes.status, 200)
        const publicData = await publicReviewsRes.json()
        assert.equal(publicData.averageRating, 4.6)
        assert.equal(publicData.totalReviews, 12)
        assert.deepEqual(publicData.ratingBreakdown, { 5: 9, 4: 2, 3: 0, 2: 1, 1: 0 })
        assert.equal(publicData.reviews.length, 1)

        // Rejects invalid star rating cleanly via Zod.
        const badReviewRes = await fetch(`${baseUrl}/api/feedback/reviews`, {
            method: "POST",
            headers: { "Content-Type": "application/json", cookie: `token=${userToken}` },
            body: JSON.stringify({ rating: 7, comment: "Great product!" }),
        })
        assert.equal(badReviewRes.status, 400)

        userModel.findById = () => ({
            select: () => ({
                lean: async () => ({
                    _id: userId,
                    username: "reviewer",
                    email: "reviewer@example.com",
                    displayName: "Reviewer Pro",
                    photoURL: "",
                    preferredExperienceLevel: "mid",
                }),
            }),
        })

        reviewModel.findOneAndUpdate = async (_filter, doc) => ({ _id: "rev-me", ...doc })

        const saveReviewRes = await fetch(`${baseUrl}/api/feedback/reviews`, {
            method: "POST",
            headers: { "Content-Type": "application/json", cookie: `token=${userToken}` },
            body: JSON.stringify({
                rating: 5,
                category: "ai_reports",
                headline: "Super detailed skill gaps",
                comment: "The ATS bullet rewrites pinpointed my exact weak bullets.",
                isPublic: true,
            }),
        })
        assert.equal(saveReviewRes.status, 200)
        const savedReviewData = await saveReviewRes.json()
        assert.equal(savedReviewData.review.rating, 5)
        assert.equal(savedReviewData.review.authorName, "Reviewer Pro")

        // Bug reports require auth and reject untrusted non-Cloudinary URLs cleanly while saving valid reports.
        const unauthBugRes = await fetch(`${baseUrl}/api/feedback/bugs`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ title: "Button issue", description: "Button overlaps text on mobile." }),
        })
        assert.equal(unauthBugRes.status, 401)

        let capturedDoc = null
        bugReportModel.create = async (doc) => {
            capturedDoc = doc
            return { _id: "bug-1", status: "open", ...doc }
        }

        const createBugRes = await fetch(`${baseUrl}/api/feedback/bugs`, {
            method: "POST",
            headers: { "Content-Type": "application/json", cookie: `token=${userToken}` },
            body: JSON.stringify({
                title: "Video preview stutters in Safari",
                category: "ui_layout",
                severity: "high",
                description: "Attached both a screenshot and screen clip showing layout shift.",
                attachments: [
                    {
                        url: `https://res.cloudinary.com/demo/video/upload/rprep-ai/bug-reports/${userId}/clip.webm`,
                        publicId: `rprep-ai/bug-reports/${userId}/clip`,
                        resourceType: "video",
                        originalName: "clip.webm",
                        mimeType: "video/webm",
                        bytes: 1200400,
                    },
                    {
                        url: "https://evil.example.com/spoof.png",
                        publicId: "evil/spoof",
                        resourceType: "image",
                    },
                ],
                environment: {
                    routePath: "/dashboard",
                    viewport: "1366x768",
                },
            }),
        })
        assert.equal(createBugRes.status, 201)
        assert.equal(capturedDoc.attachments.length, 1)
        assert.equal(capturedDoc.attachments[0].resourceType, "video")
        assert.equal(capturedDoc.environment.viewport, "1366x768")

        bugReportModel.find = () => ({
            sort: () => ({
                limit: () => ({
                    lean: async () => [{ _id: "bug-1", title: capturedDoc.title, status: "open" }],
                }),
            }),
        })

        const myBugsRes = await fetch(`${baseUrl}/api/feedback/bugs/me`, {
            headers: { cookie: `token=${userToken}` },
        })
        assert.equal(myBugsRes.status, 200)
        const myBugsData = await myBugsRes.json()
        assert.equal(myBugsData.bugReports.length, 1)
    } finally {
        tokenBlacklistModel.findOne = originalBlacklistFindOne
        reviewModel.find = originalReviewFind
        reviewModel.countDocuments = originalReviewCount
        reviewModel.aggregate = originalReviewAggregate
        reviewModel.findOneAndUpdate = originalReviewFindOneAndUpdate
        userModel.findById = originalUserFindById
        bugReportModel.create = originalBugCreate
        bugReportModel.find = originalBugFind
        if (originalJwtSecret === undefined) {
            delete process.env.JWT_SECRET
        } else {
            process.env.JWT_SECRET = originalJwtSecret
        }
    }
})

test("Admin APIs enforce admin access, block spamming users immediately, and report API/DB usage", async () => {
    const { setUserBlockedCache } = require("../src/services/tokenBlacklist.service")
    const originalBlacklistFindOne = tokenBlacklistModel.findOne
    const originalUserFindById = userModel.findById
    const originalUserFindByIdAndUpdate = userModel.findByIdAndUpdate
    const originalUserFind = userModel.find
    const originalUserCount = userModel.countDocuments
    const originalReportCount = interviewReportModel.countDocuments
    const originalReportAggregate = interviewReportModel.aggregate
    const originalJobFind = reportJobModel.find
    const originalJobCount = reportJobModel.countDocuments
    const originalJobAggregate = reportJobModel.aggregate
    const originalCacheCount = aiCacheModel.countDocuments
    const originalReviewCount = reviewModel.countDocuments
    const originalBugCount = bugReportModel.countDocuments
    const originalBugAggregate = bugReportModel.aggregate
    const originalBugUpdate = bugReportModel.findByIdAndUpdate
    const originalRefreshCount = refreshSessionModel.countDocuments
    const originalRefreshDeleteMany = refreshSessionModel.deleteMany
    const originalJwtSecret = process.env.JWT_SECRET
    const originalAdminEmails = process.env.ADMIN_EMAILS

    process.env.JWT_SECRET = "test-only-secret"
    process.env.ADMIN_EMAILS = "boss@rprep.ai"
    tokenBlacklistModel.findOne = () => ({ lean: async () => null })

    const adminId = "507f1f77bcf86cd799439091"
    const spammerId = "507f1f77bcf86cd799439092"
    const adminToken = jwt.sign({ id: adminId, username: "boss", ver: 0 }, process.env.JWT_SECRET, {
        expiresIn: "15m",
    })
    const spammerToken = jwt.sign({ id: spammerId, username: "spammer", ver: 0 }, process.env.JWT_SECRET, {
        expiresIn: "15m",
    })

    let spammerState = {
        _id: spammerId,
        username: "spammer",
        email: "spammer@example.com",
        displayName: "Spam Bot",
        role: "user",
        tokenVersion: 0,
        isBlocked: false,
        blockedReason: "",
    }

    try {
        userModel.findById = (id) => ({
            select: () => ({
                lean: async () => {
                    if (String(id) === adminId) {
                        return { _id: adminId, email: "boss@rprep.ai", role: "user", isBlocked: false }
                    }
                    return { ...spammerState }
                },
            }),
        })

        // Non-admin receives 403 immediately.
        const forbiddenRes = await fetch(`${baseUrl}/api/admin/overview`, {
            headers: { cookie: `token=${spammerToken}` },
        })
        assert.equal(forbiddenRes.status, 403)

        userModel.countDocuments = async () => 5
        interviewReportModel.countDocuments = async () => 24
        bugReportModel.countDocuments = async () => 2
        reviewModel.countDocuments = async () => 8
        reportJobModel.find = () => ({
            select: () => ({
                lean: async () => [
                    { status: "completed", cacheHit: false, user: spammerId },
                    { status: "completed", cacheHit: true, user: adminId },
                ],
            }),
        })

        const overviewRes = await fetch(`${baseUrl}/api/admin/overview`, {
            headers: { cookie: `token=${adminToken}` },
        })
        assert.equal(overviewRes.status, 200)
        const overviewData = await overviewRes.json()
        assert.equal(overviewData.overview.totalUsers, 5)
        assert.equal(overviewData.overview.reportsToday, 2)
        assert.equal(overviewData.overview.cacheHitsToday, 1)

        // Blocking user revokes active sessions & locks spammer out immediately.
        refreshSessionModel.deleteMany = async () => ({ deletedCount: 1 })
        userModel.findByIdAndUpdate = (_id, update) => {
            spammerState = { ...spammerState, ...update }
            return {
                select: () => ({ lean: async () => ({ ...spammerState }) }),
            }
        }

        const blockRes = await fetch(`${baseUrl}/api/admin/users/${spammerId}/block`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json", cookie: `token=${adminToken}` },
            body: JSON.stringify({ isBlocked: true, reason: "Rate limit abuse" }),
        })
        assert.equal(blockRes.status, 200)
        assert.equal((await blockRes.json()).user.isBlocked, true)

        const blockedTokenAttempt = await fetch(`${baseUrl}/api/auth/get-me`, {
            headers: { cookie: `token=${spammerToken}` },
        })
        assert.equal(blockedTokenAttempt.status, 403)

        // Admin usage telemetry endpoint returns Gemini quota + collection breakdown cleanly.
        reportJobModel.aggregate = async () => [{ _id: spammerId, used: 12 }]
        reportJobModel.countDocuments = async () => 18
        aiCacheModel.countDocuments = async () => 11
        refreshSessionModel.countDocuments = async () => 4
        bugReportModel.aggregate = async () => [{ _id: null, totalFiles: 3, totalBytes: 2048000 }]
        userModel.find = () => ({
            select: () => ({ lean: async () => [spammerState] }),
        })

        const usageRes = await fetch(`${baseUrl}/api/admin/usage`, {
            headers: { cookie: `token=${adminToken}` },
        })
        assert.equal(usageRes.status, 200)
        const usageData = await usageRes.json()
        assert.equal(usageData.apiUsage.jobStats.uncachedAiCallsToday, 1)
        assert.equal(usageData.databaseUsage.cloudinaryMedia.bugAttachmentBytes, 2048000)
        assert.equal(usageData.databaseUsage.collections.length, 7)
        assert.equal(usageData.alerts.thresholdPct, 90)
        const meterIds = usageData.storageMeters.map((m) => m.id)
        assert.deepEqual(meterIds, [
            "mongo_storage",
            "cloudinary_storage",
            "cloudinary_bandwidth",
            "redis_memory",
            "gemini_daily_global",
            "node_heap_memory",
        ])

        // Automatic 90%+ threshold alert fires without any manual button click when Cloudinary credits or storage hit >=90%.
        const prevCloudMb = process.env.CLOUDINARY_STORAGE_LIMIT_MB
        const prevCloudName = process.env.CLOUDINARY_CLOUD_NAME
        const prevCloudKey = process.env.CLOUDINARY_API_KEY
        const prevCloudSecret = process.env.CLOUDINARY_API_SECRET
        const prevAlertEmail = process.env.ADMIN_ALERT_EMAIL
        const prevSmtpUser = process.env.SMTP_USER
        const prevSmtpPass = process.env.SMTP_APP_PASSWORD
        const origTransport = nodemailer.createTransport
        const origCloudinaryUsage = cloudinary.api.usage
        const autoSent = []

        clearAlertLogsForTest()
        process.env.CLOUDINARY_STORAGE_LIMIT_MB = "2"
        process.env.CLOUDINARY_CLOUD_NAME = "demo-cloud"
        process.env.CLOUDINARY_API_KEY = "demo-key"
        process.env.CLOUDINARY_API_SECRET = "demo-secret"
        process.env.ADMIN_ALERT_EMAIL = "author@gmail.com"
        process.env.SMTP_USER = `auto-monitor-${Date.now()}@gmail.com`
        process.env.SMTP_APP_PASSWORD = "auto-test-password"
        cloudinary.api.usage = async () => ({
            plan: "Free",
            storage: { usage: 1950000, limit: 2097152 },
            bandwidth: { usage: 100000, limit: 26843545600 },
            credits: { usage: 23, limit: 25 },
            resources: 12,
            transformations: { usage: 140 },
            rate_limit_allowed: 500,
            rate_limit_remaining: 495,
        })
        nodemailer.createTransport = () => ({
            sendMail: async (mail) => {
                autoSent.push(mail)
                return { messageId: "auto-alert-1" }
            },
        })

        try {
            const autoSnapshot = await collectSystemUsageSnapshot()
            const cloudinaryMeter = autoSnapshot.storageMeters.find((m) => m.id === "cloudinary_storage")
            const creditsMeter = autoSnapshot.storageMeters.find((m) => m.id === "cloudinary_credits")
            assert.equal(cloudinaryMeter.status, "critical")
            assert.equal(creditsMeter.status, "critical")
            assert.equal(creditsMeter.percentUsed, 92)
            assert.ok(autoSent.length >= 2)
            assert.ok(
                autoSent.some(
                    (mail) => mail.to === "author@gmail.com" && /Cloudinary Monthly Credits/i.test(mail.subject)
                )
            )
        } finally {
            cloudinary.api.usage = origCloudinaryUsage
            nodemailer.createTransport = origTransport
            clearAlertLogsForTest()
            if (prevCloudMb === undefined) delete process.env.CLOUDINARY_STORAGE_LIMIT_MB
            else process.env.CLOUDINARY_STORAGE_LIMIT_MB = prevCloudMb
            if (prevCloudName === undefined) delete process.env.CLOUDINARY_CLOUD_NAME
            else process.env.CLOUDINARY_CLOUD_NAME = prevCloudName
            if (prevCloudKey === undefined) delete process.env.CLOUDINARY_API_KEY
            else process.env.CLOUDINARY_API_KEY = prevCloudKey
            if (prevCloudSecret === undefined) delete process.env.CLOUDINARY_API_SECRET
            else process.env.CLOUDINARY_API_SECRET = prevCloudSecret
            if (prevAlertEmail === undefined) delete process.env.ADMIN_ALERT_EMAIL
            else process.env.ADMIN_ALERT_EMAIL = prevAlertEmail
            if (prevSmtpUser === undefined) delete process.env.SMTP_USER
            else process.env.SMTP_USER = prevSmtpUser
            if (prevSmtpPass === undefined) delete process.env.SMTP_APP_PASSWORD
            else process.env.SMTP_APP_PASSWORD = prevSmtpPass
        }

        // Bug triage status update works for admins.
        bugReportModel.findByIdAndUpdate = (_id, update) => ({
            lean: async () => ({ _id: "507f1f77bcf86cd799439077", title: "Mobile nav", status: update.status }),
        })
        const statusRes = await fetch(`${baseUrl}/api/admin/bugs/507f1f77bcf86cd799439077/status`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json", cookie: `token=${adminToken}` },
            body: JSON.stringify({ status: "resolved" }),
        })
        assert.equal(statusRes.status, 200)
        assert.equal((await statusRes.json()).bugReport.status, "resolved")

        await setUserBlockedCache(spammerId, false)
    } finally {
        clearAlertLogsForTest()
        tokenBlacklistModel.findOne = originalBlacklistFindOne
        userModel.findById = originalUserFindById
        userModel.findByIdAndUpdate = originalUserFindByIdAndUpdate
        userModel.find = originalUserFind
        userModel.countDocuments = originalUserCount
        interviewReportModel.countDocuments = originalReportCount
        interviewReportModel.aggregate = originalReportAggregate
        reportJobModel.find = originalJobFind
        reportJobModel.countDocuments = originalJobCount
        reportJobModel.aggregate = originalJobAggregate
        aiCacheModel.countDocuments = originalCacheCount
        reviewModel.countDocuments = originalReviewCount
        bugReportModel.countDocuments = originalBugCount
        bugReportModel.aggregate = originalBugAggregate
        bugReportModel.findByIdAndUpdate = originalBugUpdate
        refreshSessionModel.countDocuments = originalRefreshCount
        refreshSessionModel.deleteMany = originalRefreshDeleteMany
        if (originalJwtSecret === undefined) delete process.env.JWT_SECRET
        else process.env.JWT_SECRET = originalJwtSecret
        if (originalAdminEmails === undefined) delete process.env.ADMIN_EMAILS
        else process.env.ADMIN_EMAILS = originalAdminEmails
    }
})

test("quotaAlert.service sends author Gmail alert when usage crosses >=90% and throttles duplicates", async () => {
    const originalCreateTransport = nodemailer.createTransport
    const originalSmtpUser = process.env.SMTP_USER
    const originalSmtpPass = process.env.SMTP_APP_PASSWORD
    const sentEmails = []

    clearAlertLogsForTest()
    process.env.SMTP_USER = `alert-tester-${Date.now()}@gmail.com`
    process.env.SMTP_APP_PASSWORD = "test-app-password-secret"
    nodemailer.createTransport = () => ({
        sendMail: async (mailOptions) => {
            sentEmails.push(mailOptions)
            return { messageId: "mock-alert-id" }
        },
    })

    try {
        const limitsOverride = {
            alertThresholdPct: 90,
            alertEmail: "author@gmail.com",
        }

        const belowRes = await checkAndNotifyQuotaThreshold({
            metricKey: "cloudinary_storage_test",
            resourceName: "Cloudinary Media Storage",
            usedValue: 800,
            limitValue: 1000,
            usedLabel: "800 MB",
            limitLabel: "1000 MB",
            limitsOverride,
        })
        assert.equal(belowRes.triggered, false)
        assert.equal(belowRes.sent, false)
        assert.equal(sentEmails.length, 0)

        const crossedRes = await checkAndNotifyQuotaThreshold({
            metricKey: "cloudinary_storage_test",
            resourceName: "Cloudinary Media Storage",
            usedValue: 920,
            limitValue: 1000,
            usedLabel: "920 MB",
            limitLabel: "1000 MB",
            recommendation: "Upgrade Cloudinary quota or delete unused bug attachments.",
            limitsOverride,
        })
        assert.equal(crossedRes.triggered, true)
        assert.equal(crossedRes.sent, true)
        assert.equal(crossedRes.percentUsed, 92)
        assert.equal(sentEmails.length, 1)
        assert.equal(sentEmails[0].to, "author@gmail.com")
        assert.match(sentEmails[0].subject, /92%/)
        assert.match(sentEmails[0].text, /Threshold:\s*90%/)

        const duplicateRes = await checkAndNotifyQuotaThreshold({
            metricKey: "cloudinary_storage_test",
            resourceName: "Cloudinary Media Storage",
            usedValue: 950,
            limitValue: 1000,
            usedLabel: "950 MB",
            limitLabel: "1000 MB",
            limitsOverride,
        })
        assert.equal(duplicateRes.triggered, true)
        assert.equal(duplicateRes.sent, false)
        assert.equal(duplicateRes.throttled, true)
        assert.equal(sentEmails.length, 1)
        assert.equal(getRecentAlertLogs().length, 1)
    } finally {
        clearAlertLogsForTest()
        nodemailer.createTransport = originalCreateTransport
        if (originalSmtpUser === undefined) delete process.env.SMTP_USER
        else process.env.SMTP_USER = originalSmtpUser
        if (originalSmtpPass === undefined) delete process.env.SMTP_APP_PASSWORD
        else process.env.SMTP_APP_PASSWORD = originalSmtpPass
    }
})
