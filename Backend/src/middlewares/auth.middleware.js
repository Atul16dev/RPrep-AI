const jwt = require("jsonwebtoken")
const tokenBlacklistModel = require("../models/blacklist.model")

async function authUser(req, res, next){
    const token = req.cookies?.token
    if(!token){
        return res.status(401).json({
            message: "Token not provided"
        })
    }

    if (!process.env.JWT_SECRET) {
        console.error("JWT_SECRET is not configured")
        return res.status(500).json({
            message: "Authentication service is not configured"
        })
    }

    try {
        // The blacklist check allows logout to revoke JWTs before their expiration.
        const isTokenBlacklisted = await tokenBlacklistModel.findOne({ token }).lean()

        if(isTokenBlacklisted){
            return res.status(401).json({
                message: "token is invalid"
            })
        }
    } catch (err) {
        console.error("Blacklist lookup failed:", err.message)
        return res.status(503).json({
            message: "Authentication service is temporarily unavailable"
        })
    }

    try {
        // Validate the signature and expiry before exposing token claims to protected routes.
        const decoded = jwt.verify(token, process.env.JWT_SECRET)

        if (!decoded?.id) {
            return res.status(401).json({
                message: "Invalid token"
            })
        }

        req.user = decoded
        return next()
    } catch {
        return res.status(401).json({
            message: "Invalid token"
        })
    }
}

module.exports = { authUser }