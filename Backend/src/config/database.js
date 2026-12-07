const mongoose = require("mongoose")
const { ensureRetentionTtlIndex } = require("../models/interviewReport.model")

async function connectToDB(){
    try {
        await mongoose.connect(process.env.MONGO_URI, {
            serverSelectionTimeoutMS: 10000,
            family: 4
        })

        console.log("Connected to Database")
        await ensureRetentionTtlIndex()
    } catch (error) {
        console.error("Database connection failed:", error.message)
        throw error
    }
}

module.exports = connectToDB;