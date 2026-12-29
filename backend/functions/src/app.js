"use strict";

/**
 * Express application mounted by the `api` Cloud Function.
 *
 * Routes:
 *   GET  /api/health
 *   POST /evaluations              <- frozen browser contract (api.js)
 *   POST /api/auth/register
 *   POST /api/auth/login
 *   POST /api/auth/refresh
 *   GET  /api/auth/me
 *   GET  /api/courses
 *   POST /api/courses              <- admin only
 *   PATCH/DELETE /api/courses/:id  <- admin only
 *   POST /api/surveys
 *   GET  /api/analytics/summary
 *   GET  /api/analytics/reviews
 *   GET  /api/analytics/history
 *   GET  /api/analytics/my-feedback   <- lecturer only
 *   GET  /api/admin/users             <- admin only (lecturer approval queue)
 *   PATCH /api/admin/users/:uid/approval <- admin only
 */

const express = require("express");
const { optionalAuth } = require("./middleware/auth");
const { notFoundHandler, errorHandler } = require("./middleware/errors");

const healthRouter = require("./routes/health");
const evaluationsRouter = require("./routes/evaluations");
const authRouter = require("./routes/auth");
const coursesRouter = require("./routes/courses");
const surveysRouter = require("./routes/surveys");
const analyticsRouter = require("./routes/analytics");
const adminRouter = require("./routes/admin");

const app = express();
app.disable("x-powered-by");

app.use(express.json({ limit: "96kb" }));
app.use(optionalAuth);

app.use(healthRouter);
app.use(evaluationsRouter);
// The frozen client posts to `${CU_API_BASE_URL}/evaluations`. When the API runs
// as a Vercel Serverless Function every request enters through /api/**, so
// vercel.json rewrites /evaluations to /api/evaluations and the router is
// mounted at both base paths.
app.use("/api", evaluationsRouter);
app.use(authRouter);
app.use(coursesRouter);
app.use(surveysRouter);
app.use(analyticsRouter);
app.use(adminRouter);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = { app };
