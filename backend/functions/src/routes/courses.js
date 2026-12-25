"use strict";

/**
 * Course catalog.
 *
 *   GET    /api/courses       - list the catalog (any authenticated account)
 *   POST   /api/courses       - create a course        (admin only)
 *   PATCH  /api/courses/:id   - edit a course          (admin only)
 *   DELETE /api/courses/:id   - remove a course        (admin only)
 *
 * Reads support `?department=` and `?level=` filters so a portal can fetch its
 * own slice. Writes go through the Admin SDK (which bypasses firestore.rules),
 * so the shared catalog stays the single source of truth for every portal.
 */

const express = require("express");
const { requireAuth, requireRole } = require("../middleware/auth");
const { ApiError } = require("../middleware/errors");
const { ROLES } = require("../config");
const { listCourses, createCourse, updateCourse, deleteCourse } = require("../services/courseRepo");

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

router.post("/api/courses", requireRole(ROLES.ADMIN), async (req, res, next) => {
  try {
    const body = req.body || {};
    if (!String(body.code || "").trim() || !String(body.name || "").trim() || !String(body.lecturer || "").trim()) {
      throw ApiError.validation("Course code, name and lecturer are required.");
    }
    const course = await createCourse(body);
    res.status(201).json({ course });
  } catch (error) {
    // Firestore `create()` reports code 6 (ALREADY_EXISTS) for a duplicate id.
    if (error && error.code === 6) return next(ApiError.conflict("A course with this code already exists."));
    return next(error);
  }
});

router.patch("/api/courses/:id", requireRole(ROLES.ADMIN), async (req, res, next) => {
  try {
    const course = await updateCourse(req.params.id, req.body || {});
    if (!course) throw ApiError.notFound("Course not found.");
    res.status(200).json({ course });
  } catch (error) {
    next(error);
  }
});

router.delete("/api/courses/:id", requireRole(ROLES.ADMIN), async (req, res, next) => {
  try {
    const removed = await deleteCourse(req.params.id);
    if (!removed) throw ApiError.notFound("Course not found.");
    res.status(200).json({ deleted: true, id: req.params.id });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
