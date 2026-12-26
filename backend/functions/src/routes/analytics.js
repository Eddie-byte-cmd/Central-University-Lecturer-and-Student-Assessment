"use strict";

/**
 * Admin analytics, built from canonical persisted evaluations (never from the
 * hard-coded formulas or fixture charts in the frozen frontend).
 *
 *   GET /api/analytics/summary?semester=...   - KPI rollup
 *   GET /api/analytics/reviews?semester=&type=&level=&search=&limit=
 *   GET /api/analytics/history?months=6       - monthly counts
 *   GET /api/analytics/my-feedback?semester=  - a lecturer's own feedback
 *
 * The first three require the Admin role; `my-feedback` requires the Lecturer
 * role and returns only that lecturer's anonymous, aggregated rows.
 */

const express = require("express");
const { db } = require("../firebase");
const { requireRole } = require("../middleware/auth");
const { semesterRange } = require("../services/semester");
const { warmSemesters } = require("../services/semesterStore");
const { listEvaluations } = require("../services/evaluationService");
const { buildLecturerFeedback } = require("../services/lecturerFeedback");
const { ROLES, ANALYTICS_SCAN_LIMIT } = require("../config");

const router = express.Router();
const adminOnly = requireRole(ROLES.ADMIN);
const lecturerOnly = requireRole(ROLES.LECTURER);

async function fetchForSemester(semesterName) {
  await warmSemesters();
  const range = semesterName ? semesterRange(semesterName) : null;
  let query = db.collection("evaluations");
  if (range) query = query.where("date", ">=", range.start).where("date", "<=", range.end);
  const snapshot = await query.limit(ANALYTICS_SCAN_LIMIT).get();
  return snapshot.docs.map((doc) => doc.data());
}

function round1(value) {
  return Math.round(value * 10) / 10;
}

router.get("/api/analytics/summary", adminOnly, async (req, res, next) => {
  try {
    const semester = req.query.semester ? String(req.query.semester) : null;
    const reviews = await fetchForSemester(semester);

    // Single pass over the semester rows; previously this filtered the whole
    // array once per level plus several more times for the KPIs.
    const levelTotals = new Map([100, 200, 300, 400].map((level) => [level, { count: 0, sum: 0, rated: 0 }]));
    let studentReviews = 0;
    let lecturerReviews = 0;
    let ratingSum = 0;
    let ratingCount = 0;
    let needsAttention = 0;

    for (const review of reviews) {
      const rating = Number(review.rating);
      if (review.type === "student") studentReviews += 1;
      else if (review.type === "lecturer") lecturerReviews += 1;
      if (rating > 0) {
        ratingSum += rating;
        ratingCount += 1;
      }
      if (rating < 2.5) needsAttention += 1;

      const totals = levelTotals.get(Number(review.level));
      if (totals) {
        totals.count += 1;
        if (rating > 0) {
          totals.sum += rating;
          totals.rated += 1;
        }
      }
    }

    const levels = [100, 200, 300, 400].map((level) => {
      const totals = levelTotals.get(level);
      return {
        level,
        count: totals.count,
        score: totals.rated ? round1(totals.sum / totals.rated) : null
      };
    });

    res.status(200).json({
      semester,
      totalReviews: reviews.length,
      studentReviews,
      lecturerReviews,
      averageRating: ratingCount ? round1(ratingSum / ratingCount) : 0,
      needsAttention,
      levels,
      generatedAt: new Date().toISOString()
    });
  } catch (error) {
    next(error);
  }
});

router.get("/api/analytics/reviews", adminOnly, async (req, res, next) => {
  try {
    const semester = req.query.semester ? String(req.query.semester) : null;
    await warmSemesters();
    const rows = await listEvaluations({
      semesterRange: semester ? semesterRange(semester) : null,
      type: req.query.type ? String(req.query.type) : null,
      level: req.query.level ? Number(req.query.level) : null,
      search: req.query.search ? String(req.query.search) : "",
      limit: req.query.limit ? Number(req.query.limit) : 500
    });
    res.status(200).json({ count: rows.length, reviews: rows });
  } catch (error) {
    next(error);
  }
});

router.get("/api/analytics/history", adminOnly, async (req, res, next) => {
  try {
    const months = Math.min(Math.max(Number(req.query.months) || 6, 1), 24);
    const snapshot = await db.collection("evaluations").orderBy("date", "desc").limit(ANALYTICS_SCAN_LIMIT).get();
    const reviews = snapshot.docs.map((doc) => doc.data());

    const now = new Date();
    const buckets = [];
    const byMonth = new Map();
    for (let index = months - 1; index >= 0; index -= 1) {
      const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - index, 1));
      const key = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
      const bucket = { month: key, studentReviews: 0, lecturerReviews: 0, total: 0 };
      buckets.push(bucket);
      byMonth.set(key, bucket);
    }

    // Single pass: previously the full review array was filtered once per month.
    for (const review of reviews) {
      const bucket = byMonth.get(String(review.date || "").slice(0, 7));
      if (!bucket) continue;
      bucket.total += 1;
      if (review.type === "student") bucket.studentReviews += 1;
      else if (review.type === "lecturer") bucket.lecturerReviews += 1;
    }

    res.status(200).json({ months: buckets, generatedAt: new Date().toISOString() });
  } catch (error) {
    next(error);
  }
});

// A signed-in lecturer's own anonymous feedback. Rows are attributed by the
// course's lecturer name, resolved from the lecturer's stored profile.
router.get("/api/analytics/my-feedback", lecturerOnly, async (req, res, next) => {
  try {
    const semester = req.query.semester ? String(req.query.semester) : null;
    const profile = await db.collection("users").doc(req.user.uid).get();
    const lecturerName = (profile.exists && profile.data().name) || req.user.email || "";
    const reviews = await fetchForSemester(semester);
    res.status(200).json(buildLecturerFeedback({ rows: reviews, lecturerName, semester }));
  } catch (error) {
    next(error);
  }
});

module.exports = router;
