require("dotenv").config()
const mongoose = require("mongoose")
const app = require("./src/app")
const connectToDB = require("./src/config/database")
const { getRedisClient, closeRedisClients } = require("./src/config/redis")
const { initSentry } = require("./src/config/sentry")
const { startSystemQuotaMonitor } = require("./src/services/systemUsage.service")

const requiredStartupEnvVars = ["MONGO_URI", "JWT_SECRET"]

function validateStartupEnv() {
    const missing = requiredStartupEnvVars.filter((name) => !process.env[name]?.trim())
    if (missing.length > 0) {
        console.error(`Missing required environment variable(s): ${missing.join(", ")}`)
        process.exit(1)
    }
}

let activeServer = null

function registerShutdownHandlers() {
    const shutdown = async (signal) => {
        console.log(`${signal} received. Shutting down gracefully...`)
        if (activeServer) {
            await new Promise((resolve) => activeServer.close(resolve))
        }
        await closeRedisClients()
        if (mongoose.connection.readyState !== 0) {
            await mongoose.connection.close()
        }
        process.exit(0)
    }

    process.once("SIGINT", () => shutdown("SIGINT"))
    process.once("SIGTERM", () => shutdown("SIGTERM"))
}

async function startServer() {
    validateStartupEnv()
    initSentry()
    registerShutdownHandlers()
    getRedisClient()

    while (true) {
        try {
            await connectToDB()
            startSystemQuotaMonitor()
            const port = process.env.PORT || 3000
            activeServer = app.listen(port, () => {
                console.log(`Server is running on port ${port}`)
            })
            activeServer.on("error", (err) => {
                console.error("HTTP server error:", err.message)
                process.exit(1)
            })
            return
        } catch {
            console.error("Database unavailable. Retrying connection in 5 seconds...")
            await new Promise((resolve) => setTimeout(resolve, 5000))
        }
    }
}

startServer()