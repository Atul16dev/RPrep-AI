const mongoose = require("mongoose");

const configuredRetentionDays = Number.parseInt(process.env.HISTORY_RETENTION_DAYS || "30", 10);
const historyRetentionDays = Number.isFinite(configuredRetentionDays) && configuredRetentionDays > 0
    ? configuredRetentionDays
    : 30;

const technicalQuestionSchema = new mongoose.Schema(
    {
        question: {
            type: String,
            required: true
        },

        topic: {
            type: String,
            required: true
        },

        difficulty: {
            type: String,
            enum: ["easy", "medium", "hard"],
            required: true
        },

        reason: {
            type: String,
            required: true
        },

        intention: {
            type: String,
            required: true
        },

        answer: {
            type: String,
            required: true
        }
    },
    {
        _id: false
    }
);


const behavioralQuestionSchema = new mongoose.Schema(
    {
        question: {
            type: String,
            required: true
        },

        category: {
            type: String,
            required: true
        },

        reason: {
            type: String,
            required: true
        },

        intention: {
            type: String,
            required: true
        },

        answer: {
            type: String,
            required: true
        }
    },
    {
        _id: false
    }
);


const skillGapSchema = new mongoose.Schema(
    {
        skill: {
            type: String,
            required: true
        },

        severity: {
            type: String,
            enum: ["low", "medium", "high"],
            required: true
        }
    },
    {
        _id: false
    }
);


const preparationPlanSchema = new mongoose.Schema(
    {
        day: {
            type: Number,
            required: true
        },

        focus: {
            type: String,
            required: true
        },

        tasks: {
            type: [String],
            required: true
        }
    },
    {
        _id: false
    }
);

const bulletRewriteSchema = new mongoose.Schema(
    {
        original: {
            type: String,
            required: true
        },
        improved: {
            type: String,
            required: true
        },
        reason: {
            type: String,
            required: true
        }
    },
    {
        _id: false
    }
);

const atsAnalysisSchema = new mongoose.Schema(
    {
        atsScore: {
            type: Number,
            min: 0,
            max: 100,
            default: 0
        },
        matchedKeywords: {
            type: [String],
            default: []
        },
        missingKeywords: {
            type: [String],
            default: []
        },
        bulletRewrites: {
            type: [bulletRewriteSchema],
            default: []
        }
    },
    {
        _id: false
    }
);

const practiceAttemptSchema = new mongoose.Schema(
    {
        questionType: {
            type: String,
            enum: ["technical", "behavioral"],
            required: true
        },
        questionIndex: {
            type: Number,
            min: 0,
            required: true
        },
        question: {
            type: String,
            required: true
        },
        userAnswer: {
            type: String,
            required: true
        },
        overallScore: {
            type: Number,
            min: 0,
            max: 100,
            required: true
        },
        scores: {
            clarity: { type: Number, min: 0, max: 10, required: true },
            depth: { type: Number, min: 0, max: 10, required: true },
            accuracy: { type: Number, min: 0, max: 10, required: true },
            structure: { type: Number, min: 0, max: 10, required: true }
        },
        modelFeedback: {
            type: String,
            required: true
        },
        strengths: {
            type: [String],
            default: []
        },
        improvements: {
            type: [String],
            default: []
        },
        followUpQuestions: {
            type: [String],
            default: []
        },
        practicedAt: {
            type: Date,
            default: Date.now
        }
    },
    {
        _id: false
    }
);

const interviewReportSchema = new mongoose.Schema(
    {
        candidateName: {
            type: String,
            required: true
        },

        position: {
            type: String,
            required: true
        },

        experienceLevel: {
            type: String,
            enum: ["fresher", "mid", "senior"],
            default: "fresher"
        },

        focusMode: {
            type: String,
            enum: ["full", "dsa", "system_design", "behavioral"],
            default: "full"
        },

        interviewerFeedback: {
            type: String,
            required: true
        },

        matchScore: {
            type: Number,
            min: 0,
            max: 100,
            required: true
        },

        atsAnalysis: {
            type: atsAnalysisSchema,
            default: null
        },

        technicalQuestions: {
            type: [technicalQuestionSchema],
            required: true
        },

        behavioralQuestions: {
            type: [behavioralQuestionSchema],
            required: true
        },

        skillGaps: {
            type: [skillGapSchema],
            required: true
        },

        preparationPlan: {
            type: [preparationPlanSchema],
            required: true
        },
        jobDescription: {
            type: String,
            required: true,
            trim: true
        },
        completedTasks: {
            type: [String],
            default: []
        },
        practiceAttempts: {
            type: [practiceAttemptSchema],
            default: []
        },
        user:{
            type: mongoose.Schema.Types.ObjectId,
            ref:"users",
            required: true,
            index: true
        }
    },
    {
        timestamps: true
    }
);

const historyRetentionSeconds = historyRetentionDays * 24 * 60 * 60;

interviewReportSchema.index({ user: 1, createdAt: -1 });
interviewReportSchema.index({ position: "text", jobDescription: "text" });
// MongoDB's TTL monitor removes reports after the configured retention interval.
interviewReportSchema.index(
    { createdAt: 1 },
    { expireAfterSeconds: historyRetentionSeconds }
);

const interviewReportModel =
    mongoose.model("InterviewReport", interviewReportSchema);

/**
 * Synchronize the createdAt TTL index when HISTORY_RETENTION_DAYS changes on an existing DB.
 */
async function ensureRetentionTtlIndex() {
    try {
        const db = mongoose.connection.db;
        if (!db) return;
        const collectionName = interviewReportModel.collection.name;
        const indexes = await db.collection(collectionName).indexes().catch(() => []);
        const ttlIndex = indexes.find((idx) => idx.key && idx.key.createdAt === 1 && idx.expireAfterSeconds !== undefined);

        if (ttlIndex && ttlIndex.expireAfterSeconds !== historyRetentionSeconds) {
            await db.command({
                collMod: collectionName,
                index: {
                    name: ttlIndex.name,
                    expireAfterSeconds: historyRetentionSeconds
                }
            });
            console.log(`Updated report TTL index retention to ${historyRetentionDays} days`);
        }
    } catch (error) {
        console.warn("Unable to verify/update report TTL index:", error.message);
    }
}

module.exports = interviewReportModel;
module.exports.ensureRetentionTtlIndex = ensureRetentionTtlIndex;