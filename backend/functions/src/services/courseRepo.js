"use strict";

/**
 * Course catalog access. Courses are seeded from the frozen `data.js` fixtures
 * (see functions/src/data/courses.js) and are the single source of truth for
 * course name/code/lecturer/level. Client-sent versions of those fields are
 * always ignored on write.
 */

const { FieldValue } = require("firebase-admin/firestore");
const { db } = require("../firebase");

// Display fields an administrator may edit from the catalog UI. Server-managed
// counters (reviews, ratingSum) are never accepted from the client.
const EDITABLE_FIELDS = ["code", "name", "lecturer", "department", "level", "room", "time", "day", "color", "status", "faculty"];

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

/** Stable document id for a course: derived from its code when not supplied. */
function courseIdFor(payload = {}) {
  const fromCode = String(payload.code || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
  return fromCode || String(payload.id || "").trim();
}

/** Whitelists the editable fields and derives the lecturer initials. */
function editableFields(payload = {}) {
  const fields = {};
  EDITABLE_FIELDS.forEach((key) => {
    if (payload[key] !== undefined && payload[key] !== null) fields[key] = payload[key];
  });
  if (fields.code !== undefined) fields.code = String(fields.code).trim().toUpperCase();
  if (fields.level !== undefined) fields.level = Number(fields.level) || 0;
  if (payload.initials) fields.initials = String(payload.initials);
  else if (fields.lecturer) {
    fields.initials = String(fields.lecturer).split(/\s+/).filter(Boolean).slice(-2).map((part) => part[0]).join("").toUpperCase();
  }
  return fields;
}

/** Creates a course. Fails if its id (derived from the code) already exists. */
async function createCourse(payload = {}) {
  const fields = editableFields(payload);
  const ref = db.collection("courses").doc(courseIdFor({ ...payload, ...fields }));
  await ref.create({
    ...fields,
    color: fields.color || "mint",
    status: fields.status || "Needs your voice",
    rating: Number(payload.rating) || 0,
    reviews: Number(payload.reviews) || 0,
    ratingSum: Number(payload.ratingSum) || 0,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp()
  });
  const snapshot = await ref.get();
  return toCourse(snapshot.id, snapshot.data());
}

/** Applies an administrator edit. Returns the updated course, or null if absent. */
async function updateCourse(courseId, patch = {}) {
  if (!courseId) return null;
  const ref = db.collection("courses").doc(String(courseId));
  const snapshot = await ref.get();
  if (!snapshot.exists) return null;
  const fields = editableFields(patch);
  await ref.set({ ...fields, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  const updated = await ref.get();
  return toCourse(updated.id, updated.data());
}

/** Removes a course. Returns false when it was already absent. */
async function deleteCourse(courseId) {
  if (!courseId) return false;
  const ref = db.collection("courses").doc(String(courseId));
  const snapshot = await ref.get();
  if (!snapshot.exists) return false;
  await ref.delete();
  return true;
}

module.exports = { getCourse, listCourses, toCourse, createCourse, updateCourse, deleteCourse };
