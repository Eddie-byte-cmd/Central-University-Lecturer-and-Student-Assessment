"use strict";

/**
 * Authentication and authorization middleware.
 *
 * Identity is verified with Firebase ID tokens (`Authorization: Bearer <token>`).
 * A token is always OPTIONAL so the frozen browser client, which sends none,
 * still reaches `POST /evaluations`. When a token is present the derived uid is
 * used for server-side duplicate prevention - never stored on the evaluation.
 *
 * All other endpoints (courses, surveys, analytics) require authentication and
 * role checks via requireAuth / requireRole.
 */

const { auth, db } = require("../firebase");
const { ApiError } = require("./errors");

async function optionalAuth(req, res, next) {
  req.user = null;
  const header = req.get("authorization") || "";
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  if (!match) return next();

  try {
    const decoded = await auth.verifyIdToken(match[1]);
    req.user = {
      uid: decoded.uid,
      email: decoded.email || null,
      role: decoded.role || null,
      department: decoded.department || null,
      level: decoded.level ? Number(decoded.level) : null,
      claims: decoded
    };
  } catch (error) {
    // An invalid token is treated as "not signed in" for optional endpoints.
    req.user = null;
  }
  return next();
}

/**
 * Loads the Firestore profile and merges role/department/level from it.
 *
 * The stored profile wins over the token's claims: a role can change
 * server-side (for example a privileged address promoted at sign-in), and the
 * ID token already issued still carries the old claims until it is refreshed.
 */
async function hydrateProfile(user) {
  const snapshot = await db.collection("users").doc(user.uid).get();
  if (snapshot.exists) {
    const profile = snapshot.data();
    if (profile.role) user.role = profile.role;
    if (profile.department !== undefined) user.department = profile.department;
    if (profile.level) user.level = Number(profile.level);
    user.disabled = Boolean(profile.disabled);
  }
  return user;
}

async function requireAuth(req, res, next) {
  try {
    if (!req.user) throw ApiError.unauthenticated();
    await hydrateProfile(req.user);
    if (req.user.disabled) throw ApiError.forbidden("This account has been disabled.");
    return next();
  } catch (error) {
    return next(error);
  }
}

function requireRole(...roles) {
  return async (req, res, next) => {
    try {
      if (!req.user) throw ApiError.unauthenticated();
      await hydrateProfile(req.user);
      if (!roles.includes(req.user.role)) {
        throw ApiError.forbidden("Your account role cannot perform this action.");
      }
      return next();
    } catch (error) {
      return next(error);
    }
  };
}

module.exports = { optionalAuth, requireAuth, requireRole, hydrateProfile };
