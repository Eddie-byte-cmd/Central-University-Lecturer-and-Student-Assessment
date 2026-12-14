"use strict";

/**
 * Identifier / hashing helpers.
 *
 * `receiptHash` produces the server-side duplicate-prevention key. It is a
 * one-way digest of (uid, course, date, type) mixed with a server secret, so
 * the stored receipt cannot be reversed back to a student identity. It is a
 * SEPARATE mechanism from the browser's local ledger receipt (which uses a
 * client-only random salt the server never sees).
 */

const crypto = require("crypto");
const { RECEIPT_SALT } = require("../config");

function sha256Hex(input) {
  return crypto.createHash("sha256").update(String(input), "utf8").digest("hex");
}

function receiptHash(uid, courseId, date, type) {
  return sha256Hex(`${uid}|${courseId}|${date}|${type}|${RECEIPT_SALT}`);
}

/** Firestore document ids may not contain "/" nor be "." / "..". */
function toDocumentId(rawKey) {
  const key = String(rawKey || "").trim();
  if (!key) return null;
  const cleaned = key.replace(/\//g, "_").slice(0, 400);
  if (cleaned === "." || cleaned === "..") return sha256Hex(cleaned);
  return cleaned;
}

module.exports = { sha256Hex, receiptHash, toDocumentId };
