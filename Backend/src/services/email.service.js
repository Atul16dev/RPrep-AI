const nodemailer = require("nodemailer");

let cachedTransporter = null;
let cachedSmtpKey = "";

function getMailTransporter() {
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_APP_PASSWORD;

  if (!user || !pass) {
    const err = new Error("Email service is not configured");
    err.statusCode = 503;
    throw err;
  }

  const key = `${user}:${pass}`;
  if (!cachedTransporter || cachedSmtpKey !== key) {
    cachedTransporter = nodemailer.createTransport({
      service: "gmail",
      auth: { user, pass },
    });
    cachedSmtpKey = key;
  }

  return cachedTransporter;
}

async function sendOtpEmail(email, { subject, heading, description, otp }) {
  const transporter = getMailTransporter();
  await transporter.sendMail({
    from: `"RPrep AI" <${process.env.SMTP_USER}>`,
    to: email,
    subject,
    text: `${description} ${otp}. It will expire in 10 minutes.`,
    html: `
      <h2>${heading}</h2>
      <p>${description}</p>
      <h1>${otp}</h1>
      <p>This OTP will expire in 10 minutes.</p>
    `,
  });
}

async function sendRegistrationOtp(email, otp) {
  return sendOtpEmail(email, {
    subject: "Your RPrep AI verification OTP",
    heading: "RPrep AI Email Verification",
    description: "Your RPrep AI verification OTP is:",
    otp,
  });
}

function escapeHtml(value = "") {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function sendPasswordResetOtp(email, otp) {
  return sendOtpEmail(email, {
    subject: "RPrep AI password reset OTP",
    heading: "RPrep AI Password Reset",
    description: "Your RPrep AI password reset OTP is:",
    otp,
  });
}

async function sendFeedbackAlert({ kind, title, severityOrRating, category, reporterName, reporterEmail, summary, routePath, viewport, attachments = [] }) {
  const recipient = process.env.FEEDBACK_ALERT_EMAIL || process.env.SMTP_USER;
  if (!recipient || !process.env.SMTP_USER || !process.env.SMTP_APP_PASSWORD) {
    return false;
  }

  const transporter = getMailTransporter();
  const isBug = kind === "bug";
  const subject = isBug
    ? `[RPrep AI Bug · ${String(severityOrRating).toUpperCase()}] ${title}`
    : `[RPrep AI Review · ${severityOrRating}★] ${title || "New Candidate Review"}`;

  const attachmentLinks = attachments
    .map((item, idx) => `<li>Attachment #${idx + 1} (${escapeHtml(item.resourceType)}): <a href="${escapeHtml(item.url)}">${escapeHtml(item.originalName || item.url)}</a></li>`)
    .join("");

  const textAttachments = attachments
    .map((item, idx) => `Attachment #${idx + 1} (${item.resourceType}): ${item.url}`)
    .join("\n");

  await transporter.sendMail({
    from: `"RPrep AI Feedback" <${process.env.SMTP_USER}>`,
    to: recipient,
    subject,
    text: [
      isBug ? `New Bug Report (${severityOrRating})` : `New User Review (${severityOrRating}/5)`,
      `Category: ${category}`,
      `From: ${reporterName || "User"} (${reporterEmail || "unknown"})`,
      routePath ? `Route: ${routePath}` : null,
      viewport ? `Viewport: ${viewport}` : null,
      "",
      summary,
      textAttachments ? `\nAttachments:\n${textAttachments}` : null,
    ]
      .filter(Boolean)
      .join("\n"),
    html: `
      <h2>${isBug ? "New Bug Report" : "New User Review"}</h2>
      <p><strong>${isBug ? "Severity" : "Rating"}:</strong> ${escapeHtml(String(severityOrRating))}</p>
      <p><strong>Category:</strong> ${escapeHtml(category)}</p>
      <p><strong>Submitted by:</strong> ${escapeHtml(reporterName || "User")} (${escapeHtml(reporterEmail || "unknown")})</p>
      ${routePath ? `<p><strong>Route:</strong> ${escapeHtml(routePath)}</p>` : ""}
      ${viewport ? `<p><strong>Viewport:</strong> ${escapeHtml(viewport)}</p>` : ""}
      <p><strong>Details:</strong></p>
      <pre style="white-space:pre-wrap;font-family:sans-serif;background:#f8fafc;padding:12px;border-radius:8px;">${escapeHtml(summary)}</pre>
      ${attachmentLinks ? `<h3>Attachments</h3><ul>${attachmentLinks}</ul>` : ""}
    `,
  });

  return true;
}

async function sendQuotaThresholdAlertEmail({
  recipient,
  resourceName,
  usedLabel,
  limitLabel,
  percentUsed,
  thresholdPct = 90,
  recommendation = "",
}) {
  const targetEmail = recipient || process.env.ADMIN_ALERT_EMAIL || process.env.FEEDBACK_ALERT_EMAIL || process.env.SMTP_USER;
  if (!targetEmail || !process.env.SMTP_USER || !process.env.SMTP_APP_PASSWORD) {
    return false;
  }

  const transporter = getMailTransporter();
  const safePct = Math.round(Number(percentUsed) || 0);

  await transporter.sendMail({
    from: `"RPrep AI Monitor" <${process.env.SMTP_USER}>`,
    to: targetEmail,
    subject: `[RPrep AI Alert · ${safePct}% Used] ${resourceName} crossed ${thresholdPct}% limit`,
    text: [
      `RPrep AI Usage Threshold Alert (${safePct}% Used)`,
      `Resource: ${resourceName}`,
      `Usage: ${usedLabel} / ${limitLabel}`,
      `Configured Alert Threshold: ${thresholdPct}%`,
      recommendation ? `Recommended Action: ${recommendation}` : null,
    ]
      .filter(Boolean)
      .join("\n"),
    html: `
      <h2>RPrep AI Capacity &amp; Rate Limit Alert</h2>
      <p><strong>${escapeHtml(resourceName)}</strong> has reached <strong>${safePct}%</strong> of its configured limit (threshold: ${thresholdPct}%).</p>
      <ul>
        <li><strong>Current Usage:</strong> ${escapeHtml(usedLabel)}</li>
        <li><strong>Configured Limit:</strong> ${escapeHtml(limitLabel)}</li>
      </ul>
      ${recommendation ? `<p><strong>Recommended Action:</strong> ${escapeHtml(recommendation)}</p>` : ""}
      <p>Open <code>/admin</code> &rarr; <strong>API Limits &amp; Database Usage</strong> to inspect storage details, purge stale cache, or raise limits.</p>
    `,
  });

  return true;
}

module.exports = {
  getMailTransporter,
  sendOtpEmail,
  sendRegistrationOtp,
  sendPasswordResetOtp,
  sendFeedbackAlert,
  sendQuotaThresholdAlertEmail,
};
