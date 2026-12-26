"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { buildLecturerFeedback, matchesLecturer } = require("../src/services/lecturerFeedback");

test("matches a lecturer name regardless of honourifics and spacing", () => {
  assert.equal(matchesLecturer("Mr. Emmanuel Kyei", "Emmanuel Kyei"), true);
  assert.equal(matchesLecturer("Dr.  Nana   Baah Gyan", "Nana Baah Gyan"), true);
  assert.equal(matchesLecturer("Mr. Prince Modey", "Dr. Prince Modey"), true);
});

test("does not match a different lecturer", () => {
  assert.equal(matchesLecturer("Mr. Emmanuel Kyei", "Frederick Gardiner"), false);
  assert.equal(matchesLecturer("", "Emmanuel Kyei"), false);
  assert.equal(matchesLecturer("Emmanuel Kyei", ""), false);
});

test("aggregates only the signed-in lecturer's anonymous feedback", () => {
  const rows = [
    { type: "student", courseId: "comp301", courseCode: "COMP301", course: "Data Structure & Algorithm", lecturer: "Mr. Emmanuel Kyei", rating: 5, tags: ["#Clarity", "#Examples"], suggestion: "Great pace.", date: "2026-11-18" },
    { type: "student", courseId: "comp301", courseCode: "COMP301", course: "Data Structure & Algorithm", lecturer: "Mr. Emmanuel Kyei", rating: 2, tags: ["#Clarity"], suggestion: "More examples please.", date: "2026-11-20" },
    { type: "lecturer", courseId: "comp303", courseCode: "COMP303", course: "Operating System", lecturer: "Emmanuel Kyei", rating: 4, tags: [], suggestion: "", date: "2026-11-19" },
    { type: "student", courseId: "comp305", courseCode: "COMP305", course: "Artificial Intelligence", lecturer: "Dr. George K. Agordzo", rating: 1, tags: ["#Pace"], suggestion: "Too fast.", date: "2026-11-21" }
  ];

  const feedback = buildLecturerFeedback({ rows, lecturerName: "Emmanuel Kyei", semester: "2026-27 · Semester 1" });

  assert.equal(feedback.lecturer, "Emmanuel Kyei");
  assert.equal(feedback.semester, "2026-27 · Semester 1");
  assert.equal(feedback.totalReviews, 3);
  assert.equal(feedback.studentReviews, 2);
  assert.equal(feedback.lecturerReviews, 1);
  assert.equal(feedback.averageRating, 3.7);
  assert.equal(feedback.needsAttention, 1);

  // Courses are grouped and ordered by response volume.
  assert.deepEqual(feedback.courses.map((course) => course.courseCode), ["COMP301", "COMP303"]);
  assert.equal(feedback.courses[0].reviews, 2);
  assert.equal(feedback.courses[0].rating, 3.5);
  assert.equal(feedback.courses[1].rating, 4);

  // Tags are counted across matched rows and sorted by frequency.
  assert.deepEqual(feedback.tags, [{ tag: "#Clarity", count: 2 }, { tag: "#Examples", count: 1 }]);

  // Recent suggestions are newest-first and exclude empty ones.
  assert.deepEqual(feedback.recent.map((item) => item.date), ["2026-11-20", "2026-11-18"]);
});

test("returns an empty rollup when nothing matches", () => {
  const feedback = buildLecturerFeedback({ rows: [], lecturerName: "No One", semester: null });
  assert.equal(feedback.totalReviews, 0);
  assert.equal(feedback.averageRating, 0);
  assert.deepEqual(feedback.courses, []);
  assert.deepEqual(feedback.tags, []);
  assert.deepEqual(feedback.recent, []);
});
