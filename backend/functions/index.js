"use strict";

/**
 * Firebase Cloud Functions entry point.
 *
 * Everything is served by a single HTTPS function (`api`) which the Hosting
 * rewrites in firebase.json forward `/evaluations` and `/api/**` to. That keeps
 * `CU_API_BASE_URL` a single origin so the frozen `api.js` adapter, which posts
 * to `${CU_API_BASE_URL}/evaluations`, works unchanged.
 */

const { onRequest } = require("firebase-functions/v2/https");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const { app } = require("./src/app");
const { REGION, DIGEST_ENABLED, DIGEST_TIME_ZONE } = require("./src/config");
const { sendWeeklyDigest } = require("./src/services/digestService");

exports.api = onRequest(
  {
    region: REGION,
    cors: true,
    invoker: "public",
    timeoutSeconds: 30,
    maxInstances: 10
  },
  app
);

/**
 * Weekly feedback digest.
 *
 * Runs every Monday at 07:00 in the configured time zone (Africa/Accra by
 * default) and emails the month's KPIs plus courses needing attention to
 * DIGEST_RECIPIENTS. Disable by setting DIGEST_ENABLED=false.
 */
exports.weeklyDigest = onSchedule(
  {
    schedule: "every monday 07:00",
    timeZone: DIGEST_TIME_ZONE,
    region: REGION,
    timeoutSeconds: 120
  },
  async () => {
    if (!DIGEST_ENABLED) {
      console.log("Weekly digest skipped: DIGEST_ENABLED is false.");
      return;
    }
    const result = await sendWeeklyDigest();
    console.log("Weekly digest result:", result);
  }
);
