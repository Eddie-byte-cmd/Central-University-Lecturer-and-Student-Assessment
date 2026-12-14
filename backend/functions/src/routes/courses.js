"use strict";

/**
 * GET /api/courses  - course catalog.
 *
 * Requires an authenticated account. Supports `?department=` and `?level=`
 * filters so a student portal can fetch its own department's courses.
 */

const express = require("express");
const { requireAuth } = require("../middleware/auth");
const { listCourses } = require("../services/courseRepo");

const router = express.Router();

router.get("/api/courses", requireAuth, async (req, res, next) => {
  try {
    const courses = await listCourses({
      department: req.query.department ? String(req.query.department) : undefined,
      level: req.query.level ? Number(req.query.level) : undefined
    });
    res.status(200).json({ count: courses.length, courses });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
