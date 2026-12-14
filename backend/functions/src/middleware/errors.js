"use strict";

/**
 * HTTP error contract.
 *
 * Shapes match the proposal in docs/API_AND_DATA_SPEC.md:
 *   { "error": { "code": "...", "message": "...", "details": [] } }
 *
 * Note: the frozen api.js only reads `response.ok`, so 2xx responses always
 * carry a JSON body and error bodies are additive information for future
 * clients. The one endpoint the frozen client calls (`POST /evaluations`)
 * therefore never returns a non-2xx status for a duplicate submission.
 */

class ApiError extends Error {
  constructor(status, code, message, details = []) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }

  static badRequest(message, details) {
    return new ApiError(400, "BAD_REQUEST", message, details);
  }

  static unauthenticated(message = "Authentication required.") {
    return new ApiError(401, "UNAUTHENTICATED", message);
  }

  static forbidden(message = "You do not have access to this resource.") {
    return new ApiError(403, "FORBIDDEN", message);
  }

  static notFound(message = "Resource not found.") {
    return new ApiError(404, "NOT_FOUND", message);
  }

  static conflict(message, details) {
    return new ApiError(409, "DUPLICATE_SUBMISSION", message, details);
  }

  static validation(message, details) {
    return new ApiError(422, "VALIDATION_FAILED", message, details);
  }

  static rateLimited(message = "Too many requests. Please try again later.") {
    return new ApiError(429, "RATE_LIMITED", message);
  }

  static internal(message = "An unexpected error occurred.") {
    return new ApiError(500, "INTERNAL_ERROR", message);
  }
}

function notFoundHandler(req, res) {
  res.status(404).json({ error: { code: "NOT_FOUND", message: `No route for ${req.method} ${req.path}.`, details: [] } });
}

function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);

  if (error instanceof ApiError) {
    return res.status(error.status).json({
      error: { code: error.code, message: error.message, details: error.details }
    });
  }

  // Zod errors surfaced outside the validation service.
  if (error && error.name === "ZodError") {
    return res.status(422).json({
      error: { code: "VALIDATION_FAILED", message: "Request failed validation.", details: [] }
    });
  }

  // Malformed JSON from express.json().
  if (error && error.type === "entity.parse.failed") {
    return res.status(400).json({
      error: { code: "BAD_REQUEST", message: "Request body is not valid JSON.", details: [] }
    });
  }

  console.error("Unhandled backend error:", error);
  return res.status(500).json({
    error: { code: "INTERNAL_ERROR", message: "An unexpected error occurred.", details: [] }
  });
}

module.exports = { ApiError, notFoundHandler, errorHandler };
