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

async function sendPasswordResetOtp(email, otp) {
  return sendOtpEmail(email, {
    subject: "RPrep AI password reset OTP",
    heading: "RPrep AI Password Reset",
    description: "Your RPrep AI password reset OTP is:",
    otp,
  });
}

module.exports = {
  getMailTransporter,
  sendOtpEmail,
  sendRegistrationOtp,
  sendPasswordResetOtp,
};
