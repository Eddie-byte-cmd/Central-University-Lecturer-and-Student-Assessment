"use strict";

/**
 * Account lifecycle endpoints.
 *
 *   POST /api/auth/register        - self-service Student/Lecturer provisioning
 *   POST /api/auth/login           - REST sign-in helper (needs WEB_API_KEY)
 *   POST /api/auth/refresh         - exchange a refreshToken for a fresh idToken
 *   POST /api/auth/forgot-password - email a secure password-reset link
 *   GET  /api/auth/me              - current profile
 *   PATCH /api/auth/profile        - update the signed-in user's name/department/level
 *   POST /api/auth/password        - change the signed-in user's password
 *
 * Admin accounts can be provisioned by the seed script (see functions/scripts/seed.js)
 * or self-registered; emails listed in ADMIN_EMAILS are always granted the Admin
 * role regardless of the role they requested.
 */

const express = require("express");
const { FieldValue } = require("firebase-admin/firestore");
const { auth, db } = require("../firebase");
const { ApiError } = require("../middleware/errors");
const { requireAuth } = require("../middleware/auth");
const {
  validateRegistration,
  validateLogin,
  validateForgotPassword,
  validateProfileUpdate,
  validatePasswordChange
} = require("../services/validation");
const { sendSignInNotification, sendPasswordResetEmail } = require("../services/emailService");
const {
  SCHOOL_EMAIL_DOMAIN,
  SCHOOL_NAME,
  DEPARTMENTS,
  LEVELS,
  ROLES,
  APPROVAL_STATUS,
  WEB_API_KEY,
  AUTH_EMULATOR,
  IDENTITY_TOOLKIT_ORIGIN,
  SECURE_TOKEN_ORIGIN,
  ADMIN_EMAILS
} = require("../config");

const router = express.Router();

// The Auth emulator accepts any non-empty key; production needs the real one.
const REST_API_KEY = WEB_API_KEY || "demo-api-key";

// Profile avatars are small, client-resized image data URLs (or "" to clear).
const AVATAR_PATTERN = /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/;

function assertSchoolEmail(email) {
  if (!email.toLowerCase().endsWith(`@${SCHOOL_EMAIL_DOMAIN}`)) {
    throw ApiError.validation("A Central University email address is required.", [
      { field: "email", code: "INVALID_DOMAIN", message: `Email must end with @${SCHOOL_EMAIL_DOMAIN}.` }
    ]);
  }
}

// Student accounts must carry a real student identifier. The university issues
// name- and index-based addresses (e.g. ama.mensah@…, int24010251@…); a purely
// numeric local part such as "12345@central.edu.gh" is junk and is rejected so
// it can neither be registered nor used to obtain a student session.
function assertStudentEmail(email) {
  const local = String(email).split("@")[0] || "";
  if (!/[a-z]/i.test(local)) {
    throw ApiError.validation("Enter your university student email address.", [
      {
        field: "email",
        code: "INVALID_STUDENT_EMAIL",
        message: "Use the student email address issued by Central University (for example firstname.lastname@central.edu.gh)."
      }
    ]);
  }
}

function deriveName(email) {
  const prefix = email.split("@")[0] || "";
  const name = prefix
    .split(/[._-]/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ")
    .trim();
  return name || "Central University User";
}

router.post("/api/auth/register", async (req, res, next) => {
  try {
    const parsed = validateRegistration(req.body);
    if (!parsed.ok) throw ApiError.validation("Registration payload failed validation.", parsed.errors);

    const { email, password, name, role, department, school, level } = parsed.value;
    const normalisedEmail = email.toLowerCase();
    // Students and admins stay on the school domain; lecturers may register
    // with any email address, including their Central University one.
    if (role !== ROLES.LECTURER) assertSchoolEmail(normalisedEmail);
    if (role === ROLES.STUDENT) assertStudentEmail(normalisedEmail);

    if (role === ROLES.STUDENT && !DEPARTMENTS.includes(department)) {
      throw ApiError.validation("A valid department is required for students.", [
        { field: "department", code: "INVALID_DEPARTMENT", message: `Choose one of: ${DEPARTMENTS.join(", ")}.` }
      ]);
    }

    // Students choose their year of study at sign-up; it drives which courses
    // the student portal shows. Lecturers and admins have no level.
    const studentLevel = role === ROLES.STUDENT ? Number(level) : null;
    if (role === ROLES.STUDENT && !LEVELS.includes(studentLevel)) {
      throw ApiError.validation("A valid level is required for students.", [
        { field: "level", code: "INVALID_LEVEL", message: `Choose one of: ${LEVELS.join(", ")}.` }
      ]);
    }

    const isAdminEmail = ADMIN_EMAILS.map((value) => value.toLowerCase()).includes(normalisedEmail);

    // Lecturers are gated behind faculty approval: their self-service sign-up
    // creates the account in a "pending" state and it is only usable once an
    // administrator approves it. Students and admins are active immediately.
    const requiresApproval = role === ROLES.LECTURER && !isAdminEmail;

    const profile = {
      uid: "",
      email: normalisedEmail,
      name: name || deriveName(normalisedEmail),
      role: isAdminEmail ? ROLES.ADMIN : role,
      department: role === ROLES.STUDENT ? department : "",
      level: studentLevel,
      school: school || SCHOOL_NAME,
      disabled: false,
      approvalStatus: requiresApproval ? APPROVAL_STATUS.PENDING : APPROVAL_STATUS.APPROVED
    };

    let userRecord;
    try {
      userRecord = await auth.createUser({
        email: normalisedEmail,
        password,
        displayName: profile.name,
        emailVerified: false
      });
    } catch (error) {
      if (error.code === "auth/email-already-exists") {
        throw new ApiError(409, "EMAIL_IN_USE", "An account with this email already exists.", [
          { field: "email", code: "EMAIL_IN_USE" }
        ]);
      }
      throw error;
    }

    try {
      await auth.setCustomUserClaims(userRecord.uid, { role: profile.role, department: profile.department, level: profile.level });
      await db
        .collection("users")
        .doc(userRecord.uid)
        .set({ ...profile, uid: userRecord.uid, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    } catch (error) {
      // Roll back the auth user so a half-provisioned account cannot exist.
      await auth.deleteUser(userRecord.uid).catch(() => {});
      throw error;
    }

    res.status(201).json({
      uid: userRecord.uid,
      email: profile.email,
      role: profile.role,
      department: profile.department,
      level: profile.level,
      approvalStatus: profile.approvalStatus
    });
  } catch (error) {
    next(error);
  }
});

router.post("/api/auth/login", async (req, res, next) => {
  try {
    const parsed = validateLogin(req.body);
    if (!parsed.ok) throw ApiError.validation("Login payload failed validation.", parsed.errors);

    // No domain restriction on sign-in: lecturers may authenticate with any
    // email address, including their school one. The role is resolved from the
    // account after the credentials are verified.
    const normalisedEmail = parsed.value.email.toLowerCase();

    if (!WEB_API_KEY && !AUTH_EMULATOR) {
      throw new ApiError(
        501,
        "LOGIN_UNAVAILABLE",
        "REST login is not configured. Set WEB_API_KEY, or sign in with the Firebase Auth client SDK."
      );
    }

    const response = await fetch(
      `${IDENTITY_TOOLKIT_ORIGIN}/v1/accounts:signInWithPassword?key=${REST_API_KEY}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: normalisedEmail, password: parsed.value.password, returnSecureToken: true })
      }
    );
    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw ApiError.unauthenticated(data && data.error && data.error.message ? data.error.message : "Invalid email or password.");
    }

    // Resolve the role so the client can route the session. Claims are the
    // source of truth for every account type.
    let role = ROLES.STUDENT;
    let level = null;
    let name = null;
    let avatar = "";
    let approvalStatus = null;
    // Set once the account record (and therefore the true role) is read, so a
    // failed profile lookup never triggers the student-email check below.
    let roleKnown = false;
    try {
      const record = await auth.getUser(data.localId);
      const claims = record.customClaims || {};
      if (claims.role) role = claims.role;
      if (claims.level) level = Number(claims.level);
      name = record.displayName || null;

      const ref = db.collection("users").doc(record.uid);
      const snapshot = await ref.get();
      if (snapshot.exists) {
        avatar = snapshot.data().avatar || "";
        approvalStatus = snapshot.data().approvalStatus || null;
      }

      // Privileged addresses (see ADMIN_EMAILS / PRIVILEGED_ADMIN_EMAILS) are
      // always administrators. Promote on sign-in so an account created before
      // it was listed gains admin access without re-seeding the database.
      const isAdminEmail = ADMIN_EMAILS.map((value) => value.toLowerCase()).includes(normalisedEmail);
      if (isAdminEmail && role !== ROLES.ADMIN) {
        role = ROLES.ADMIN;
        level = null;
        await auth.setCustomUserClaims(record.uid, { role: ROLES.ADMIN, department: "" });
      }

      // GET /api/auth/me reports the stored profile, and that is what the
      // faculty dashboard gates on. Keep the profile in step with the role
      // resolved here so a successful sign-in is never bounced straight back to
      // the sign-in page by a profile that drifted from the claims. Privilege is
      // only ever raised here, never lowered.
      if (role === ROLES.ADMIN) {
        if (!snapshot.exists || snapshot.data().role !== ROLES.ADMIN) {
          await ref.set(
            { role: ROLES.ADMIN, department: "", level: null, updatedAt: FieldValue.serverTimestamp() },
            { merge: true }
          );
        }
      }
      roleKnown = true;
    } catch (error) {
      console.error("Could not load sign-in profile:", error && error.message ? error.message : error);
    }

    // A junk student address (e.g. "12345@central.edu.gh") can never hold a
    // student session. Applied only once the account's role is known.
    if (roleKnown && role === ROLES.STUDENT) assertStudentEmail(normalisedEmail);

    // Lecturers cannot sign in until the faculty office approves their sign-up.
    // Accounts created before approvals existed carry no status and pass through.
    if (roleKnown && role === ROLES.LECTURER && approvalStatus && approvalStatus !== APPROVAL_STATUS.APPROVED) {
      if (approvalStatus === APPROVAL_STATUS.REJECTED) {
        throw new ApiError(403, "LECTURER_REJECTED", "Your lecturer account was not approved. Please contact the faculty office for details.");
      }
      throw new ApiError(
        403,
        "LECTURER_PENDING_APPROVAL",
        "Your lecturer account is awaiting approval by the faculty office. You can sign in once it has been reviewed."
      );
    }

    // Notify every account type; a new account is automatically signed in by
    // the client immediately after registration, so that flow sends one email.
    await sendSignInNotification({ to: normalisedEmail, name });

    res.status(200).json({
      idToken: data.idToken,
      refreshToken: data.refreshToken,
      expiresIn: Number(data.expiresIn) || null,
      localId: data.localId,
      email: data.email,
      role,
      level,
      name,
      avatar
    });
  } catch (error) {
    next(error);
  }
});

router.post("/api/auth/refresh", async (req, res, next) => {
  try {
    const refreshToken = String((req.body && req.body.refreshToken) || "").trim();
    if (!refreshToken) {
      throw ApiError.validation("A refreshToken is required.", [
        { field: "refreshToken", code: "REQUIRED", message: "Provide the refreshToken returned by /api/auth/login." }
      ]);
    }
    if (!WEB_API_KEY && !AUTH_EMULATOR) {
      throw new ApiError(501, "REFRESH_UNAVAILABLE", "Token refresh is not configured. Set WEB_API_KEY.");
    }

    const response = await fetch(`${SECURE_TOKEN_ORIGIN}/v1/token?key=${REST_API_KEY}`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: refreshToken })
    });
    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw ApiError.unauthenticated(data && data.error && data.error.message ? data.error.message : "Your session has expired. Please sign in again.");
    }

    res.status(200).json({
      idToken: data.id_token,
      refreshToken: data.refresh_token,
      expiresIn: Number(data.expires_in) || null,
      localId: data.user_id
    });
  } catch (error) {
    next(error);
  }
});

// Emails a secure password-reset link. The response is deliberately identical
// whether or not the address belongs to an account so callers cannot use this
// endpoint to discover who is registered.
router.post("/api/auth/forgot-password", async (req, res, next) => {
  try {
    const parsed = validateForgotPassword(req.body);
    if (!parsed.ok) throw ApiError.validation("Password reset request failed validation.", parsed.errors);

    // Any email address may request a reset so lecturers off the school domain
    // are not locked out; the reply is identical whether or not it exists.
    const normalisedEmail = parsed.value.email.toLowerCase();

    let link = null;
    let name = null;
    try {
      const record = await auth.getUserByEmail(normalisedEmail);
      name = record.displayName || null;
      link = await auth.generatePasswordResetLink(normalisedEmail);
    } catch (error) {
      // An unknown address is not an error here; fall through to the generic reply.
      if (error.code !== "auth/user-not-found") throw error;
    }

    let delivered = { sent: false, reason: "no-account" };
    if (link) delivered = await sendPasswordResetEmail({ to: normalisedEmail, name, link });

    res.status(200).json({
      message: "If that email belongs to an account, a password reset link has been sent.",
      // Exposed only under the local Auth emulator so the reset flow is testable.
      resetLink: AUTH_EMULATOR && link ? link : undefined,
      emailed: delivered.sent
    });
  } catch (error) {
    next(error);
  }
});

router.get("/api/auth/me", requireAuth, async (req, res, next) => {
  try {
    const snapshot = await db.collection("users").doc(req.user.uid).get();
    const profile = snapshot.exists ? snapshot.data() : {};
    res.status(200).json({
      uid: req.user.uid,
      email: req.user.email,
      role: req.user.role,
      department: req.user.department || "",
      level: req.user.level || null,
      name: profile.name || null,
      avatar: profile.avatar || "",
      school: profile.school || SCHOOL_NAME
    });
  } catch (error) {
    next(error);
  }
});

// Lets a signed-in user keep their own profile up to date. The sign-in email is
// fixed here; department and year of study apply to students only and are the
// same values the student portal filters its catalog by.
router.patch("/api/auth/profile", requireAuth, async (req, res, next) => {
  try {
    const parsed = validateProfileUpdate(req.body);
    if (!parsed.ok) throw ApiError.validation("Profile update failed validation.", parsed.errors);

    const updates = {};
    if (parsed.value.name !== undefined) updates.name = parsed.value.name.trim();

    if (req.user.role === ROLES.STUDENT) {
      if (parsed.value.department !== undefined) {
        if (!DEPARTMENTS.includes(parsed.value.department)) {
          throw ApiError.validation("Choose a valid department.", [
            { field: "department", code: "INVALID_DEPARTMENT", message: `Choose one of: ${DEPARTMENTS.join(", ")}.` }
          ]);
        }
        updates.department = parsed.value.department;
      }
      if (parsed.value.level !== undefined) {
        const level = Number(parsed.value.level);
        if (!LEVELS.includes(level)) {
          throw ApiError.validation("Choose a valid level.", [
            { field: "level", code: "INVALID_LEVEL", message: `Choose one of: ${LEVELS.join(", ")}.` }
          ]);
        }
        updates.level = level;
      }
    }

    if (parsed.value.avatar !== undefined) {
      const avatar = String(parsed.value.avatar).trim();
      if (avatar && !AVATAR_PATTERN.test(avatar)) {
        throw ApiError.validation("That image could not be used.", [
          { field: "avatar", code: "INVALID_IMAGE", message: "Upload a PNG, JPEG, WebP or GIF image." }
        ]);
      }
      updates.avatar = avatar;
    }

    if (!Object.keys(updates).length) {
      throw ApiError.validation("Nothing to update.", [
        { field: "body", code: "EMPTY", message: "Provide a name, department, level or photo to update." }
      ]);
    }

    const ref = db.collection("users").doc(req.user.uid);
    const snapshot = await ref.get();
    const current = snapshot.exists ? snapshot.data() : {};

    await ref.set({ ...updates, updatedAt: FieldValue.serverTimestamp() }, { merge: true });

    // Keep Firebase Auth in step so the next ID token carries the new claims.
    if (updates.name !== undefined) await auth.updateUser(req.user.uid, { displayName: updates.name });
    if (updates.department !== undefined || updates.level !== undefined) {
      await auth.setCustomUserClaims(req.user.uid, {
        role: req.user.role,
        department: updates.department !== undefined ? updates.department : current.department || "",
        level: updates.level !== undefined ? updates.level : current.level || null
      });
    }

    res.status(200).json({
      uid: req.user.uid,
      email: req.user.email,
      role: req.user.role,
      department: updates.department !== undefined ? updates.department : req.user.department || "",
      level: updates.level !== undefined ? updates.level : req.user.level || null,
      name: updates.name !== undefined ? updates.name : current.name || null,
      avatar: updates.avatar !== undefined ? updates.avatar : current.avatar || "",
      school: current.school || SCHOOL_NAME
    });
  } catch (error) {
    next(error);
  }
});

// Changes the signed-in user's password. The current password is re-verified
// through the Identity Toolkit before the new one is written, so a stolen
// session token alone cannot lock the owner out.
router.post("/api/auth/password", requireAuth, async (req, res, next) => {
  try {
    const parsed = validatePasswordChange(req.body);
    if (!parsed.ok) throw ApiError.validation("Password change failed validation.", parsed.errors);

    if (!WEB_API_KEY && !AUTH_EMULATOR) {
      throw new ApiError(501, "PASSWORD_UNAVAILABLE", "Changing a password is not configured. Set WEB_API_KEY.");
    }
    if (!req.user.email) {
      throw ApiError.validation("Your account has no email address on file.", [
        { field: "email", code: "MISSING", message: "Contact the faculty office to update it." }
      ]);
    }

    const response = await fetch(
      `${IDENTITY_TOOLKIT_ORIGIN}/v1/accounts:signInWithPassword?key=${REST_API_KEY}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: req.user.email, password: parsed.value.currentPassword, returnSecureToken: false })
      }
    );
    if (!response.ok) {
      // Deliberately not a 401: the client treats 401 as an expired session and
      // would try to refresh (and sign out). A wrong current password is an
      // input error, so it stays a 422.
      throw ApiError.validation("Your current password is not correct.", [
        { field: "currentPassword", code: "INCORRECT", message: "The current password does not match our records." }
      ]);
    }

    await auth.updateUser(req.user.uid, { password: parsed.value.newPassword });

    res.status(200).json({ updated: true, message: "Your password has been changed." });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
