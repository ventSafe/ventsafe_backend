"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.verifyEmailConnection = verifyEmailConnection;
exports.sendApplicationReceived = sendApplicationReceived;
exports.sendApplicationApproved = sendApplicationApproved;
exports.sendApplicationRejected = sendApplicationRejected;
exports.sendContactNotification = sendContactNotification;
const nodemailer_1 = __importDefault(require("nodemailer"));
const logger_1 = __importDefault(require("../utils/logger"));
// ─── Transporter ─────────────────────────────────────────────────────────────
const transporter = nodemailer_1.default.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: {
        user: process.env.GMAIL_USER,
        pass: process.env.GMAIL_APP_PASSWORD,
    },
});
// ─── Verify connection on startup ────────────────────────────────────────────
async function verifyEmailConnection() {
    try {
        await transporter.verify();
        logger_1.default.info("✅ Email service connected (Gmail SMTP)");
    }
    catch (error) {
        logger_1.default.warn("⚠️  Email service could not connect — emails will not be sent", {
            error: error.message,
        });
    }
}
// ─── Send Application Received ───────────────────────────────────────────────
async function sendApplicationReceived(toEmail, anonymousName, tier) {
    const tierLabel = tier === "volunteer" ? "Volunteer Counsellor" : "Professional Counsellor";
    const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <style>
        body { font-family: 'Segoe UI', Arial, sans-serif; background: #EFF0FF; margin: 0; padding: 0; }
        .container { max-width: 560px; margin: 40px auto; background: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 20px rgba(0,5,98,0.1); }
        .header { background: #000562; padding: 32px 40px; text-align: center; }
        .header h1 { color: #ffffff; font-size: 24px; margin: 0; letter-spacing: 1px; }
        .header p { color: #AAAADD; font-size: 13px; margin: 6px 0 0; }
        .body { padding: 36px 40px; }
        .body h2 { color: #000562; font-size: 20px; margin: 0 0 12px; }
        .body p { color: #333333; font-size: 15px; line-height: 1.6; margin: 0 0 14px; }
        .badge { display: inline-block; background: #EFF0FF; color: #000562; border: 1px solid #000562; border-radius: 20px; padding: 4px 14px; font-size: 13px; font-weight: 600; margin-bottom: 20px; }
        .info-box { background: #F5F5FF; border-left: 4px solid #000562; border-radius: 6px; padding: 16px 20px; margin: 20px 0; }
        .info-box p { margin: 0; color: #000562; font-size: 14px; }
        .footer { background: #F5F5FF; padding: 20px 40px; text-align: center; }
        .footer p { color: #888888; font-size: 12px; margin: 0; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>VENTSAFE</h1>
          <p>Anonymous Mental Health Platform</p>
        </div>
        <div class="body">
          <h2>Application Received ✅</h2>
          <p>Hi <strong>${anonymousName}</strong>,</p>
          <div class="badge">${tierLabel}</div>
          <p>Thank you for applying to join VentSafe as a counsellor. We have received your application and it is currently under review by our team.</p>
          <div class="info-box">
            <p>⏱️ Review typically takes <strong>2–5 business days</strong>. You will receive another email once a decision has been made.</p>
          </div>
          <p>While you wait, you can log in at any time to check your application status.</p>
          <p>If you have any questions, please do not reply to this email — contact us through the VentSafe platform.</p>
          <p>Thank you for wanting to make a difference.</p>
          <p style="color:#000562;font-weight:600;">— The VentSafe Team</p>
        </div>
        <div class="footer">
          <p>This email was sent because you applied as a counsellor on VentSafe. Your identity remains anonymous on the platform.</p>
        </div>
      </div>
    </body>
    </html>
  `;
    await transporter.sendMail({
        from: process.env.EMAIL_FROM,
        to: toEmail,
        subject: "VentSafe — Your Counsellor Application Has Been Received",
        html,
    });
    logger_1.default.info("Application received email sent", { anonymousName });
}
// ─── Send Application Approved ───────────────────────────────────────────────
async function sendApplicationApproved(toEmail, anonymousName, tier) {
    const tierLabel = tier === "volunteer" ? "Volunteer Counsellor" : "Professional Counsellor";
    const frontendUrl = process.env.FRONTEND_URL || "http://localhost:3000";
    const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <style>
        body { font-family: 'Segoe UI', Arial, sans-serif; background: #EFF0FF; margin: 0; padding: 0; }
        .container { max-width: 560px; margin: 40px auto; background: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 20px rgba(0,5,98,0.1); }
        .header { background: #000562; padding: 32px 40px; text-align: center; }
        .header h1 { color: #ffffff; font-size: 24px; margin: 0; letter-spacing: 1px; }
        .header p { color: #AAAADD; font-size: 13px; margin: 6px 0 0; }
        .body { padding: 36px 40px; }
        .body h2 { color: #059669; font-size: 20px; margin: 0 0 12px; }
        .body p { color: #333333; font-size: 15px; line-height: 1.6; margin: 0 0 14px; }
        .badge { display: inline-block; background: #ECFDF5; color: #059669; border: 1px solid #059669; border-radius: 20px; padding: 4px 14px; font-size: 13px; font-weight: 600; margin-bottom: 20px; }
        .cta { display: block; background: #000562; color: #ffffff; text-decoration: none; text-align: center; padding: 14px 28px; border-radius: 8px; font-size: 15px; font-weight: 600; margin: 24px 0; }
        .info-box { background: #ECFDF5; border-left: 4px solid #059669; border-radius: 6px; padding: 16px 20px; margin: 20px 0; }
        .info-box p { margin: 0; color: #065F46; font-size: 14px; }
        .footer { background: #F5F5FF; padding: 20px 40px; text-align: center; }
        .footer p { color: #888888; font-size: 12px; margin: 0; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>VENTSAFE</h1>
          <p>Anonymous Mental Health Platform</p>
        </div>
        <div class="body">
          <h2>🎉 Application Approved!</h2>
          <p>Hi <strong>${anonymousName}</strong>,</p>
          <div class="badge">✅ ${tierLabel} — Approved</div>
          <p>Congratulations! Your application to join VentSafe as a <strong>${tierLabel}</strong> has been reviewed and <strong>approved</strong>.</p>
          <div class="info-box">
            <p>Your account is now fully active. You can log in with your key pair and start supporting students immediately.</p>
          </div>
          <a href="${frontendUrl}/login/counsellor" class="cta">Log In to VentSafe →</a>
          <p>Students are counting on counsellors like you. Thank you for stepping up.</p>
          <p style="color:#000562;font-weight:600;">— The VentSafe Team</p>
        </div>
        <div class="footer">
          <p>Your identity remains fully anonymous on the platform. Only your anonymous name and tier badge are visible to others.</p>
        </div>
      </div>
    </body>
    </html>
  `;
    await transporter.sendMail({
        from: process.env.EMAIL_FROM,
        to: toEmail,
        subject: "🎉 VentSafe — Your Counsellor Application Has Been Approved!",
        html,
    });
    logger_1.default.info("Application approved email sent", { anonymousName });
}
// ─── Send Application Rejected ───────────────────────────────────────────────
async function sendApplicationRejected(toEmail, anonymousName, reason) {
    const frontendUrl = process.env.FRONTEND_URL || "http://localhost:3000";
    const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <style>
        body { font-family: 'Segoe UI', Arial, sans-serif; background: #EFF0FF; margin: 0; padding: 0; }
        .container { max-width: 560px; margin: 40px auto; background: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 20px rgba(0,5,98,0.1); }
        .header { background: #000562; padding: 32px 40px; text-align: center; }
        .header h1 { color: #ffffff; font-size: 24px; margin: 0; letter-spacing: 1px; }
        .header p { color: #AAAADD; font-size: 13px; margin: 6px 0 0; }
        .body { padding: 36px 40px; }
        .body h2 { color: #DC2626; font-size: 20px; margin: 0 0 12px; }
        .body p { color: #333333; font-size: 15px; line-height: 1.6; margin: 0 0 14px; }
        .reason-box { background: #FEF2F2; border-left: 4px solid #DC2626; border-radius: 6px; padding: 16px 20px; margin: 20px 0; }
        .reason-box p { margin: 0; color: #7F1D1D; font-size: 14px; }
        .cta { display: block; background: #000562; color: #ffffff; text-decoration: none; text-align: center; padding: 14px 28px; border-radius: 8px; font-size: 15px; font-weight: 600; margin: 24px 0; }
        .footer { background: #F5F5FF; padding: 20px 40px; text-align: center; }
        .footer p { color: #888888; font-size: 12px; margin: 0; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>VENTSAFE</h1>
          <p>Anonymous Mental Health Platform</p>
        </div>
        <div class="body">
          <h2>Application Update</h2>
          <p>Hi <strong>${anonymousName}</strong>,</p>
          <p>Thank you for your interest in joining VentSafe as a counsellor. After careful review, we are unable to approve your application at this time.</p>
          ${reason
        ? `
          <div class="reason-box">
            <p><strong>Reason:</strong> ${reason}</p>
          </div>
          `
        : ""}
          <p>You are welcome to reapply in the future with updated documentation. You can still use VentSafe as a student in the meantime.</p>
          <a href="${frontendUrl}/login" class="cta">Continue as Student →</a>
          <p>We appreciate your willingness to help and hope to work with you in the future.</p>
          <p style="color:#000562;font-weight:600;">— The VentSafe Team</p>
        </div>
        <div class="footer">
          <p>Your identity remains fully anonymous on VentSafe at all times.</p>
        </div>
      </div>
    </body>
    </html>
  `;
    await transporter.sendMail({
        from: process.env.EMAIL_FROM,
        to: toEmail,
        subject: "VentSafe — Update on Your Counsellor Application",
        html,
    });
    logger_1.default.info("Application rejected email sent", { anonymousName });
}
function escapeHtml(text) {
    return text
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}
// ─── Send Contact Form Notification ──────────────────────────────────────────
async function sendContactNotification(payload) {
    const recipient = process.env.ADMIN_EMAIL || process.env.EMAIL_FROM || process.env.GMAIL_USER;
    if (!recipient || !process.env.GMAIL_USER || !process.env.GMAIL_APP_PASSWORD) {
        logger_1.default.warn("Contact notification skipped: email credentials not configured");
        return false;
    }
    const safeName = escapeHtml(payload.name);
    const safeEmail = escapeHtml(payload.email);
    const safeSubject = escapeHtml(payload.subject);
    const safeMessage = escapeHtml(payload.message).replace(/\n/g, "<br/>");
    const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <style>
        body { font-family: 'Segoe UI', Arial, sans-serif; background: #EFF0FF; margin: 0; padding: 0; }
        .container { max-width: 560px; margin: 32px auto; background: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 20px rgba(0,5,98,0.1); }
        .header { background: #000562; padding: 24px 32px; color: #ffffff; }
        .header h1 { margin: 0; font-size: 20px; }
        .body { padding: 28px 32px; color: #222222; font-size: 14px; line-height: 1.6; }
        .meta { background: #F5F5FF; border-left: 4px solid #000562; padding: 12px 16px; border-radius: 6px; margin-bottom: 18px; }
        .msg-box { background: #FAFAFF; border: 1px solid #E2E4F0; border-radius: 8px; padding: 16px; }
        .footer { background: #F5F5FF; padding: 16px 32px; text-align: center; font-size: 12px; color: #777; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>VentSafe Support Inquiry</h1>
        </div>
        <div class="body">
          <div class="meta">
            <p style="margin:0 0 4px;"><strong>From:</strong> ${safeName} (&lt;${safeEmail}&gt;)</p>
            <p style="margin:0 0 4px;"><strong>Subject:</strong> ${safeSubject}</p>
            <p style="margin:0;"><strong>Reference:</strong> ${payload.referenceId}</p>
          </div>
          <div class="msg-box">${safeMessage}</div>
        </div>
        <div class="footer">
          Reply directly to this email to respond to ${safeName}.
        </div>
      </div>
    </body>
    </html>
  `;
    try {
        await transporter.sendMail({
            from: process.env.EMAIL_FROM || process.env.GMAIL_USER,
            to: recipient,
            replyTo: payload.email,
            subject: `[VentSafe Contact] ${payload.subject}`,
            html,
        });
        logger_1.default.info("Contact inquiry email sent", { referenceId: payload.referenceId });
        return true;
    }
    catch (error) {
        logger_1.default.warn("Contact inquiry email failed (saved in DB)", {
            referenceId: payload.referenceId,
            error: error.message,
        });
        return false;
    }
}
//# sourceMappingURL=emailService.js.map