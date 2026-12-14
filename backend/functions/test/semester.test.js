"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { semesterForDate, semesterRange } = require("../src/services/semester");

test("maps dates inside configured semester ranges", () => {
  assert.equal(semesterForDate("2026-11-18"), "2026-27 · Semester 1");
  assert.equal(semesterForDate("2026-03-01"), "2025-26 · Semester 2");
  assert.equal(semesterForDate("2025-09-10"), "2025-26 · Semester 1");
});

test("derives an academic-year label outside configured ranges", () => {
  assert.equal(semesterForDate("2027-09-01"), "2027-28 · Semester 1");
  assert.equal(semesterForDate("2028-02-01"), "2027-28 · Semester 2");
});

test("exposes inclusive range bounds for known semesters", () => {
  assert.deepEqual(semesterRange("2026-27 · Semester 1"), { name: "2026-27 · Semester 1", start: "2026-08-01", end: "2027-01-31" });
  assert.equal(semesterRange("2099-00 · Semester 1"), null);
});
