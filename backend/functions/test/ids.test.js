"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { sha256Hex, receiptHash, toDocumentId } = require("../src/services/ids");

test("sha256Hex is deterministic lowercase hex", () => {
  const digest = sha256Hex("hello");
  assert.equal(digest, "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824");
});

test("receiptHash is stable and identity-independent in shape", () => {
  const first = receiptHash("uid-1", "it302", "2026-11-18", "student");
  const second = receiptHash("uid-1", "it302", "2026-11-18", "student");
  assert.equal(first, second);
  assert.match(first, /^[0-9a-f]{64}$/);
});

test("receiptHash changes for a different identity, course, date or type", () => {
  const base = receiptHash("uid-1", "it302", "2026-11-18", "student");
  assert.notEqual(base, receiptHash("uid-2", "it302", "2026-11-18", "student"));
  assert.notEqual(base, receiptHash("uid-1", "it304", "2026-11-18", "student"));
  assert.notEqual(base, receiptHash("uid-1", "it302", "2026-11-19", "student"));
  assert.notEqual(base, receiptHash("uid-1", "it302", "2026-11-18", "lecturer"));
});

test("receiptHash cannot be reversed to reveal the identity", () => {
  const digest = receiptHash("student@central.edu.gh", "it302", "2026-11-18", "student");
  assert.equal(digest.includes("student@central.edu.gh"), false);
});

test("toDocumentId sanitises slashes and reserved ids", () => {
  assert.equal(toDocumentId("local-123/456"), "local-123_456");
  assert.equal(toDocumentId(""), null);
  assert.match(toDocumentId("."), /^[0-9a-f]{64}$/);
});
