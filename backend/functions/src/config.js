"use strict";

/**
 * Centralised backend configuration.
 *
 * Values come from `functions/.env` (Firebase loads it automatically) or the
 * process environment. See `backend/.env.example` for the full list.
 */

function parseList(value, fallback = []) {
  if (!value) return fallback;
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

const SCHOOL_NAME = "School of Engineering and Technology";

const DEPARTMENTS = ["Information Technology", "Computer Science", "Civil Engineering"];

// Year-of-study levels a course (and a student) can belong to.
const LEVELS = [100, 200, 300, 400];

const ROLES = { STUDENT: "Student", LECTURER: "Lecturer", ADMIN: "Admin" };

// Roles a visitor may self-register, including Administrator. Emails listed in
// ADMIN_EMAILS are always granted the Admin role on registration.
const SELF_REGISTER_ROLES = [ROLES.STUDENT, ROLES.LECTURER, ROLES.ADMIN];

// Lecturer accounts created by self-service sign-up start "pending" and cannot
// use the platform until a faculty administrator approves them. Accounts created
// before this existed carry no status and are treated as approved.
const APPROVAL_STATUS = { PENDING: "pending", APPROVED: "approved", REJECTED: "rejected" };

// Emails that are always administrators, regardless of ADMIN_EMAILS. They skip
// the local approval queue but still authenticate with the password stored in
// Firebase Auth.
const PRIVILEGED_ADMIN_EMAILS = ["edwardkwameadomamissah@central.edu.gh", "int24010251@central.edu.gh"];

// Default password assigned to every approved account by the seed script, and
// enforced across existing accounts. Override with DEFAULT_PASSWORD.
const DEFAULT_PASSWORD = process.env.DEFAULT_PASSWORD || process.env.ADMIN_PASSWORD || "Central@123";

// Questionnaire keys, mirroring data.js exactly so submissions validate.
const STUDENT_QUESTION_KEYS = ["clarity", "pace", "engagement", "materials"];
const LECTURER_QUESTION_KEYS = ["prepared", "punctual", "grasp", "participated"];

// Quick tags offered per evaluation type.
const TAGS = {
  student: ["#Pace", "#Examples", "#AudioVisual", "#Clarity"],
  lecturer: ["#Pace", "#Reinforcement", "#Participation", "#Examples"]
};

// Allowed baseline-survey answer fields (see docs/API_AND_DATA_SPEC.md).
const SURVEY_FIELDS = ["current", "ease", "need", "offline", "access", "timing", "weekly", "trust", "needs"];

const SUGGESTION_MAX_LENGTH = 400;

// Semester boundaries. Kept in sync with the ranges hard-coded in app.js.
const SEMESTERS = [
  { name: "2026-27 · Semester 1", start: "2026-08-01", end: "2027-01-31" },
  { name: "2025-26 · Semester 2", start: "2026-01-01", end: "2026-07-31" },
  { name: "2025-26 · Semester 1", start: "2025-08-01", end: "2025-12-31" }
];

// How many evaluation documents analytics will scan for one semester.
const ANALYTICS_SCAN_LIMIT = 10000;

// Outbound email (sign-in notifications). The whole feature is optional: with no
// SMTP credentials configured, sending is skipped so a missing mail setup can
// never break authentication. `MAIL_FROM` defaults to the authenticated sender.
const smtpPort = Number(process.env.SMTP_PORT);
const SMTP_HOST = process.env.SMTP_HOST || "smtp.gmail.com";
const SMTP_PORT = Number.isInteger(smtpPort) && smtpPort > 0 ? smtpPort : 465;
const SMTP_SECURE = (process.env.SMTP_SECURE || "true").toLowerCase() !== "false";
const SMTP_USER = process.env.SMTP_USER || "";
const SMTP_PASS = (process.env.SMTP_PASS || "").replace(/\s+/g, "");

// Authentication REST endpoints. The Firebase Emulator Suite exports
// FIREBASE_AUTH_EMULATOR_HOST into the functions process; when present, the
// REST sign-in/refresh calls must be redirected to the local Auth emulator
// instead of Google production.
const AUTH_EMULATOR_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || "";
const IDENTITY_TOOLKIT_ORIGIN = AUTH_EMULATOR_HOST
  ? `http://${AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com`
  : "https://identitytoolkit.googleapis.com";
const SECURE_TOKEN_ORIGIN = AUTH_EMULATOR_HOST
  ? `http://${AUTH_EMULATOR_HOST}/securetoken.googleapis.com`
  : "https://securetoken.googleapis.com";

module.exports = {
  REGION: process.env.API_REGION || "us-central1",
  PROJECT_ID: process.env.PROJECT_ID || process.env.GCLOUD_PROJECT || undefined,
  SCHOOL_EMAIL_DOMAIN: (process.env.SCHOOL_EMAIL_DOMAIN || "central.edu.gh").toLowerCase(),
  SCHOOL_NAME,
  DEPARTMENTS,
  LEVELS,
  ROLES,
  SELF_REGISTER_ROLES,
  APPROVAL_STATUS,
  STUDENT_QUESTION_KEYS,
  LECTURER_QUESTION_KEYS,
  TAGS,
  SURVEY_FIELDS,
  SUGGESTION_MAX_LENGTH,
  SEMESTERS,
  ANALYTICS_SCAN_LIMIT,
  RECEIPT_SALT: process.env.RECEIPT_SALT || "insecure-development-salt",
  DEFAULT_PASSWORD,
  WEB_API_KEY: process.env.WEB_API_KEY || "",
  AUTH_EMULATOR: Boolean(AUTH_EMULATOR_HOST),
  IDENTITY_TOOLKIT_ORIGIN,
  SECURE_TOKEN_ORIGIN,
  ADMIN_EMAILS: [...new Set([...parseList(process.env.ADMIN_EMAILS), ...PRIVILEGED_ADMIN_EMAILS])],
  SMTP_HOST,
  SMTP_PORT,
  SMTP_SECURE,
  SMTP_USER,
  SMTP_PASS,
  MAIL_FROM: process.env.MAIL_FROM || SMTP_USER,
  SIGNIN_NOTIFICATIONS: (process.env.SIGNIN_NOTIFICATIONS || "true").toLowerCase() !== "false"
};
