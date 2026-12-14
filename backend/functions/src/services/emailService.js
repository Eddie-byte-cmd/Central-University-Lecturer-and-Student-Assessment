"use strict";

/**
 * Transactional email delivery.
 *
 * Delivery uses SMTP (Gmail by default) through nodemailer. The service is
 * deliberately fail-safe: when SMTP credentials are absent, or a send throws,
 * callers receive a `{ sent:false }` result instead of an exception so that a
 * broken or missing mail configuration can never break sign-in.
 *
 * The message templates are pure functions (see `renderSignInEmail`) so they can
 * be unit-tested without a live SMTP connection.
 */

const nodemailer = require("nodemailer");
const { SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS, MAIL_FROM, SIGNIN_NOTIFICATIONS } = require("../config");

const FROM_ADDRESS = MAIL_FROM || SMTP_USER || "no-reply@central.edu.gh";

let transporter = null;
let transporterInitialised = false;

/** True when an outbound sender has been configured. */
function isConfigured() {
  return Boolean(SMTP_HOST && SMTP_USER && SMTP_PASS);
}

/** Lazily builds the SMTP transport once; returns null when unconfigured. */
function getTransporter() {
  if (transporterInitialised) return transporter;
  transporterInitialised = true;
  if (!isConfigured()) return (transporter = null);
  transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port: SMTP_PORT,
    secure: SMTP_SECURE,
    auth: { user: SMTP_USER, pass: SMTP_PASS },
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 12000
  });
  return transporter;
}

function escapeHtml(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Builds the "new sign-in" notification for a Student.
 * @param {{name?:string, email:string, when?:Date, location?:string}} input
 * @returns {{subject:string, text:string, html:string}}
 */
function renderSignInEmail(input) {
  const name = input.name && String(input.name).trim() ? String(input.name).trim() : "there";
  const when = (input.when instanceof Date ? input.when : new Date()).toUTCString();
  const email = input.email || "";
  const subject = "Sign-in confirmation · CU Lecture Evaluation";

  const text = [
    `Hello ${name},`,
    "",
    "You just signed in to the Central University Lecture Evaluation portal with your school email address.",
    "",
    `Account:  ${email}`,
    `Time:     ${when}`,
    "",
    "Your evaluations stay anonymous — signing in only personalises your workspace and lets your submissions sync.",
    "",
    "If this wasn't you, reset your password immediately and contact the ICT helpdesk.",
    "",
    "— Central University · School of Engineering and Technology"
  ].join("\n");

  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#f4f5f7;font-family:Arial,Helvetica,sans-serif;color:#1f2933;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
    <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,.08);">
      <tr><td style="background:#0b2e59;padding:20px 28px;color:#ffffff;">
        <div style="font-size:12px;letter-spacing:2px;opacity:.85;">CENTRAL UNIVERSITY</div>
        <div style="font-size:18px;font-weight:700;margin-top:4px;">Lecture Evaluation</div>
      </td></tr>
      <tr><td style="padding:28px;">
        <h1 style="margin:0 0 12px;font-size:20px;">New sign-in to your account</h1>
        <p style="margin:0 0 16px;line-height:1.55;">Hello ${escapeHtml(name)}, you just signed in to the Lecture Evaluation portal with your school email address.</p>
        <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;font-size:14px;border:1px solid #e3e7ec;border-radius:8px;">
          <tr><td style="padding:10px 14px;color:#52606d;border-bottom:1px solid #e3e7ec;">Account</td><td style="padding:10px 14px;text-align:right;font-weight:600;">${escapeHtml(email)}</td></tr>
          <tr><td style="padding:10px 14px;color:#52606d;">Time</td><td style="padding:10px 14px;text-align:right;font-weight:600;">${escapeHtml(when)}</td></tr>
        </table>
        <p style="margin:18px 0 0;line-height:1.55;color:#52606d;font-size:14px;">Your evaluations stay anonymous — signing in only personalises your workspace and lets your submissions sync.</p>
        <p style="margin:18px 0 0;line-height:1.55;color:#9aa5b1;font-size:13px;">If this wasn't you, reset your password immediately and contact the ICT helpdesk.</p>
      </td></tr>
      <tr><td style="padding:16px 28px;background:#f4f5f7;color:#9aa5b1;font-size:12px;">School of Engineering and Technology · Central University</td></tr>
    </table>
  </td></tr></table>
</body></html>`;

  return { subject, text, html };
}

/**
 * Generic SMTP send. Never throws; returns `{sent:false, reason}` on failure.
 * @param {{to:string, subject:string, text:string, html:string}} message
 * @returns {Promise<{sent:boolean, reason?:string}>}
 */
async function sendMessage(message) {
  const transport = getTransporter();
  if (!transport) {
    console.warn("Email skipped: configure SMTP_USER and SMTP_PASS.");
    return { sent: false, reason: "not-configured" };
  }
  if (!message || !message.to) return { sent: false, reason: "no-recipient" };

  try {
    await transport.sendMail({
      from: FROM_ADDRESS,
      to: message.to,
      subject: message.subject,
      text: message.text,
      html: message.html
    });
    return { sent: true };
  } catch (error) {
    console.error("Email send failed:", error && error.message ? error.message : error);
    return { sent: false, reason: "send-failed" };
  }
}

/**
 * Sends a sign-in notification email. Never throws.
 * @param {{to:string, name?:string, when?:Date}} input
 * @returns {Promise<{sent:boolean, reason?:string}>}
 */
async function sendSignInNotification(input) {
  if (!SIGNIN_NOTIFICATIONS) return { sent: false, reason: "disabled" };
  if (!input || !input.to) return { sent: false, reason: "no-recipient" };
  return sendMessage({ to: input.to, ...renderSignInEmail(input) });
}

module.exports = { sendSignInNotification, renderSignInEmail, sendMessage, escapeHtml, isConfigured };
