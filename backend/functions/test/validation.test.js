"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { validateEvaluation, validateSurvey } = require("../src/services/validation");

function studentPayload(overrides = {}) {
  return {
    id: "local-abc",
    type: "student",
    courseId: "it302",
    course: "Human Computer Interaction",
    courseCode: "IT 302",
    lecturer: "Mr. Michael Nartey",
    level: 300,
    date: "2026-11-18",
    rating: 5,
    answers: { clarity: 5, pace: 4, engagement: 5, materials: 4 },
    tags: ["#Examples"],
    suggestion: "Great lecture.",
    synced: false,
    ...overrides
  };
}

function lecturerPayload(overrides = {}) {
  return {
    id: "local-xyz",
    type: "lecturer",
    courseId: "cs301",
    date: "2026-11-18",
    rating: 4,
    answers: { prepared: 4, punctual: 5, grasp: 4, participated: 3 },
    tags: ["#Reinforcement"],
    suggestion: "",
    ...overrides
  };
}

test("accepts a valid student evaluation and strips untrusted fields", () => {
  const result = validateEvaluation(studentPayload());
  assert.equal(result.ok, true);
  assert.equal(result.value.courseId, "it302");
  assert.equal(result.value.rating, 5);
  assert.equal(result.value.course, undefined); // presentation fields stripped
  assert.deepEqual(Object.keys(result.value.answers).sort(), ["clarity", "engagement", "materials", "pace"]);
});

test("accepts a valid lecturer evaluation", () => {
  const result = validateEvaluation(lecturerPayload());
  assert.equal(result.ok, true);
  assert.equal(result.value.type, "lecturer");
});

test("rejects a missing questionnaire key", () => {
  const payload = studentPayload();
  delete payload.answers.pace;
  const result = validateEvaluation(payload);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((issue) => issue.code === "MISSING_KEYS"));
});

test("rejects an unexpected questionnaire key", () => {
  const result = validateEvaluation(studentPayload({ answers: { clarity: 5, pace: 4, engagement: 5, materials: 4, extra: 3 } }));
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((issue) => issue.code === "UNKNOWN_KEYS"));
});

test("rejects out-of-range rating", () => {
  const result = validateEvaluation(studentPayload({ rating: 6 }));
  assert.equal(result.ok, false);
});

test("rejects out-of-range answer values", () => {
  const result = validateEvaluation(studentPayload({ answers: { clarity: 0, pace: 4, engagement: 5, materials: 4 } }));
  assert.equal(result.ok, false);
});

test("rejects tags that are not offered for the type", () => {
  const result = validateEvaluation(studentPayload({ tags: ["#Reinforcement"] }));
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((issue) => issue.code === "INVALID_TAGS"));
});

test("rejects an overlong suggestion", () => {
  const result = validateEvaluation(studentPayload({ suggestion: "x".repeat(401) }));
  assert.equal(result.ok, false);
});

test("rejects a malformed date", () => {
  const result = validateEvaluation(studentPayload({ date: "18-11-2026" }));
  assert.equal(result.ok, false);
});

test("coerces numeric strings for rating and answers", () => {
  const result = validateEvaluation(studentPayload({ rating: "5", answers: { clarity: "5", pace: "4", engagement: "5", materials: "4" } }));
  assert.equal(result.ok, true);
  assert.equal(result.value.rating, 5);
  assert.equal(result.value.answers.clarity, 5);
});

test("survey validation accepts known fields and rejects unknown ones", () => {
  const good = validateSurvey({ id: "s1", answers: { current: "Online form", ease: "4", trust: ["Anonymity"] } });
  assert.equal(good.ok, true);

  const bad = validateSurvey({ answers: { current: "Online form", nonsense: "value" } });
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.some((issue) => issue.code === "UNKNOWN_KEYS"));
});

test("survey validation rejects an out-of-range ease value", () => {
  const result = validateSurvey({ answers: { ease: "9" } });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((issue) => issue.code === "OUT_OF_RANGE"));
});
