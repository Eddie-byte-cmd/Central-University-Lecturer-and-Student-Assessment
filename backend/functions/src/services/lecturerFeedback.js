"use strict";

/**
 * Aggregates a single lecturer's anonymous feedback.
 *
 * Evaluations carry no identity, so a lecturer's own rows are attributed by the
 * course's lecturer name (the only link the data model exposes). The stored
 * display name and the catalog name often differ only by an honourific or
 * spacing ("Mr. Emmanuel Kyei" vs "Emmanuel Kyei"), so matching normalises both
 * sides first.
 */

// Strips honourifics and punctuation so "Dr. Nana Baah Gyan" == "nana baah gyan".
function normaliseLecturerName(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/\b(mr|mrs|ms|miss|dr|prof|professor|rev|hon)\.?\b/g, " ")
    .replace(/[^a-z\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * True when a stored course lecturer name refers to the signed-in lecturer.
 * Exact normalised equality wins; a longer/shorter variant (a missing or added
 * name segment) is tolerated as a substring so titles never hide a match.
 */
function matchesLecturer(rowLecturer, lecturerName) {
  const target = normaliseLecturerName(lecturerName);
  const current = normaliseLecturerName(rowLecturer);
  if (!target || !current) return false;
  if (current === target) return true;
  const shorter = current.length <= target.length ? current : target;
  const longer = current.length <= target.length ? target : current;
  return shorter.length >= 3 && longer.includes(shorter);
}

function round1(value) {
  return Math.round(value * 10) / 10;
}

/**
 * @param {object} params
 * @param {object[]} params.rows        Raw evaluation records for a semester.
 * @param {string}   params.lecturerName Signed-in lecturer's display name.
 * @param {string|null} params.semester Semester label, echoed back.
 */
function buildLecturerFeedback({ rows = [], lecturerName, semester = null } = {}) {
  const matched = rows.filter((row) => matchesLecturer(row.lecturer, lecturerName));

  let studentReviews = 0;
  let lecturerReviews = 0;
  let ratingSum = 0;
  let ratingCount = 0;
  let needsAttention = 0;

  const courseTotals = new Map();
  const tagCounts = new Map();
  const recent = [];

  for (const row of matched) {
    const rating = Number(row.rating);
    if (row.type === "student") studentReviews += 1;
    else if (row.type === "lecturer") lecturerReviews += 1;
    if (rating > 0) {
      ratingSum += rating;
      ratingCount += 1;
    }
    // Mirrors the admin summary: a below-threshold score needs attention.
    if (rating < 2.5) needsAttention += 1;

    const key = row.courseId || row.courseCode || row.course || "unknown";
    const bucket = courseTotals.get(key) || {
      courseId: row.courseId || key,
      courseCode: row.courseCode || "",
      course: row.course || "",
      sum: 0,
      rated: 0,
      reviews: 0
    };
    bucket.reviews += 1;
    if (rating > 0) {
      bucket.sum += rating;
      bucket.rated += 1;
    }
    courseTotals.set(key, bucket);

    if (Array.isArray(row.tags)) {
      for (const tag of row.tags) {
        if (!tag) continue;
        tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
      }
    }

    const suggestion = String(row.suggestion || "").trim();
    if (suggestion) {
      recent.push({
        courseId: row.courseId || "",
        courseCode: row.courseCode || "",
        course: row.course || "",
        rating: rating > 0 ? rating : 0,
        suggestion,
        date: row.date || "",
        type: row.type || null
      });
    }
  }

  const courses = [...courseTotals.values()]
    .map((course) => ({
      courseId: course.courseId,
      courseCode: course.courseCode,
      course: course.course,
      rating: course.rated ? round1(course.sum / course.rated) : 0,
      reviews: course.reviews
    }))
    .sort((a, b) => b.reviews - a.reviews || b.rating - a.rating);

  const tags = [...tagCounts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));

  recent.sort((a, b) => String(b.date).localeCompare(String(a.date)));

  return {
    lecturer: lecturerName || null,
    semester: semester || null,
    totalReviews: matched.length,
    studentReviews,
    lecturerReviews,
    averageRating: ratingCount ? round1(ratingSum / ratingCount) : 0,
    needsAttention,
    courses,
    tags,
    recent: recent.slice(0, 10)
  };
}

module.exports = { buildLecturerFeedback, matchesLecturer, normaliseLecturerName };
