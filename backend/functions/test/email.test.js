"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { renderSignInEmail, isConfigured } = require("../src/services/emailService");

test("renderSignInEmail includes the account, a sign-in acknowledgement and the timestamp", () => {
  const when = new Date("2026-11-20T09:30:00Z");
  const message = renderSignInEmail({ name: "Ama Mensah", email: "ama.mensah@central.edu.gh", when });

  assert.equal(message.subject, "Sign-in confirmation · CU Lecture Evaluation");
  assert.match(message.text, /Ama Mensah/);
  assert.match(message.text, /ama\.mensah@central\.edu\.gh/);
  assert.match(message.text, new RegExp(when.toUTCString().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.match(message.html, /ama\.mensah@central\.edu\.gh/);
});

test("renderSignInEmail greets anonymously and escapes HTML in the name", () => {
  const message = renderSignInEmail({ email: "x@central.edu.gh", when: new Date("2026-11-20T00:00:00Z") });
  assert.match(message.text, /Hello there,/);
  assert.equal(message.html.includes("Hello there,"), true);

  const escaped = renderSignInEmail({ name: "<script>alert(1)</script>", email: "x@central.edu.gh" });
  assert.equal(escaped.html.includes("<script>alert(1)</script>"), false);
  assert.ok(escaped.html.includes("&lt;script&gt;"));
});

test("isConfigured reports false until SMTP credentials are supplied", () => {
  // The test environment ships without SMTP_USER / SMTP_PASS.
  assert.equal(isConfigured(), false);
});
