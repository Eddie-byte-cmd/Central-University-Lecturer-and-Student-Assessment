"use strict";

/**
 * Maps an ISO date to the semester label used by the admin views.
 * Uses the explicit SEMESTERS ranges when a date falls inside one, otherwise
 * derives an August-July academic-year label.
 */

const { SEMESTERS } = require("../config");

function semesterForDate(isoDate) {
  const explicit = SEMESTERS.find((semester) => isoDate >= semester.start && isoDate <= semester.end);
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
  const explicit = SEMESTERS.find((semester) => semester.name === semesterName);
  if (explicit) return { start: explicit.start, end: explicit.end, name: explicit.name };
  return null;
}

module.exports = { semesterForDate, semesterRange };
