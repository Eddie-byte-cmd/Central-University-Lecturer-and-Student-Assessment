"use strict";

/**
 * POST /evaluations  - the endpoint the frozen browser adapter calls.
 *
 * Contract with api.js:
 *   - request body is the evaluation object from submitEvaluation()
 *   - header `Idempotency-Key: <review.id>`
 *   - any 2xx response MUST contain a JSON body (api.js always calls .json())
 *
 * A duplicate submission returns 200 (not 4xx) so the offline client marks its
 * queued record as synced instead of retrying forever. The `duplicate` flag
 * lets a future client tell replays apart.
 */

const express = require("express");
const { ApiError } = require("../middleware/errors");
const { validateEvaluation } = require("../services/validation");
const { getCourse } = require("../services/courseRepo");
const { submitEvaluation } = require("../services/evaluationService");

const router = express.Router();

router.post("/evaluations", async (req, res, next) => {
  try {
    const parsed = validateEvaluation(req.body);
    if (!parsed.ok) {
      throw ApiError.validation("The evaluation payload failed validation.", parsed.errors);
    }

    const course = await getCourse(parsed.value.courseId);
    if (!course) {
      throw ApiError.validation("Unknown courseId.", [
        { field: "courseId", code: "UNKNOWN_COURSE", message: "No course matches the supplied courseId." }
      ]);
    }

    const headerKey = req.get("idempotency-key");
    const idempotencyKey = String(headerKey || parsed.value.id || "").trim() || null;

    const response = await submitEvaluation({
      value: parsed.value,
      course,
      idempotencyKey,
      uid: req.user ? req.user.uid : null
    });

    res.status(200).json(response);
  } catch (error) {
    next(error);
  }
});

module.exports = router;
