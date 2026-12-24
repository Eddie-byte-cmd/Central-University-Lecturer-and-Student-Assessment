"use strict";

/**
 * Course catalog access. Courses are seeded from the frozen `data.js` fixtures
 * (see functions/src/data/courses.js) and are the single source of truth for
 * course name/code/lecturer/level. Client-sent versions of those fields are
 * always ignored on write.
 */

const { db } = require("../firebase");

/** Normalises a stored course document into the shape the client expects. */
function toCourse(id, data = {}) {
  const reviews = Number(data.reviews) || 0;
  const ratingSum = Number(data.ratingSum) || 0;
  const computed = reviews > 0 ? Math.round((ratingSum / reviews) * 10) / 10 : Number(data.rating) || 0;
  return {
    id,
    code: data.code || "",
    name: data.name || "",
    lecturer: data.lecturer || "",
    initials: data.initials || "",
    faculty: data.faculty || "",
    department: data.department || "",
    level: Number(data.level) || 0,
    room: data.room || "",
    time: data.time || "",
    day: data.day || "",
    color: data.color || "mint",
    rating: computed,
    reviews,
    status: data.status || "Needs your voice"
  };
}

async function getCourse(courseId) {
  if (!courseId) return null;
  const snapshot = await db.collection("courses").doc(String(courseId)).get();
  if (!snapshot.exists) return null;
  return toCourse(snapshot.id, snapshot.data());
}

async function listCourses({ department, level } = {}) {
  let query = db.collection("courses");
  if (department) query = query.where("department", "==", department);
  if (level) query = query.where("level", "==", Number(level));
  const snapshot = await query.get();
  return snapshot.docs
    .map((doc) => toCourse(doc.id, doc.data()))
    .sort((a, b) => String(a.code).localeCompare(String(b.code)));
}

module.exports = { getCourse, listCourses, toCourse };
