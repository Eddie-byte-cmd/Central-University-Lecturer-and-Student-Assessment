# System Architecture — Central University Lecture Evaluation

**Status:** describes the current implemented system (backend integrated with Firebase; frontend freeze lifted).
**Scope:** what the system is, how it is structured, how a request flows end to end, and the design decisions behind it.

---

## 1. What the system is

A responsive, offline-first Progressive Web App (PWA) that lets:

- **Students** evaluate their lectures anonymously (per-course questionnaire + overall star rating),
- **Lecturers** evaluate a class and view their own anonymous feedback, and
- **Faculty administrators** manage the course catalog, review analytics, and approve lecturer sign-ups,

plus a three-part **baseline survey** used to shape the tool itself.

The application is split into a **static browser shell** and an **Express API**, both deployed on Vercel and talking to a single hosted **Firebase** project (Firebase Authentication + Cloud Firestore).

---

## 2. High-level architecture

```
                         ┌─────────────────────────────────────────────┐
                         │            Browser (PWA shell)              │
                         │  index.html  ·  auth.js  ·  api.js          │
                         │  app.js (student)  ·  lecturer.js           │
                         │  admin.js / admin-entry.html (faculty)      │
                         │  storage.js (IndexedDB)  ·  sw.js (offline) │
                         └───────────────┬─────────────────────────────┘
                                         │  fetch()  Authorization: Bearer <idToken>
                                         │  Idempotency-Key: <review.id>
                                         ▼
                    ┌────────────────────────────────────────────────┐
                    │  Frontend origin  (Vercel static, outputDir ".")│
                    │  vercel.json rewrites:                          │
                    │    /api/:path*   →  https://cu-lsa-api.../api/* │
                    │    /evaluations  →  .../api/evaluations         │
                    └───────────────┬────────────────────────────────┘
                                    ▼
                    ┌────────────────────────────────────────────────┐
                    │  Backend API origin (Vercel Serverless)         │
                    │  backend/api/index.js  →  functions/src/app.js  │
                    │  Express: routes + middleware + services        │
                    └───────────────┬────────────────────────────────┘
                                    │  Firebase Admin SDK (service account)
                                    ▼
        ┌───────────────────────────────────────────────────────────┐
        │                     Firebase project                       │
        │   Firebase Authentication  (Email/Password, custom claims) │
        │   Cloud Firestore          (users, courses, evaluations…)  │
        └───────────────────────────────────────────────────────────┘
```

An equivalent **Firebase-native** deployment path also exists (single `api` Cloud Function + Firebase Hosting + emulators for local development); see §3.3.

---

## 3. Deployment topology

### 3.1 Frontend (Vercel static site)

- Repo root is the static output (`vercel.json` → `"outputDirectory": "."`).
- `vercel.json` proxies backend traffic so the shell and API "share" a domain from the browser's point of view:
  - `/api/:path*` → `https://cu-lsa-api.vercel.app/api/:path*`
  - `/evaluations` → `https://cu-lsa-api.vercel.app/api/evaluations`
- `/sw.js` is served with `Cache-Control: no-cache` so an installed client always re-checks the service worker.

### 3.2 Backend (Vercel Serverless Function)

- Backend lives in `backend/` and is deployed as its own Vercel project.
- `backend/vercel.json` rewrites every `/api/(.*)` and `/evaluations` request to the single function `/api`, sets `Cache-Control: no-store`, and gives it a 30s `maxDuration`.
- Entry point is [index.js](file:///c:/Users/EDDY/Documents/CU-LSA/backend/api/index.js), which simply re-exports the Express app from [app.js](file:///c:/Users/EDDY/Documents/CU-LSA/backend/functions/src/app.js).
  - *Why a single function:* outside Next.js, Vercel compiles `api/[...path].js` into a single-segment route, so nested paths like `/api/auth/login` never reached Express. One catch-all function plus `vercel.json` rewrites fixes nested routing. Vercel preserves the original URL, so Express still routes on the real path.

### 3.3 Firebase-native alternative / local

- [functions/index.js](file:///c:/Users/EDDY/Documents/CU-LSA/backend/functions/index.js) exports a single `api` HTTPS function (`onRequest`, `region`, `cors: true`, `timeoutSeconds: 30`, `maxInstances: 10`).
- [firebase.json](file:///c:/Users/EDDY/Documents/CU-LSA/backend/firebase.json) serves Hosting from `backend/public` and rewrites `/evaluations` and `/api/**` to that function.
- Emulators (`auth` 9099, `functions` 5001, `firestore` 8081, `hosting` 5000, UI 4000) are declared for local development. On a local host the frontend targets `http://127.0.0.1:5001/cu-lsa-evaluation/us-central1/api`.

---

## 4. Repository layout

| Path | Role |
| --- | --- |
| `index.html`, `app.js`, `styles.css`, `auth.js`, `api.js`, `data.js`, `storage.js`, `sw.js`, `manifest.webmanifest` | Student portal + shared frontend modules (the deployed shell). |
| `admin.html`, `lecturer.html`, `admin-entry.html` (root) | Tiny redirect stubs to the `backend/public` portals. |
| `backend/public/` | Firebase Hosting document root: `lecturer.html`/`lecturer.js`, `admin.html`/`admin.js`, `admin-entry.html`, `admin-db.js`, plus a self-contained mirror (`app.js`, `data.js`, `api.js`, `styles.css`, `sw.js`) and an API info `index.html`. |
| `backend/api/index.js` | Vercel Serverless entry point. |
| `backend/functions/` | Cloud Functions entry, Express `src/` (routes, middleware, services), `scripts/seed.js`, tests. |
| `backend/*.rules`, `firestore.indexes.json`, `firebase.json` | Security rules, indexes, emulator/deploy config. |
| `docs/` | API/data spec, frontend freeze guardrails, handoff state, this document. |

**Portal → page map (deployed shell):**

- Student: `/index.html` (loads root `app.js`).
- Lecturer: `/backend/public/lecturer.html` (loads `../../styles.css`, `./lecturer.js`).
- Admin sign-in: `/backend/public/admin-entry.html`; Admin dashboard: `/backend/public/admin.html`.
- The root stubs (`admin.html` etc.) `location.replace` into `backend/public/…`, so old links keep working.

---

## 5. Frontend design

### 5.1 Portal isolation

Each page sets two globals **before** its module scripts run:

1. `globalThis.CU_PORTAL` — `"student"` / `"lecturer"` / `"admin"`.
   [api.js](file:///c:/Users/EDDY/Documents/CU-LSA/api.js) namespaces every localStorage key with it (`cu-student-token`, `cu-admin-user`, …). Because all portals share one origin, this is what stops an admin sign-in from also signing the visitor into the student portal.
2. `globalThis.CU_API_BASE_URL` — resolved by a small inline script:
   - local hosts (`file://`, `localhost`, `127.0.0.1`, `*.local`, RFC1918 LAN ranges) → the Firebase emulator API,
   - every deployed host → `location.origin` (so the shell and API share a domain).

### 5.2 Shared modules

- **[api.js](file:///c:/Users/EDDY/Documents/CU-LSA/api.js)** — the single API client. Attaches `Authorization: Bearer <idToken>`, sends `Idempotency-Key` on evaluation posts, transparently refreshes an expired ID token **once** on a 401, and throws a typed `ApiError` (with an `offline` flag for transport failures). With no `CU_API_BASE_URL`, evaluation sync falls back to a local demo acknowledgement (`demo: true`).
- **[auth.js](file:///c:/Users/EDDY/Documents/CU-LSA/auth.js)** — exports `mountAuth`, `mountProfile`, `paintAvatar`.
  - `mountAuth` renders the role gate, the sign-in/sign-up form (student-only school/department/level fields, password show/hide, min length 8), the forgot-password flow, and calls the API.
  - `mountProfile` is the mobile-style profile "sheet" with hierarchical sub-screens (Manage profile, Password & security, About, Help, Sign out) shared by all portals.
  - Avatars are centre-cropped and downscaled to a 256×256 JPEG data URL in-browser before upload.
- **[storage.js](file:///c:/Users/EDDY/Documents/CU-LSA/storage.js)** — IndexedDB (`central-evaluation`, v2) with three stores: `reviews` (queued evaluations + `synced` flag), `surveys`, and `ledger` (local duplicate-prevention receipts + a random `salt`). `makeReceipt()` computes a client-side SHA-256 receipt the server never sees.
- **[data.js](file:///c:/Users/EDDY/Documents/CU-LSA/data.js)** — bundled sample course catalog, sample reviews, and the two questionnaires (`questions` = student, `classQuestions` = lecturer). The live course list replaces this in place once `GET /api/courses` returns data.
- **[sw.js](file:///c:/Users/EDDY/Documents/CU-LSA/sw.js)** — app-shell cache (`central-evaluation-v77`) + Background Sync (`sync-evaluations`) that merely messages open pages; the page code performs the actual POST.

### 5.3 Offline-first evaluation flow (student portal, [app.js](file:///c:/Users/EDDY/Documents/CU-LSA/app.js))

1. Student opens a course card → `evaluationModal()` collects four required ratings (1–5) plus an overall star rating and an optional suggestion (≤400 chars).
2. `submitEvaluation()` builds the review object, computes a local receipt via `makeReceipt(email, "${courseId}:${date}:student", salt)`, and checks the ledger. A duplicate is refused locally.
3. The review is written to IndexedDB with `synced: false` and shown immediately; if online, `syncQueuedReviews()` runs.
4. `syncQueuedReviews()` POSTs each queued review to `/evaluations` and marks it `synced` only after the server durably accepts it. The in-flight `state.syncing` flag is always cleared in a `finally` block so one failure can never wedge all future syncs.
5. If offline, Background Sync is registered; on `online` and on tab-visibility, sync is retried. `boot()` also flushes any leftovers from a previous visit.

The same pattern applies in the lecturer portal for lecturer→class evaluations.

### 5.4 Service-worker strategy

- `/api/` requests are **never** cached or intercepted (per-session responses such as `/api/auth/me` would otherwise replay a stale role).
- Navigations and code (`.js/.mjs/.css/.html`, or `script`/`style`/`worker` destinations) are **network-first** with a cache fallback, so a redeploy is never masked by a stale module.
- Other same-origin GETs are **cache-first**.
- Assets are version-bumped manually (`styles.css?v=58`, `app.js?v=46`, `auth.js?v=43`) and the cache name in `sw.js` is incremented per release.

---

## 6. Backend design

### 6.1 Layer structure

[app.js](file:///c:/Users/EDDY/Documents/CU-LSA/backend/functions/src/app.js) builds the Express app and wires it as:

```
express.json (96kb)  →  optionalAuth  →  routers  →  notFoundHandler  →  errorHandler
```

- `optionalAuth` ([middleware/auth.js](file:///c:/Users/EDDY/Documents/CU-LSA/backend/functions/src/middleware/auth.js)) decodes a Bearer ID token if present (invalid tokens are treated as "signed out"). This is deliberate: the frozen client sends no token on `POST /evaluations`.
- `requireAuth` / `requireRole(...)` hydrate the Firestore profile (stored profile wins over token claims), reject disabled accounts, and block unapproved lecturers.
- [middleware/errors.js](file:///c:/Users/EDDY/Documents/CU-LSA/backend/functions/src/middleware/errors.js) defines the `{ error: { code, message, details } }` contract and maps `ApiError`, zod, malformed-JSON, and unknown errors to status codes.

**Layering rule:** routes handle HTTP; `src/services/*` hold domain logic and Firestore access; `src/config.js` centralises all configuration and constants.

### 6.2 Routes

| Method & path | Auth | Purpose |
| --- | --- | --- |
| `GET /api/health` | public | Liveness probe (region, domain, semesters). |
| `POST /evaluations` | optional | **Frozen client contract**; also mounted at `/api/evaluations`. |
| `POST /api/auth/register` | public | Provision Student/Lecturer/Admin account. |
| `POST /api/auth/login` | public | REST sign-in (needs `WEB_API_KEY`); returns tokens + resolved role. |
| `POST /api/auth/refresh` | public | Exchange a refresh token for a fresh ID token. |
| `POST /api/auth/forgot-password` | public | Email a secure reset link (identical reply whether the account exists). |
| `GET /api/auth/me` | auth | Current profile. |
| `PATCH /api/auth/profile` | auth | Update name / department / level / avatar (email is read-only). |
| `POST /api/auth/password` | auth | Change password after re-verifying the current one. |
| `GET /api/courses` | auth | Catalog (`?department=`, `?level=`). |
| `POST/PATCH/DELETE /api/courses[/:id]` | admin | Catalog writes. |
| `POST /api/surveys` | optional | Baseline survey response. |
| `GET /api/analytics/summary` | admin | KPI rollup for a semester. |
| `GET /api/analytics/reviews` | admin | Anonymised review rows (filter by type/level/search). |
| `GET /api/analytics/history` | admin | Monthly review counts. |
| `GET /api/analytics/my-feedback` | lecturer | A lecturer's own aggregated, anonymous feedback. |
| `GET /api/admin/users` | admin | Account list / approval queue. |
| `PATCH /api/admin/users/:uid/approval` | admin | Approve / reject / re-queue a lecturer. |

### 6.3 Services

- [evaluationService.js](file:///c:/Users/EDDY/Documents/CU-LSA/backend/functions/src/services/evaluationService.js) — writes evaluations in a Firestore transaction (idempotency + receipt + course counters), and lists anonymised rows for analytics.
- [validation.js](file:///c:/Users/EDDY/Documents/CU-LSA/backend/functions/src/services/validation.js) — zod schemas + questionnaire-key / tag / survey-field checks.
- [ids.js](file:///c:/Users/EDDY/Documents/CU-LSA/backend/functions/src/services/ids.js) — `sha256Hex`, `receiptHash(uid, courseId, date, type)` (mixed with `RECEIPT_SALT`), and Firestore-safe `toDocumentId`.
- [courseRepo.js](file:///c:/Users/EDDY/Documents/CU-LSA/backend/functions/src/services/courseRepo.js) — catalog read/write with a computed `rating` from `ratingSum/reviews`.
- [semester.js](file:///c:/Users/EDDY/Documents/CU-LSA/backend/functions/src/services/semester.js) / [semesterStore.js](file:///c:/Users/EDDY/Documents/CU-LSA/backend/functions/src/services/semesterStore.js) — ISO date → semester label, with the range list cached from Firestore for a TTL window (default 5 min) and a static-config fallback.
- [emailService.js](file:///c:/Users/EDDY/Documents/CU-LSA/backend/functions/src/services/emailService.js) — nodemailer (Gmail by default); sign-in notices and password-reset emails. Fail-safe: with no SMTP creds or on any error it returns `{ sent:false }` and never breaks authentication.
- [lecturerFeedback.js](file:///c:/Users/EDDY/Documents/CU-LSA/backend/functions/src/services/lecturerFeedback.js) — aggregates a lecturer's rows, matching course lecturer names after normalising honourifics.
- [digestService.js](file:///c:/Users/EDDY/Documents/CU-LSA/backend/functions/src/services/digestService.js) — a weekly email digest renderer. **Currently un-wired** (no caller; it expects `sendMessage`/`DIGEST_RECIPIENTS` that are not exported). Treat as a stub for future work.

---

## 7. Data model (Cloud Firestore)

| Collection | Written by | Notes |
| --- | --- | --- |
| `users/{uid}` | Backend (Admin SDK) | Profile: name, email, role, department, level, school, `disabled`, `approvalStatus`. |
| `courses/{id}` | Seed script / Admin | Catalog + server-managed `reviews`, `ratingSum` counters. |
| `semesters/{id}` | Seed script | `{ name, start, end }` semester calendar. |
| `evaluations/{id}` | Backend | Identity-free feedback: type, course fields, date, semester, rating, answers, tags, suggestion. |
| `idempotency_keys/{key}` | Backend | Maps `Idempotency-Key` → stored response, so replays return the original result without a second write. |
| `receipts/{hash}` | Backend | `receiptHash(uid, courseId, date, type)` — one-way, prevents cross-device duplicates. |
| `surveys/{id}` | Backend | Raw answers + one-way `respondentHash` when signed in. |
| `offerings`, `audit_logs` | — | Referenced in rules only; not yet written by the app. |

**Security rules** ([firestore.rules](file:///c:/Users/EDDY/Documents/CU-LSA/backend/firestore.rules)): the browser may only **read** its own profile (admins, any), the catalog, and semesters; every write is `false`. Evaluations are admin-read-only; `surveys`, `idempotency_keys`, and `receipts` are entirely server-only. All writes go through the Admin SDK, which bypasses these rules. Storage ([storage.rules](file:///c:/Users/EDDY/Documents/CU-LSA/backend/storage.rules)) denies everything (Cloud Storage is unused).

**Indexes** ([firestore.indexes.json](file:///c:/Users/EDDY/Documents/CU-LSA/backend/firestore.indexes.json)) support analytics queries on `evaluations` (type/level/date, semester/date, courseId/date, …) and the `courses` department/level filter.

---

## 8. Key request flows

### 8.1 Sign-in

1. `POST /api/auth/login` → the API calls Identity Toolkit `accounts:signInWithPassword` with `WEB_API_KEY` (or the emulator origin locally).
2. The API loads the user record, resolves role/level from **custom claims**, then reads the Firestore profile for avatar and `approvalStatus`.
3. Privileged emails (`ADMIN_EMAILS` + built-in list) are promoted to Admin and their profile synced, so a successful sign-in is never bounced back by a profile that drifted from the claims.
4. Students must hold a real student address (a letter in the local part). Lecturers with `pending`/`rejected` status get **403**.
5. A sign-in notification email is sent (best-effort), then tokens + resolved role are returned; the client persists them under its portal namespace.

### 8.2 Evaluation submission (`POST /evaluations`)

1. Validate the payload (zod + type-specific questionnaire keys, rating 1–5, allowed tags, suggestion ≤ 400).
2. Resolve the canonical course server-side (client-sent course fields are ignored).
3. In one transaction: check `idempotency_keys` (return the stored response + `duplicate:true` if seen), check the `receipts` duplicate, then write the evaluation, increment course counters, and record the idempotency alias and receipt.
4. Always return **200 with a JSON body** (a duplicate is `200 { duplicate:true }`, never 4xx) so the offline client marks its record synced instead of retrying forever. A bodyless `204` would be incompatible because the client always parses JSON.

### 8.3 Lecturer approval

Self-service lecturer sign-up creates the account `pending` (grandfathered accounts with no status count as approved). An admin lists `GET /api/admin/users?role=Lecturer&status=pending` and calls `PATCH …/approval` with `approved`/`rejected`/`pending`. Both the login path and `requireAuth`/`requireRole` enforce the gate, so a token obtained directly from Firebase Auth cannot bypass the queue.

### 8.4 Password reset & change

- Reset: `POST /api/auth/forgot-password` generates a Firebase reset link and emails it; the reply is identical whether or not the account exists (no account enumeration).
- Change: `POST /api/auth/password` re-verifies the current password against Identity Toolkit and returns **422** (not 401) on mismatch, so the client's 401 interceptor does not sign the user out.

### 8.5 Analytics

Admin dashboard KPIs come from `GET /api/analytics/*`, built from persisted evaluations for the selected semester (not from the frontend's fixture data). A lecturer's own view (`my-feedback`) is attributed by matching the course's lecturer name against their profile name.

---

## 9. Configuration

Backend variables (Vercel project env or `backend/functions/.env`):

| Variable | Purpose |
| --- | --- |
| `PROJECT_ID` | Firebase project id. |
| `WEB_API_KEY` | Required by `/api/auth/login`, `/refresh`, `/password`. |
| `FIREBASE_SERVICE_ACCOUNT` | Service-account JSON on one line (preferred for Vercel). |
| `FIREBASE_CLIENT_EMAIL` + `FIREBASE_PRIVATE_KEY` | Alternative credential pair. |
| `ADMIN_EMAILS` | Comma-separated always-admin addresses. |
| `RECEIPT_SALT` | Salt for the server-side duplicate receipt. |
| `API_REGION` | Function region (default `us-central1`). |
| `SCHOOL_EMAIL_DOMAIN` | Allowed student/self-register domain (default `central.edu.gh`). |
| `DEFAULT_PASSWORD` | Password seeded/reset for accounts (default `Central@123`). |
| `SMTP_HOST/PORT/SECURE/USER/PASS`, `MAIL_FROM` | Outbound email; skipped unless both `SMTP_USER` and `SMTP_PASS` are set. |
| `SIGNIN_NOTIFICATIONS` | Toggle sign-in emails (default on). |
| `SEMESTER_CACHE_TTL_MS` | Semester cache window. |
| `SEED_RESET_PASSWORDS` | Seed-only: reset every account to the default password (off by default). |

Frontend globals: `CU_PORTAL` and `CU_API_BASE_URL` (see §5.1).

---

## 10. Local development

```powershell
# 1. Firebase emulators (auth, functions, firestore, hosting)
cd backend/functions ; npm install ; npm run serve

# 2. Seed the catalog, semesters and admin accounts (against emulators)
cd backend/functions ; npm run seed

# 3. Serve the shell (service workers need http:// or https://, not file://)
python -m http.server 8080     # then open http://localhost:8080
```

Backend unit tests run with `npm test` (`node --test`) in `backend/functions`.

---

## 11. Design decisions & constraints

- **Offline-first & durable sync** — local write before network; `synced` only after server acceptance; idempotent server writes with a duplicate-safe 200.
- **Anonymity** — evaluation documents carry no student identity. Identity is used only to compute a one-way receipt (and, for surveys, a one-way respondent hash).
- **Single origin per portal, isolated sessions** — one shared origin requires explicit localStorage namespacing per portal.
- **Server-authoritative catalog & analytics** — client-sent course fields are ignored; dashboards read persisted evaluations.
- **Fail-safe email** — missing/broken SMTP never blocks authentication.
- **Frozen-contract compatibility** — the client always parses JSON on 2xx, so success responses always carry a body; `/evaluations` is mounted at both the base and `/api`.
- **Known gaps** — `digestService.js` is un-wired; `offerings`/`audit_logs` are rules-only; `backend/public` carries legacy mirror copies of some frontend files; sample `initialReviews` reference course ids not present in the current catalog.
