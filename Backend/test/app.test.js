const assert = require("node:assert/strict")
const { after, before, test } = require("node:test")
const bcrypt = require("bcryptjs")
const jwt = require("jsonwebtoken")
const userModel = require("../src/models/user.model")
const tokenBlacklistModel = require("../src/models/blacklist.model")
const interviewReportModel = require("../src/models/interviewReport.model")
const reportJobModel = require("../src/models/reportJob.model")
const aiCacheModel = require("../src/models/aiCache.model")
const { interviewReportSchema, validateUniqueQuestions } = require("../src/services/ai.service")
const { hashReportInputs, getCachedReport, consumeDailyAiQuota } = require("../src/services/aiCache.service")
const { createRateLimiter } = require("../src/middlewares/rateLimit.middleware")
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
    const originalJwtSecret = process.env.JWT_SECRET
    const password = "ValidPassword123"
    const hashedPassword = await bcrypt.hash(password, 4)

    process.env.JWT_SECRET = "test-only-secret"

    try {
        userModel.findOne = async ({ email }) => {
            assert.equal(email, "user@example.com")
            return {
                _id: "test-user-id",
                username: "test-user",
                email,
                displayName: "",
                photoURL: "",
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
        assert.match(successRes.headers.get("set-cookie"), /token=/)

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
