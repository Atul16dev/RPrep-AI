const assert = require("node:assert/strict")
const { after, before, test } = require("node:test")
const bcrypt = require("bcryptjs")
const jwt = require("jsonwebtoken")
const userModel = require("../src/models/user.model")
const tokenBlacklistModel = require("../src/models/blacklist.model")
const interviewReportModel = require("../src/models/interviewReport.model")
const { interviewReportSchema, validateUniqueQuestions } = require("../src/services/ai.service")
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
        database: "disconnected"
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
