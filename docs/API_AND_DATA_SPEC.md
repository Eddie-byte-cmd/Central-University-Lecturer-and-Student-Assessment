# API and Data Specification

**Observed contract, not a production API specification.** This document describes what the inspected browser code currently creates, stores, sends, or displays. No backend implementation or formal TypeScript/JSON Schema definitions were found.

## Existing frontend types and schemas

There are **no TypeScript types/interfaces, JSDoc model declarations, or JSON Schema files** in the inspected project. The shapes below are inferred only from the object literals and property accesses in `data.js`, `app.js`, `api.js`, and `storage.js`.

### Course object

`courses` is an array of course literals in `data.js`. Each currently has:

| Field | Observed value type / use |
|---|---|
| `id` | string; local course key |
| `code` | string; e.g. `IT 302`, `CS 301`, `CE 302` |
| `name` | string |
| `lecturer` | string |
| `initials` | string |
| `faculty` | string; currently `School of Engineering and Technology` |
| `department` | string; `Information Technology`, `Computer Science`, or `Civil Engineering` |
| `level` | number; currently 300 or 400 |
| `room` | string |
| `time` | string |
| `day` | string |
| `rating` | number |
| `reviews` | number |
| `color` | string used as a CSS class |
| `status` | string; the student view compares against `Evaluated` |

Course list is currently an in-memory static sample. No course API request exists.

### Initial review object

`initialReviews` in `data.js` is an array of objects with these fields:

`id` (string), `type` (`student` or `lecturer`), `courseId` (string), `course` (string), `courseCode` (string), `lecturer` (string), `level` (number), `date` (date-like `YYYY-MM-DD` string), `rating` (number), `answers` (object of questionnaire key to number), `tags` (array of strings), `suggestion` (string), and `synced` (boolean).

Sample review records currently reference course IDs/codes such as `com312`, `bus304`, `ict326`, `eco318`, and `com418`, while the current `courses` array contains IT/CS/CE course IDs. This mismatch is present in the code and should be reconciled in a backend/sample-data decision; the intended mapping is **[UNVERIFIED - CONFIRM MANUALLY]**.

### Questionnaire definitions and submitted evaluation

`questions` and `classQuestions` in `data.js` are arrays of `{ key: string, label: string, icon: string }`.

Student keys and labels:

- `clarity`: “The lecturer explains concepts clearly”
- `pace`: “The pace of the lecture felt right”
- `engagement`: “I felt engaged throughout the session”
- `materials`: “The learning materials were helpful”

Lecturer-to-class keys and labels:

- `prepared`: “The class came prepared for the session”
- `punctual`: “Students arrived and participated on time”
- `grasp`: “The class demonstrated understanding”
- `participated`: “Students contributed to class discussion”

The `evaluationModal()` generates four required select ratings (1–5) and a required hidden overall `rating` (1–5). `suggestion` is optional, trimmed text with `maxlength=400`; selected quick tags are collected into `tags`. The locally persisted and API-submitted evaluation object is constructed in `submitEvaluation()`:

```json
{
  "id": "local-<crypto.randomUUID()>",
  "type": "student | lecturer",
  "courseId": "string",
  "course": "string",
  "courseCode": "string",
  "lecturer": "string",
  "level": 300,
  "date": "YYYY-MM-DD",
  "rating": 1,
  "answers": {
    "clarity": 1,
    "pace": 1,
    "engagement": 1,
    "materials": 1
  },
  "tags": ["#Pace"],
  "suggestion": "string",
  "synced": false
}
```

The `answers` keys depend on `type`; the example shows the student shape. Values for answers and rating are numbers from 1 through 5. The browser does not add a student email/name field to this evaluation object. `synced` is included in the POST JSON as currently written.

### Local duplicate-prevention receipt

`makeReceipt(studentId, sessionId, salt)` hashes the UTF-8 bytes of the direct concatenation `${studentId}${sessionId}${salt}` with SHA-256 and returns lowercase hexadecimal. `sessionId` is constructed as `${course.id}:${UTC-date}:${type}`. The student email is passed as `studentId`; a random UUID salt is stored in the `ledger` object store under the key `"salt"`. A separate ledger record is `{ receipt, createdAt }`. The evaluation record has no receipt field.

This is a local-browser duplicate check only. Server-side handling, the semantics of session identity, resistance to multi-device duplication, secret/salt custody, retention, and production anonymity are **[UNVERIFIED - CONFIRM MANUALLY]**.

### Survey response object

Part 1 fields: `current` (`Paper forms`, `Online form`, or `Not sure`), `ease` (range value string `"1"`–`"5"`), and `need` (free text).

Part 2 fields: `offline` (`Not important`, `A little`, `Somewhat`, `Important`, or `Very important`), `access` (`QR code`, `Short PIN`, `Either option`, or `Neither`), and `timing` (`During the lecture`, `Right after class`, `Any time this week`, or `At semester end`).

Part 3 fields: `weekly` (`Yes`, `No`, or `Not sure`), `trust` (zero or more selected strings from `Anonymity`, `Weekly summaries`, `Access`), and `needs` (free text). The form handler accumulates answers into an object. Repeated FormData keys are converted to arrays. On completion, it stores `{ id: crypto.randomUUID(), createdAt: ISO timestamp, answers }` in IndexedDB. No survey API call exists.

### Persistent user object

`localStorage["cu-user"]` is parsed as an object when the app initializes. `setUser()` writes:

```json
{
  "name": "string",
  "role": "Student | Lecturer | Admin",
  "email": "string",
  "department": "string"
}
```

The student login form collects the fixed school `School of Engineering and Technology` and a department, but `setUser()` persists only the department (not a `school` field). Lecturer/admin login stores an empty department. Login/signup is client-side demo logic: the form validates a `@central.edu.gh` suffix and required fields; it does not call an authentication API or verify passwords/accounts.

## Existing API/service calls

Only one network API call is present:

| Method and path | Caller | Body / headers | Observed response behavior |
|---|---|---|---|
| `POST ${CU_API_BASE_URL}/evaluations` | `api.js` `submitEvaluation(review)`, invoked by online queue sync | JSON evaluation object; headers `Content-Type: application/json`, `Idempotency-Key: review.id` | If `response.ok` is false, throws `Evaluation sync failed with HTTP <status>.`; otherwise calls `response.json()` and returns `{ accepted: true, demo: false, ...parsedJson }`. Caller only checks `result.demo`. |

`CU_API_BASE_URL` is read from `globalThis.CU_API_BASE_URL` when `api.js` is imported. If it is falsy, the adapter waits 180 ms and returns `{ accepted: true, demo: true, id: review.id }`; no HTTP request is made. There is no `.env` loading or environment-variable parser. Deployment/build injection of this global is **[UNVERIFIED - CONFIRM MANUALLY]**.

No login, signup, courses, dashboard, history, reporting, or survey HTTP calls exist in the inspected code. Auth/session and sample analytics are local/demo behavior.

## Persistence and offline behavior

| Store | Name/key | Observed contents |
|---|---|---|
| `localStorage` | `cu-user` | JSON user object; role/session state survives reloads. No logout/removal flow was found. |
| `sessionStorage` | None found | — |
| IndexedDB database | `central-evaluation`, version `2` | Created lazily in `storage.js`. |
| IndexedDB object store | `reviews`, keyPath `id` | Locally saved review objects and their `synced` flag. |
| IndexedDB object store | `ledger`, keyPath `receipt` | SHA-256 receipt and creation time; a reserved `"salt"` key stores a UUID salt. |
| IndexedDB object store | `surveys`, keyPath `id` | Local survey objects. |
| Cache Storage | `central-evaluation-v9` | App shell paths: `./`, `./index.html`, `./styles.css`, `./app.js`, `./api.js`, `./data.js`, `./storage.js`, `./manifest.webmanifest`, `./icons/icon.svg`, `./Images/PROJECT-LOGO.png`. Service-worker activation deletes other cache names. |

The service worker handles same-origin GET requests. Navigation requests are network-first with cached `./index.html` fallback. Other same-origin GET assets are cache-first, then fetched and cached when successful. The Background Sync tag `sync-evaluations` only notifies controlled/open clients with `{ type: "SYNC_EVALUATIONS" }`; the page then calls the API adapter. The page also retries on `online` and when visibility changes to visible.

Offline evaluation submission saves locally first and sets `synced: false`. A server/demo adapter success marks the object synced and updates IndexedDB. Sync errors are logged; the review remains queued. The visible “Saved Offline” notice only counts unsynced reviews in the student view. Third-party Google Fonts are not part of the service worker's same-origin app-shell cache.

## HTTP error objectives and failure modes

### What the current frontend actually expects

- **No specific HTTP status code is special-cased.** Every `response.ok` status (the browser's 2xx range) is treated as success; every non-2xx response becomes a generic thrown error containing only the numeric status.
- **No JSON error response shape is read or displayed.** Error response bodies are ignored.
- On a 2xx response the code always calls `response.json()`. A non-JSON success response (including a bodyless `204 No Content`) rejects parsing and causes sync to log an error; the review remains unsynced.
- The UI does not read a success response field. The `demo` property is the only returned field checked by the sync caller.
- HTTP/network/JSON errors are caught in `syncQueuedReviews()`, logged with `console.error`, and the local record remains pending. The sync routine does not surface a per-request error toast.
- The local evaluation-save `try/catch` reports a generic “could not be saved” toast. IndexedDB initialization/read failures are logged and initial mock reviews still render.
- Local email validation accepts only an address ending in `@central.edu.gh` (case-insensitive). Invalid email gets a toast. Student department is required by the form and explicitly checked. Password is required with browser `minlength=4`; the value is not sent to a server or persisted.
- No HTTP authentication/authorization or server validation failure handling currently exists in the frontend.

### Backend error objectives (proposal, not an existing contract)

The following status codes and JSON shape are **[UNVERIFIED - CONFIRM MANUALLY]** recommendations for a new backend contract; the current frontend does not consume them. Confirm them with the project owner before implementation.

| Status | Proposed use | Proposed JSON shape |
|---|---|---|
| `400 Bad Request` | Malformed JSON or structurally invalid request | `{"error":{"code":"BAD_REQUEST","message":"...","details":[]}}` |
| `401 Unauthorized` | Missing/expired/invalid authentication | `{"error":{"code":"UNAUTHENTICATED","message":"..."}}` |
| `403 Forbidden` | Authenticated role cannot perform the operation | `{"error":{"code":"FORBIDDEN","message":"..."}}` |
| `409 Conflict` | Duplicate submission/idempotency conflict | `{"error":{"code":"DUPLICATE_SUBMISSION","message":"..."}}` |
| `422 Unprocessable Content` | Field/domain validation failure | `{"error":{"code":"VALIDATION_FAILED","message":"...","details":[{"field":"...","code":"..."}]}}` |
| `429 Too Many Requests` | Rate limit | `{"error":{"code":"RATE_LIMITED","message":"..."}}` |
| `500 Internal Server Error` | Unexpected backend failure | `{"error":{"code":"INTERNAL_ERROR","message":"..."}}` |
| `503 Service Unavailable` | Temporary service unavailability | `{"error":{"code":"UNAVAILABLE","message":"..."}}` |

Because the current adapter does not parse error bodies or recognize statuses, any extra UI messaging/retry behavior for these cases would require approval and a frontend change, which is prohibited by the current freeze.

### Required edge cases to test

1. API base unset: demo path returns `demo: true`; no network call occurs.
2. API base set: correct URL normalization, JSON content type, request body, and `Idempotency-Key` are sent.
3. Any non-2xx response: record remains local and unsynced; verify repeated retries do not lose it.
4. 2xx with valid JSON, 2xx with malformed JSON, and `204` with no body: only valid JSON currently completes sync.
5. Network loss before local save, after local save, and during sync; online and visibility retry paths.
6. Duplicate receipt for the same student/course/UTC-date/type; different course, type, or UTC date; multiple devices; cleared storage; concurrent submit attempts.
7. IndexedDB unavailable, blocked upgrade, quota/full disk, transaction abort, and browser-private-mode behavior.
8. Malformed/unknown persisted `cu-user`; role switching; student without department; demo/admin access boundary.
9. Questionnaire missing/out-of-range values and overlong suggestion (browser validation); unexpected course IDs.
10. Survey part navigation, required radio groups, multi-select `trust`, local persistence failure, and duplicate survey submission.
11. Stale review fixtures whose course IDs are absent from current courses; empty results and semester boundaries.

Backend validation rules, production identity semantics, privacy/retention policy, server database engine, CORS, token/session strategy, and deployment environment are **[UNVERIFIED - CONFIRM MANUALLY]**.
