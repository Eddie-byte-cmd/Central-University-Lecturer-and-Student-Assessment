"use strict";

/**
 * Faculty administration — the lecturer approval queue.
 *
 *   GET   /api/admin/users                - list accounts, filter by role/status (admin only)
 *   PATCH /api/admin/users/:uid/approval  - approve or reject a lecturer   (admin only)
 *
 * Lecturer self-service sign-up creates the account in a "pending" state (see
 * `routes/auth.js`), and it stays unusable until an administrator approves it
 * here. Approvals live on the Firestore profile, so every administrator sees the
 * same queue regardless of the device they sign in from.
 */

const express = require("express");
const { FieldValue } = require("firebase-admin/firestore");
const { db } = require("../firebase");
const { requireRole } = require("../middleware/auth");
const { ApiError } = require("../middleware/errors");
const { ROLES, APPROVAL_STATUS } = require("../config");

const router = express.Router();
const adminOnly = requireRole(ROLES.ADMIN);

// The university has a few thousand accounts at most; a single scan is enough
// and avoids the composite indexes a role+status query would need.
const USER_SCAN_LIMIT = 1000;

const APPROVAL_VALUES = [APPROVAL_STATUS.PENDING, APPROVAL_STATUS.APPROVED, APPROVAL_STATUS.REJECTED];

function toUser(doc) {
  const data = doc.data() || {};
  return {
    uid: doc.id,
    name: data.name || "",
    email: data.email || "",
    role: data.role || ROLES.STUDENT,
    department: data.department || "",
    level: data.level || null,
    // Accounts created before approvals existed carry no status and count as approved.
    approvalStatus: data.approvalStatus || APPROVAL_STATUS.APPROVED,
    createdAt: data.createdAt && typeof data.createdAt.toDate === "function" ? data.createdAt.toDate().toISOString() : null
  };
}

router.get("/api/admin/users", adminOnly, async (req, res, next) => {
  try {
    const role = req.query.role ? String(req.query.role) : null;
    const status = req.query.status ? String(req.query.status) : null;

    // A single-field equality filter needs no composite index; the role filter
    // is applied in memory.
    const base = db.collection("users");
    const query = status ? base.where("approvalStatus", "==", status) : base;
    const snapshot = await query.limit(USER_SCAN_LIMIT).get();

    const users = snapshot.docs
      .map(toUser)
      .filter((user) => (role ? user.role === role : true))
      .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));

    res.status(200).json({ count: users.length, users });
  } catch (error) {
    next(error);
  }
});

router.patch("/api/admin/users/:uid/approval", adminOnly, async (req, res, next) => {
  try {
    const status = String((req.body && req.body.status) || "").toLowerCase();
    if (!APPROVAL_VALUES.includes(status)) {
      throw ApiError.validation("Choose a valid approval status.", [
        { field: "status", code: "INVALID_STATUS", message: `Use one of: ${APPROVAL_VALUES.join(", ")}.` }
      ]);
    }

    const ref = db.collection("users").doc(req.params.uid);
    const snapshot = await ref.get();
    if (!snapshot.exists) throw ApiError.notFound("Account not found.");

    // Only lecturer accounts sit in the approval queue.
    if ((snapshot.data() || {}).role !== ROLES.LECTURER) {
      throw ApiError.validation("Only lecturer accounts need approval.", [
        { field: "uid", code: "NOT_LECTURER", message: "This account is not a lecturer account." }
      ]);
    }

    await ref.set(
      {
        approvalStatus: status,
        approvalUpdatedAt: FieldValue.serverTimestamp(),
        approvalUpdatedBy: req.user.uid,
        updatedAt: FieldValue.serverTimestamp()
      },
      { merge: true }
    );

    res.status(200).json({ uid: req.params.uid, approvalStatus: status });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
