"use strict";

/**
 * Vercel Serverless Function entry point for the Express API.
 *
 * Vercel forwards every /api/** request here with the original URL intact, so
 * the app built in backend/functions/src/app.js serves the same routes it does
 * behind Firebase Hosting. vercel.json additionally rewrites the frozen client's
 * POST /evaluations to /api/evaluations; app.js mounts that router at both base
 * paths.
 */

const { app } = require("../backend/functions/src/app");

module.exports = app;
