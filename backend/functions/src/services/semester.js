"use strict";

/**
 * Maps an ISO date to the semester label used by the admin views.
 * Uses the explicit semester ranges when a date falls inside one, otherwise
 * derives an August-July academic-year label.
 *
 * The active range list defaults to the static config and is swapped for the
 * cached Firestore copy by services/semesterStore.js (warmed once per request
 * window), so these helpers stay synchronous and allocation-free.
 */

const { SEMESTERS } = require("../config");

let activeSemesters = SEMESTERS;

/** Replaces the in-runtime semester list. Empty lists are ignored. */
function setSemesters(semesters) {
  if (Array.isArray(semesters) && semesters.length) activeSemesters = semesters;
}

function semesterForDate(isoDate) {
  const explicit = activeSemesters.find((semester) => isoDate >= semester.start && isoDate <= semester.end);
  if (explicit) return explicit.name;

  const year = Number(isoDate.slice(0, 4));
  const month = Number(isoDate.slice(5, 7));
  const shortYear = (value) => String(value % 100).padStart(2, "0");

  if (month >= 8) {
    return `${year}-${shortYear(year + 1)} · Semester 1`;
  }
  return `${year - 1}-${shortYear(year)} · Semester 2`;
}

/** Resolves the inclusive [start, end] ISO date bounds for a semester label. */
function semesterRange(semesterName) {
  const explicit = activeSemesters.find((semester) => semester.name === semesterName);
  if (explicit) return { start: explicit.start, end: explicit.end, name: explicit.name };
  return null;
}

module.exports = { semesterForDate, semesterRange, setSemesters };
