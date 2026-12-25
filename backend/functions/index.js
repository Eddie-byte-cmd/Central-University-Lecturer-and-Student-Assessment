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
const { app } = require("./src/app");
const { REGION } = require("./src/config");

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
