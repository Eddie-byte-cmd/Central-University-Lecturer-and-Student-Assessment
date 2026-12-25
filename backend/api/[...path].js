"use strict";

/**
 * Vercel Serverless Function entry point for the backend.
 *
 * The `backend` folder is deployed as its own Vercel project. Vercel forwards
 * every /api/** request here with the original URL intact, so the Express app in
 * functions/src/app.js serves the same routes it does behind Firebase Hosting.
 * vercel.json additionally rewrites the frozen client's POST /evaluations to
 * /api/evaluations; app.js mounts that router at both base paths.
 */

const { app } = require("../functions/src/app");

module.exports = app;
