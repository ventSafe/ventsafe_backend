"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.submitContactMessage = submitContactMessage;
const database_1 = require("../config/database");
const types_1 = require("../types");
const emailService_1 = require("../services/emailService");
const logger_1 = __importDefault(require("../utils/logger"));
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
async function submitContactMessage(req, res, next) {
    try {
        const { name, email, subject, message } = req.body;
        const cleanName = typeof name === "string" ? name.trim() : "";
        const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
        const cleanSubject = typeof subject === "string" ? subject.trim() : "";
        const cleanMessage = typeof message === "string" ? message.trim() : "";
        if (cleanName.length < 2 || cleanName.length > 150) {
            throw new types_1.AppError("Please enter your full name (2–150 characters).", 400, "INVALID_NAME");
        }
        if (!EMAIL_REGEX.test(cleanEmail) || cleanEmail.length > 255) {
            throw new types_1.AppError("Please enter a valid email address.", 400, "INVALID_EMAIL");
        }
        if (cleanSubject.length < 3 || cleanSubject.length > 255) {
            throw new types_1.AppError("Subject must be between 3 and 255 characters.", 400, "INVALID_SUBJECT");
        }
        if (cleanMessage.length < 10 || cleanMessage.length > 5000) {
            throw new types_1.AppError("Message must be between 10 and 5000 characters.", 400, "INVALID_MESSAGE");
        }
        const row = await (0, database_1.queryOne)(`INSERT INTO contact_messages (name, email, subject, message, ip_address)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, created_at`, [cleanName, cleanEmail, cleanSubject, cleanMessage, req.ip || null]);
        const referenceId = row?.id || "unknown";
        const emailDelivered = await (0, emailService_1.sendContactNotification)({
            name: cleanName,
            email: cleanEmail,
            subject: cleanSubject,
            message: cleanMessage,
            referenceId,
        });
        logger_1.default.info("Contact message recorded", { referenceId, emailDelivered });
        res.status(201).json({
            success: true,
            data: {
                id: referenceId,
                emailDelivered,
                createdAt: row?.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
            },
            message: "Your message has been received. Our team will get back to you soon.",
            statusCode: 201,
        });
    }
    catch (err) {
        next(err);
    }
}
//# sourceMappingURL=contactController.js.map