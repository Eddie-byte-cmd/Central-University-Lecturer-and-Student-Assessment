"use strict";

/**
 * Admin analytics, built from canonical persisted evaluations (never from the
 * hard-coded formulas or fixture charts in the frozen frontend).
 *
 *   GET /api/analytics/summary?semester=...   - KPI rollup
 *   GET /api/analytics/reviews?semester=&type=&level=&search=&limit=
 *   GET /api/analytics/history?months=6       - monthly counts
 *   GET /api/analytics/my-feedback?semester=  - a lecturer's own anonymous feedback
 *
 * The first three require the Admin role; my-feedback requires the Lecturer role.
 */

const express = require("express");
const { db } = require("../firebase");
const { requireRole } = require("../middleware/auth");
const { semesterRange } = require("../services/semester");
const { listEvaluations } = require("../services/evaluationService");
const { ROLES, ANALYTICS_SCAN_LIMIT } = require("../config");

const router = express.Router();
const adminOnly = requireRole(ROLES.ADMIN);
const lecturerOnly = requireRole(ROLES.LECTURER);

// Rating bands used for the dashboard distribution chart.
const DISTRIBUTION_BANDS = [
  { key: "excellent", label: "Excellent", test: (rating) => rating >= 5 },
  { key: "good", label: "Good", test: (rating) => rating === 4 },
  { key: "average", label: "Average", test: (rating) => rating === 3 },
  { key: "low", label: "Needs work", test: (rating) => rating <= 2 }
];

async function fetchForSemester(semesterName) {
  const range = semesterName ? semesterRange(semesterName) : null;
  let query = db.collection("evaluations");
  if (range) query = query.where("date", ">=", range.start).where("date", "<=", range.end);
  const snapshot = await query.limit(ANALYTICS_SCAN_LIMIT).get();
  return snapshot.docs.map((doc) => doc.data());
}

function round1(value) {
  return Math.round(value * 10) / 10;
}

/** Buckets reviews into the four rating bands, with counts and percentages. */
function ratingDistribution(reviews) {
  const counts = DISTRIBUTION_BANDS.map((band) => ({
    key: band.key,
    label: band.label,
    count: reviews.filter((review) => band.test(Math.round(Number(review.rating) || 0))).length
  }));
  const total = reviews.length || 1;
  return counts.map((entry) => ({ ...entry, percent: Math.round((entry.count / total) * 100) }));
}

/** Case/whitespace-insensitive name comparison for lecturer scoping. */
function normaliseName(value) {
  return String(value || "").trim().toLowerCase().replace(/\s+/g, " ");
}

router.get("/api/analytics/summary", adminOnly, async (req, res, next) => {
  try {
    const semester = req.query.semester ? String(req.query.semester) : null;
    const reviews = await fetchForSemester(semester);

    const studentReviews = reviews.filter((review) => review.type === "student");
    const lecturerReviews = reviews.filter((review) => review.type === "lecturer");
    const ratings = reviews.map((review) => Number(review.rating)).filter((value) => value > 0);
    const needsAttention = reviews.filter((review) => Number(review.rating) < 2.5);

    const levels = [100, 200, 300, 400].map((level) => {
      const levelReviews = reviews.filter((review) => Number(review.level) === level);
      const levelRatings = levelReviews.map((review) => Number(review.rating)).filter((value) => value > 0);
      return {
        level,
        count: levelReviews.length,
        score: levelRatings.length ? round1(levelRatings.reduce((a, b) => a + b, 0) / levelRatings.length) : null
      };
    });

    res.status(200).json({
      semester,
      totalReviews: reviews.length,
      studentReviews: studentReviews.length,
      lecturerReviews: lecturerReviews.length,
      averageRating: ratings.length ? round1(ratings.reduce((a, b) => a + b, 0) / ratings.length) : 0,
      needsAttention: needsAttention.length,
      distribution: ratingDistribution(reviews),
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
    for (let index = months - 1; index >= 0; index -= 1) {
      const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - index, 1));
      const key = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
      const inMonth = reviews.filter((review) => String(review.date || "").slice(0, 7) === key);
      const monthRatings = inMonth.map((review) => Number(review.rating)).filter((value) => value > 0);
      buckets.push({
        month: key,
        studentReviews: inMonth.filter((review) => review.type === "student").length,
        lecturerReviews: inMonth.filter((review) => review.type === "lecturer").length,
        total: inMonth.length,
        averageRating: monthRatings.length
          ? round1(monthRatings.reduce((a, b) => a + b, 0) / monthRatings.length)
          : 0,
        needsAttention: inMonth.filter((review) => Number(review.rating) < 2.5).length
      });
    }

    res.status(200).json({ months: buckets, generatedAt: new Date().toISOString() });
  } catch (error) {
    next(error);
  }
});

// A lecturer sees only the feedback addressed to their own courses, scoped by
// matching the evaluation's lecturer name to their profile name. Individual
// responses stay anonymous: only aggregates, tags and free-text suggestions.
router.get("/api/analytics/my-feedback", lecturerOnly, async (req, res, next) => {
  try {
    const semester = req.query.semester ? String(req.query.semester) : null;
    const me = normaliseName(req.user.name);

    if (!me) {
      res.status(200).json({
        lecturer: null,
        semester,
        totalReviews: 0,
        studentReviews: 0,
        lecturerReviews: 0,
        averageRating: 0,
        needsAttention: 0,
        courses: [],
        tags: [],
        recent: [],
        generatedAt: new Date().toISOString()
      });
      return;
    }

    const all = await fetchForSemester(semester);
    const reviews = all.filter((review) => normaliseName(review.lecturer) === me);
    const ratings = reviews.map((review) => Number(review.rating)).filter((value) => value > 0);

    const byCourse = new Map();
    for (const review of reviews) {
      const key = review.courseId || review.course;
      if (!byCourse.has(key)) {
        byCourse.set(key, {
          courseId: review.courseId || key,
          course: review.course || "",
          courseCode: review.courseCode || "",
          level: review.level || 0,
          reviews: 0,
          ratingSum: 0,
          studentReviews: 0,
          lecturerReviews: 0
        });
      }
      const entry = byCourse.get(key);
      entry.reviews += 1;
      entry.ratingSum += Number(review.rating) || 0;
      if (review.type === "student") entry.studentReviews += 1;
      if (review.type === "lecturer") entry.lecturerReviews += 1;
    }

    const courses = [...byCourse.values()]
      .map((entry) => ({
        courseId: entry.courseId,
        course: entry.course,
        courseCode: entry.courseCode,
        level: entry.level,
        reviews: entry.reviews,
        rating: entry.reviews ? round1(entry.ratingSum / entry.reviews) : 0,
        studentReviews: entry.studentReviews,
        lecturerReviews: entry.lecturerReviews
      }))
      .sort((a, b) => String(a.courseCode).localeCompare(String(b.courseCode)));

    const tagCounts = new Map();
    for (const review of reviews) {
      for (const tag of review.tags || []) tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
    }
    const tags = [...tagCounts.entries()]
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count);

    const recent = reviews
      .filter((review) => review.suggestion)
      .sort((a, b) => String(b.date).localeCompare(String(a.date)))
      .slice(0, 8)
      .map((review) => ({
        courseCode: review.courseCode || "",
        rating: review.rating,
        date: review.date,
        tags: review.tags || [],
        suggestion: review.suggestion
      }));

    res.status(200).json({
      lecturer: req.user.name,
      semester,
      totalReviews: reviews.length,
      studentReviews: reviews.filter((review) => review.type === "student").length,
      lecturerReviews: reviews.filter((review) => review.type === "lecturer").length,
      averageRating: ratings.length ? round1(ratings.reduce((a, b) => a + b, 0) / ratings.length) : 0,
      needsAttention: reviews.filter((review) => Number(review.rating) < 2.5).length,
      distribution: ratingDistribution(reviews),
      courses,
      tags,
      recent,
      generatedAt: new Date().toISOString()
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
