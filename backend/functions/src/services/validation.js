"use strict";

/**
 * Request validation built on zod.
 *
 * Validation is intentionally strict about structure (types, ranges, allowed
 * keys/tags) but tolerant of the extra presentation fields the frozen client
 * sends (`course`, `lecturer`, `level`, `synced`, ...), which are stripped and
 * never trusted. Canonical course fields are resolved server-side.
 */

const { z } = require("zod");
const {
  STUDENT_QUESTION_KEYS,
  LECTURER_QUESTION_KEYS,
  TAGS,
  SUGGESTION_MAX_LENGTH,
  SURVEY_FIELDS
} = require("../config");

const ratingValue = z.coerce.number().int().min(1).max(5);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "must be a YYYY-MM-DD date");

const evaluationSchema = z.object({
  id: z.string().min(1).max(200).optional(),
  type: z.enum(["student", "lecturer"]),
  courseId: z.string().min(1).max(120),
  date: isoDate,
  rating: ratingValue,
  answers: z.record(z.string(), ratingValue),
  tags: z.array(z.string().min(1).max(40)).max(30).optional().default([]),
  suggestion: z.string().max(SUGGESTION_MAX_LENGTH).optional().default("")
});

function formatIssues(error) {
  return error.issues.map((issue) => ({
    field: issue.path.join(".") || "body",
    code: issue.code,
    message: issue.message
  }));
}

/**
 * Validates an evaluation submission.
 * @returns {{ok:true, value:object} | {ok:false, errors:Array}}
 */
function validateEvaluation(input) {
  const parsed = evaluationSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, errors: formatIssues(parsed.error) };
  }

  const value = parsed.data;
  const expectedKeys = value.type === "lecturer" ? LECTURER_QUESTION_KEYS : STUDENT_QUESTION_KEYS;
  const providedKeys = Object.keys(value.answers);
  const errors = [];

  const missing = expectedKeys.filter((key) => !(key in value.answers));
  const unknown = providedKeys.filter((key) => !expectedKeys.includes(key));
  if (missing.length) {
    errors.push({ field: "answers", code: "MISSING_KEYS", message: `missing required answer keys: ${missing.join(", ")}` });
  }
  if (unknown.length) {
    errors.push({ field: "answers", code: "UNKNOWN_KEYS", message: `unexpected answer keys: ${unknown.join(", ")}` });
  }

  const allowedTags = TAGS[value.type] || [];
  const invalidTags = value.tags.filter((tag) => !allowedTags.includes(tag));
  if (invalidTags.length) {
    errors.push({ field: "tags", code: "INVALID_TAGS", message: `unsupported tags: ${invalidTags.join(", ")}` });
  }

  if (errors.length) return { ok: false, errors };
  return { ok: true, value };
}

const surveySchema = z.object({
  id: z.string().min(1).max(200).optional(),
  createdAt: z.string().max(40).optional(),
  answers: z.record(z.string(), z.unknown()).refine((answers) => Object.keys(answers).length > 0, {
    message: "answers must not be empty"
  })
});

/**
 * Validates a baseline survey submission and normalises it to the
 * { id, createdAt, answers } shape stored by storage.js.
 */
function validateSurvey(input) {
  const parsed = surveySchema.safeParse(input);
  if (!parsed.success) return { ok: false, errors: formatIssues(parsed.error) };

  const value = parsed.data;
  const errors = [];
  const unknown = Object.keys(value.answers).filter((key) => !SURVEY_FIELDS.includes(key));
  if (unknown.length) {
    errors.push({ field: "answers", code: "UNKNOWN_KEYS", message: `unexpected survey fields: ${unknown.join(", ")}` });
  }

  const ease = value.answers.ease;
  if (ease !== undefined) {
    const numeric = Number(ease);
    if (!Number.isInteger(numeric) || numeric < 1 || numeric > 5) {
      errors.push({ field: "answers.ease", code: "OUT_OF_RANGE", message: "ease must be a whole number from 1 to 5" });
    }
  }

  if (errors.length) return { ok: false, errors };
  return { ok: true, value };
}

const registerSchema = z.object({
  email: z.string().email().max(320),
  password: z.string().min(8).max(128),
  name: z.string().min(1).max(120).optional(),
  role: z.enum(["Student", "Lecturer", "Admin"]),
  department: z.string().max(120).optional().default(""),
  // Year of study, chosen by the student at sign-up. Validated against LEVELS
  // in the route; lecturers and admins leave it unset.
  level: z.coerce.number().int().optional(),
  school: z.string().max(160).optional().default("")
});

function validateRegistration(input) {
  const parsed = registerSchema.safeParse(input);
  if (!parsed.success) return { ok: false, errors: formatIssues(parsed.error) };
  return { ok: true, value: parsed.data };
}

const loginSchema = z.object({
  email: z.string().email().max(320),
  password: z.string().min(1).max(128)
});

function validateLogin(input) {
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) return { ok: false, errors: formatIssues(parsed.error) };
  return { ok: true, value: parsed.data };
}

// A forgot-password request only needs the account email; the reset itself is
// completed through the emailed link.
const forgotPasswordSchema = z.object({
  email: z.string().email().max(320)
});

function validateForgotPassword(input) {
  const parsed = forgotPasswordSchema.safeParse(input);
  if (!parsed.success) return { ok: false, errors: formatIssues(parsed.error) };
  return { ok: true, value: parsed.data };
}

// Editable profile fields. Email is deliberately absent: the sign-in address is
// fixed and cannot be changed through this endpoint. Department and level are
// validated against DEPARTMENTS / LEVELS in the route, for students only.
// `avatar` is a small client-resized image data URL, or "" to fall back to the
// monogram; the data-URL shape is checked in the route.
const profileUpdateSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  department: z.string().max(120).optional(),
  level: z.coerce.number().int().optional(),
  avatar: z.string().max(400000).optional()
});

function validateProfileUpdate(input) {
  const parsed = profileUpdateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, errors: formatIssues(parsed.error) };
  return { ok: true, value: parsed.data };
}

// The current password is re-verified server-side before the new one is set.
const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(8).max(128)
});

function validatePasswordChange(input) {
  const parsed = passwordChangeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, errors: formatIssues(parsed.error) };
  return { ok: true, value: parsed.data };
}

module.exports = {
  validateEvaluation,
  validateSurvey,
  validateRegistration,
  validateLogin,
  validateForgotPassword,
  validateProfileUpdate,
  validatePasswordChange,
  evaluationSchema,
  formatIssues
};
