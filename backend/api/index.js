"use strict";

/**
 * Vercel Serverless Function entry point for the backend.
 *
 * Outside Next.js, Vercel compiles a file named `api/[...path].js` into a
 * single-segment route (`^/api/([^/]+)$`), so nested paths such as
 * `/api/auth/login` never reach Express and fall through to Vercel's own 404.
 *
 * Instead this single `api/index.js` function handles the whole API and
 * vercel.json rewrites every `/api/**` (and `/evaluations`) request here.
 * Vercel preserves the original request URL, so the Express app in
 * functions/src/app.js routes exactly as it does behind Firebase Hosting.
 */

const { app } = require("../functions/src/app");

module.exports = app;
