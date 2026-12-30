const express = require("express");
const crypto = require("crypto");
const mongoose = require("mongoose");
const { getRedisStatus } = require("./config/redis");
const { captureException } = require("./config/sentry");

const cookieParser = require("cookie-parser")
const cors = require("cors")

const app = express();

app.disable("x-powered-by")

if (process.env.NODE_ENV === "production") {
    app.set("trust proxy", 1)
}

app.use((req, res, next) => {
    const incomingId = req.headers["x-request-id"]
    const requestId = typeof incomingId === "string" && incomingId.trim()
        ? incomingId.trim().slice(0, 64)
        : crypto.randomUUID()

    req.requestId = requestId
    res.setHeader("X-Request-Id", requestId)

    const startedAt = process.hrtime.bigint()
    res.on("finish", () => {
        if (process.env.NODE_ENV === "test") return
        const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6
        console.log(JSON.stringify({
            level: "info",
            requestId,
            method: req.method,
            path: req.originalUrl,
            status: res.statusCode,
            durationMs: Number(durationMs.toFixed(1))
        }))
    })

    res.setHeader("X-Content-Type-Options", "nosniff")
    res.setHeader("X-Frame-Options", "DENY")
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin")
    res.setHeader("Permissions-Policy", "camera=(), microphone=(self), geolocation=(), display-capture=(self)")
    if (process.env.NODE_ENV === "production" && (req.secure || req.headers["x-forwarded-proto"] === "https")) {
        res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
    }
    next()
})

app.use(express.json({ limit: "100kb" }))
app.use(cookieParser())
const configuredOrigins = process.env.CORS_ORIGIN
    ?.split(",")
    .map((origin) => origin.trim())
    .filter(Boolean)

if (configuredOrigins?.includes("*")) {
    throw new Error("CORS_ORIGIN must contain explicit origins when credentials are enabled.")
}

const allowedOrigins = new Set([
    ...(configuredOrigins || []),
    "https://r-prep-ai.vercel.app",
    ...(process.env.NODE_ENV === "production"
        ? []
        : [
              "http://localhost:5173",
              "http://localhost:5174",
              "http://127.0.0.1:5173",
              "http://127.0.0.1:5174",
          ])
])

app.use(cors({
    origin: [...allowedOrigins],
    credentials: true
}))

app.get("/health", (req, res) => {
    const databaseConnected = mongoose.connection.readyState === 1

    res.status(databaseConnected ? 200 : 503).json({
        status: databaseConnected ? "ok" : "unavailable",
        database: databaseConnected ? "connected" : "disconnected",
        redis: getRedisStatus()
    })
})

const authRouter = require("./routes/auth.routes")
const interviewRouter = require("./routes/interview.routes")
const feedbackRouter = require("./routes/feedback.routes")
const adminRouter = require("./routes/admin.routes")
 
app.use("/api/auth", authRouter)
app.use("/api/interview", interviewRouter)
app.use("/api/feedback", feedbackRouter)
app.use("/api/admin", adminRouter)

app.use("/api", (req, res) => {
    res.status(404).json({ message: "API route not found" })
})

app.use((error, req, res, next) => {
    if (res.headersSent) {
        return next(error)
    }

    const status = error.statusCode || error.status
        || (error.code === "LIMIT_FILE_SIZE" ? 413 : 0)
        || (error.code === "LIMIT_UNEXPECTED_FILE" ? 400 : 500)
    const message = status >= 500 ? "Internal server error" : error.message

    if (status >= 500) {
        console.error("Unhandled request error:", error)
        captureException(error, {
            requestId: req.requestId,
            method: req.method,
            path: req.originalUrl,
        })
    }

    return res.status(status).json({ message })
})

module.exports = app;
