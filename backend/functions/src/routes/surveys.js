"use strict";

/**
 * POST /api/surveys  - baseline survey response.
 *
 * Accepts the { id, createdAt, answers } object the browser builds in
 * app.js showSurveyPart(). Storage keeps the raw answers plus, when the caller
 * is signed in, a one-way respondent hash - never a raw identity.
 */

const express = require("express");
const { FieldValue } = require("firebase-admin/firestore");
const { db } = require("../firebase");
const { ApiError } = require("../middleware/errors");
const { validateSurvey } = require("../services/validation");
const { sha256Hex } = require("../services/ids");
const { RECEIPT_SALT } = require("../config");

const router = express.Router();

router.post("/api/surveys", async (req, res, next) => {
  try {
    const parsed = validateSurvey(req.body);
    if (!parsed.ok) throw ApiError.validation("Survey payload failed validation.", parsed.errors);

    const ref = db.collection("surveys").doc();
    await ref.set({
      id: ref.id,
      clientId: parsed.value.id || null,
      answers: parsed.value.answers,
      respondentHash: req.user ? sha256Hex(`${req.user.uid}|${RECEIPT_SALT}`) : null,
      clientCreatedAt: parsed.value.createdAt || null,
      createdAt: FieldValue.serverTimestamp()
    });

    res.status(201).json({ accepted: true, id: ref.id });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
