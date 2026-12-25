"use strict";

/**
 * Cached semester reference data.
 *
 * The `semesters` collection only changes when the academic calendar is
 * updated, so it is read from Firestore once and held in the function runtime
 * for a short window instead of being fetched on every evaluation write and
 * analytics query. `warmSemesters()` is awaited by the request paths that need
 * a semester range, then the synchronous helpers in services/semester.js read
 * the cached list.
 *
 * Failures are swallowed: a failed read simply leaves the previously cached
 * list (or the static config default) in place, so no request is broken by a
 * transient Firestore problem.
 */

const { db } = require("../firebase");
const { setSemesters } = require("./semester");

const TTL_MS = Number(process.env.SEMESTER_CACHE_TTL_MS) || 5 * 60 * 1000;

let expiresAt = 0;
let inflight = null;

async function loadSemesters() {
  const snapshot = await db.collection("semesters").get();
  return snapshot.docs
    .map((doc) => doc.data() || {})
    .filter((row) => row.name && row.start && row.end)
    .map((row) => ({ name: String(row.name), start: String(row.start), end: String(row.end) }));
}

/** Refreshes the in-runtime semester cache at most once per TTL window. */
async function warmSemesters() {
  if (Date.now() < expiresAt) return;
  if (!inflight) {
    inflight = loadSemesters()
      .then((rows) => setSemesters(rows))
      .catch(() => {})
      .finally(() => {
        expiresAt = Date.now() + TTL_MS;
        inflight = null;
      });
  }
  await inflight;
}

module.exports = { warmSemesters };
