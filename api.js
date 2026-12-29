// Browser API client for the Central University evaluation backend.
//
// The base URL is injected by index.html as `globalThis.CU_API_BASE_URL`. When
// it is absent the app runs in local-only demo mode: authentication is faked and
// evaluation sync reports `demo: true`, exactly as the original adapter did.
//
// Session tokens (Firebase ID/refresh tokens) live in localStorage and are
// attached as `Authorization: Bearer <idToken>`; the client transparently
// refreshes an expired ID token once before surfacing a 401.

const apiBase = globalThis.CU_API_BASE_URL;

// Each portal page sets `globalThis.CU_PORTAL` ("student" / "lecturer" /
// "admin") before its module scripts run, so every portal keeps its OWN
// session. Without the namespace all portals share one localStorage entry on
// the same origin, so signing into the admin portal also signed the visitor
// into the student portal (and vice versa). When the flag is absent we fall
// back to a single "app" namespace.
const PORTAL = String(globalThis.CU_PORTAL || "app").toLowerCase().replace(/[^a-z0-9-]/g, "") || "app";
const TOKEN_KEY = `cu-${PORTAL}-token`;
const REFRESH_KEY = `cu-${PORTAL}-refresh`;
const USER_KEY = `cu-${PORTAL}-user`;

/** localStorage key holding this portal's cached profile. */
export function userKey() {
  return USER_KEY;
}

export class ApiError extends Error {
  constructor(message, { status = 0, code = "ERROR", details = [], offline = false } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
    // `offline` marks a transport failure (unreachable server), not a rejection.
    this.offline = offline;
  }
}

/** True when a backend base URL has been injected. */
export function hasBackend() {
  return Boolean(apiBase);
}

function readStorage(key) {
  try {
    return localStorage.getItem(key);
  } catch (error) {
    return null;
  }
}

export function getToken() {
  return readStorage(TOKEN_KEY);
}

export function getRefreshToken() {
  return readStorage(REFRESH_KEY);
}

export function setSession(session) {
  if (!session) return;
  try {
    if (session.idToken) localStorage.setItem(TOKEN_KEY, session.idToken);
    if (session.refreshToken) localStorage.setItem(REFRESH_KEY, session.refreshToken);
  } catch (error) {
    console.warn("Could not persist the session token.", error);
  }
}

export function clearSession() {
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(REFRESH_KEY);
  } catch (error) {
    console.warn("Could not clear the session token.", error);
  }
}

function baseUrl() {
  return String(apiBase).replace(/\/$/, "");
}

function buildQuery(params = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") query.set(key, String(value));
  });
  const text = query.toString();
  return text ? `?${text}` : "";
}

async function request(path, options = {}) {
  const { method = "GET", body, auth = true, retry = true, idempotencyKey } = options;

  if (!apiBase) {
    throw new ApiError("The backend is not configured.", { code: "NO_BACKEND", offline: true });
  }

  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;
  if (auth && getToken()) headers.Authorization = `Bearer ${getToken()}`;

  let response;
  try {
    response = await fetch(`${baseUrl()}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body)
    });
  } catch (error) {
    throw new ApiError("Unable to reach the server. Check your connection.", { code: "OFFLINE", offline: true });
  }

  // One transparent refresh attempt when the ID token has expired.
  if (response.status === 401 && auth && retry && getRefreshToken()) {
    const refreshed = await refreshSession();
    if (refreshed) return request(path, { ...options, retry: false });
  }

  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    const error = (payload && payload.error) || {};
    throw new ApiError(error.message || `Request failed with HTTP ${response.status}.`, {
      status: response.status,
      code: error.code || "HTTP_ERROR",
      details: error.details || []
    });
  }

  return payload;
}

// --- Authentication --------------------------------------------------------

export function register(payload) {
  return request("/api/auth/register", { method: "POST", body: payload, auth: false });
}

export function login(email, password) {
  return request("/api/auth/login", { method: "POST", body: { email, password }, auth: false });
}

// Requests a password-reset email for the given address. The server replies
// identically whether or not the account exists, so callers always show the
// same confirmation.
export function requestPasswordReset(email) {
  return request("/api/auth/forgot-password", { method: "POST", body: { email }, auth: false });
}

export async function refreshSession() {
  const refreshToken = getRefreshToken();
  if (!refreshToken) return false;
  try {
    const session = await request("/api/auth/refresh", {
      method: "POST",
      body: { refreshToken },
      auth: false,
      retry: false
    });
    setSession(session);
    return true;
  } catch (error) {
    clearSession();
    return false;
  }
}

export function me() {
  return request("/api/auth/me");
}

// Updates the signed-in user's editable profile fields (name, and for students
// department/level). Resolves with the saved profile.
export function updateProfile(payload) {
  return request("/api/auth/profile", { method: "PATCH", body: payload });
}

// Changes the signed-in user's password after the server re-verifies the
// current one.
export function changePassword(currentPassword, newPassword) {
  return request("/api/auth/password", { method: "POST", body: { currentPassword, newPassword } });
}

export function logout() {
  clearSession();
}

// --- Catalog, surveys and analytics ---------------------------------------

export function getCourses(params = {}) {
  return request(`/api/courses${buildQuery({ department: params.department, level: params.level })}`);
}

// Catalog writes are administrator-only; the server rejects other roles.
export function createCourse(course) {
  return request("/api/courses", { method: "POST", body: course });
}

export function updateCourse(courseId, patch) {
  return request(`/api/courses/${encodeURIComponent(courseId)}`, { method: "PATCH", body: patch });
}

export function deleteCourse(courseId) {
  return request(`/api/courses/${encodeURIComponent(courseId)}`, { method: "DELETE" });
}

// --- Administration --------------------------------------------------------

// Lists accounts for the faculty approval queue. `role` and `status` are
// optional filters, e.g. `{ role: "Lecturer", status: "pending" }`.
export function listAdminUsers(params = {}) {
  return request(`/api/admin/users${buildQuery({ role: params.role, status: params.status })}`);
}

// Approves or rejects a lecturer account. `status` is "approved" | "rejected"
// (or "pending" to put an account back in the queue).
export function setUserApproval(uid, status) {
  return request(`/api/admin/users/${encodeURIComponent(uid)}/approval`, {
    method: "PATCH",
    body: { status }
  });
}

export function submitSurvey(survey) {
  return request("/api/surveys", { method: "POST", body: survey });
}

export function getAnalyticsSummary(params = {}) {
  return request(`/api/analytics/summary${buildQuery({ semester: params.semester })}`);
}

export function getAnalyticsReviews(params = {}) {
  return request(
    `/api/analytics/reviews${buildQuery({
      semester: params.semester,
      type: params.type,
      level: params.level,
      search: params.search,
      limit: params.limit
    })}`
  );
}

export function getAnalyticsHistory(params = {}) {
  return request(`/api/analytics/history${buildQuery({ months: params.months })}`);
}

// --- Evaluations -----------------------------------------------------------

/**
 * Submits an evaluation. Preserves the original adapter contract:
 *  - offline/demo mode resolves `{ accepted:true, demo:true, id }`
 *  - a 2xx response body is spread into the result with `demo:false`
 *  - non-2xx responses throw (the caller keeps the record queued)
 */
export async function submitEvaluation(review) {
  if (!apiBase) {
    await new Promise(resolve => window.setTimeout(resolve, 180));
    return { accepted: true, demo: true, id: review.id };
  }

  const data = await request("/evaluations", {
    method: "POST",
    body: review,
    idempotencyKey: review.id
  });
  return { accepted: true, demo: false, ...(data || {}) };
}
