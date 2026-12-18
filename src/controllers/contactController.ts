import { Request, Response, NextFunction } from "express";
import { queryOne } from "../config/database";
import { AppError } from "../types";
import { sendContactNotification } from "../services/emailService";
import logger from "../utils/logger";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function submitContactMessage(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { name, email, subject, message } = req.body as {
      name?: string;
      email?: string;
      subject?: string;
      message?: string;
    };

    const cleanName = typeof name === "string" ? name.trim() : "";
    const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
    const cleanSubject = typeof subject === "string" ? subject.trim() : "";
    const cleanMessage = typeof message === "string" ? message.trim() : "";

    if (cleanName.length < 2 || cleanName.length > 150) {
      throw new AppError("Please enter your full name (2–150 characters).", 400, "INVALID_NAME");
    }
    if (!EMAIL_REGEX.test(cleanEmail) || cleanEmail.length > 255) {
      throw new AppError("Please enter a valid email address.", 400, "INVALID_EMAIL");
    }
    if (cleanSubject.length < 3 || cleanSubject.length > 255) {
      throw new AppError("Subject must be between 3 and 255 characters.", 400, "INVALID_SUBJECT");
    }
    if (cleanMessage.length < 10 || cleanMessage.length > 5000) {
      throw new AppError("Message must be between 10 and 5000 characters.", 400, "INVALID_MESSAGE");
    }

    const row = await queryOne<{ id: string; created_at: Date }>(
      `INSERT INTO contact_messages (name, email, subject, message, ip_address)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, created_at`,
      [cleanName, cleanEmail, cleanSubject, cleanMessage, req.ip || null],
    );

    const referenceId = row?.id || "unknown";
    const emailDelivered = await sendContactNotification({
      name: cleanName,
      email: cleanEmail,
      subject: cleanSubject,
      message: cleanMessage,
      referenceId,
    });

    logger.info("Contact message recorded", { referenceId, emailDelivered });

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
  } catch (err) {
    next(err);
  }
}
