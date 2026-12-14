"use strict";

const express = require("express");
const { REGION, SCHOOL_EMAIL_DOMAIN, SEMESTERS } = require("../config");

const router = express.Router();

// Lightweight liveness probe used by hosting rollout checks and uptime monitors.
router.get("/api/health", (req, res) => {
  res.status(200).json({
    status: "ok",
    service: "central-university-evaluation-api",
    region: REGION,
    schoolEmailDomain: SCHOOL_EMAIL_DOMAIN,
    semesters: SEMESTERS.map((semester) => semester.name),
    time: new Date().toISOString()
  });
});

module.exports = router;
