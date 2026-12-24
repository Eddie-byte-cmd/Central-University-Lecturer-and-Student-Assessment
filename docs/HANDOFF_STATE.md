# Handoff State

**Repository inspection baseline: 2026-11-20**

## Last known code baseline

The project is a static browser PWA with no server source, package manager manifest, dependency lockfile, migrations, test suite, or build configuration in the inspected project root.

### Entry points and runtime

- `index.html` loads `styles.css`, `manifest.webmanifest`, and `app.js` as an ES module.
- `app.js` imports `data.js`, `storage.js`, and `api.js`.
- `app.js` registers `sw.js`; `sw.js` caches the local app shell and PWA assets.
- Main in-memory views are `student`, `lecturer`, `admin`, `survey`, `studentDetails`, and `lecturerDetails`. They are not URL routes.
- Initial unauthenticated launch shows the Student/Lecturer role-choice modal. Demo login/signup then stores a browser user record and opens a role-specific view.
- Student users select one of Information Technology, Computer Science, or Civil Engineering under the School of Engineering and Technology. Lecturer users open the lecturer view.
- The admin view is client-side demo access and requires an `@central.edu.gh` address, not actual admin authentication.

### Run command

The repository `README.md` documents:

```powershell
python -m http.server 8080
```

Open `http://localhost:8080`. `localhost` (or HTTPS hosting) is needed for service worker behavior; `file://` does not support service workers. No `npm`, `build`, or test command was found. Browser availability, installed Python runtime, and production hosting setup are **[UNVERIFIED - CONFIRM MANUALLY]**.

### Baseline verification status

The source inspection confirms the functions, view names, and wiring described above. A clean, current browser end-to-end run and automated test suite were not run as part of this documentation-only task. Therefore route/flow runtime status is **[UNVERIFIED - CONFIRM MANUALLY]**. Validate the existing frontend against the checks in [API_AND_DATA_SPEC.md](./API_AND_DATA_SPEC.md) without editing frozen files.

### Temporary mock adapters and known demo boundaries

- `data.js` supplies course, review, and questionnaire fixtures; there is no remote data API for them.
- `api.js` returns a local demo acknowledgement when `globalThis.CU_API_BASE_URL` is absent. When configured, it sends only `POST /evaluations`.
- Student/lecturer/admin sign-in and signup are client-side UI logic. Passwords are neither authenticated by a server nor persisted.
- `localStorage` stores the current demo user; IndexedDB stores reviews, duplicate receipts/salt, and survey responses.
- Student and lecturer dashboards contain static/demo chart values and local derived metrics; they are not authoritative backend analytics.
- `initialReviews` currently uses course IDs/codes that do not match the current IT/CS/CE course list. The correct production fixture/data mapping is **[UNVERIFIED - CONFIRM MANUALLY]**.
- The service worker's Background Sync handler only sends a message to open pages; page code performs the actual API POST.
- No production backend, database, auth provider, `.env` parser, secrets management, or server error contract is present.

## Prioritized backend and database checklist

All work below should be implemented outside the **FROZEN (Read-Only)** frontend paths listed in [FRONTEND_FREEZE_AND_GUARDRAILS.md](./FRONTEND_FREEZE_AND_GUARDRAILS.md). Use a backend service/adapter layer to map server storage to the existing browser contract.

### P0 — Confirm the contract and trust boundaries

- Confirm backend language/runtime, database engine, hosting/deployment, identity provider, roles, and required dev/test environments. All are **[UNVERIFIED - CONFIRM MANUALLY]**.
- Approve the exact authentication flow for students, lecturers, and faculty admins; current forms do not call an auth service.
- Approve API URL/config injection for `globalThis.CU_API_BASE_URL`; no `.env` integration exists.
- Decide the canonical course IDs, course catalog, semester calendar, level range, and lecturer/course assignment source. Reconcile the stale sample reviews with current course fixtures.
- Define server-side anonymity, duplicate-prevention, receipt/salt handling, retention, and audit requirements. Do not treat browser-provided role, email, course, `synced`, rating, or receipt data as trusted.
- Confirm HTTP errors, status codes, JSON shapes, CORS, rate limits, and retry/idempotency rules with the API consumer; current UI only uses `response.ok` and expects JSON on success.

### P1 — Schema and migrations

- Add migrations for users/accounts and role assignments, departments, courses, lecturers, semesters, course offerings/enrolments, and evaluation sessions.
- Add evaluation records with server-generated IDs, type, course/session foreign keys, rating, questionnaire answers, selected tags, optional suggestion, creation time, and sync/idempotency metadata.
- Enforce at the database/service boundary that evaluation rows contain no student-identifying fields. Store duplicate-prevention state separately and avoid reversibly linking receipts to identities unless explicitly approved.
- Add baseline-survey response storage with versioned questionnaire/answer payload, creation timestamp, and approved privacy metadata.
- Add indexes for semester/course/level/type/date analytics, and uniqueness constraints for the approved idempotency scope.
- Select cascade/delete and archival behavior only after retention policy is confirmed. These details are **[UNVERIFIED - CONFIRM MANUALLY]**.

### P2 — Authentication and authorization

- Implement server-verified school email identity and account lifecycle; never accept the current frontend's client-only suffix check as proof of identity.
- Resolve each authenticated identity to an authoritative role and, for students, school/department; for lecturers, assigned courses; for admins, faculty scope.
- Protect every API endpoint with server-side role and object-level authorization. Hiding navigation is not authorization.
- Define secure session/token transport, expiry, refresh, sign-out, CSRF/CORS policy, password policy or federated login, and account recovery with the identity owner.

### P3 — Evaluation API compatible with the frozen adapter

- Implement `POST /evaluations` at the configured API base URL.
- Accept the existing evaluation JSON shape and `Idempotency-Key` header, validate type-specific questionnaire keys, rating bounds 1–5, allowed tags, suggestion length, course/session assignment, and authenticated role.
- Return a JSON body for every successful response because `api.js` always calls `response.json()` after any 2xx response. A bodyless `204` is incompatible.
- Make accepted submissions idempotent and safe to retry. Do not mark a client record synced until the endpoint has durably accepted the evaluation.
- Add endpoints only after contract approval for course catalog/enrolment, lecturer assignments, dashboard summaries/details/history, and survey submission. Current frontend has no calls for these resources.
- Translate canonical server records to the current view/data fields in a service layer. The UI adapter itself is frozen unless the owner explicitly lifts the freeze.

### P4 — Offline replay, analytics, and verification

- Ensure retry responses distinguish already-accepted idempotent submissions from new writes without leaking student identity.
- Add server-side auditability and operational observability that do not put student identity into feedback records.
- Build analytics from canonical persisted evaluations, not hardcoded dashboard formulas or fixture charts.
- Add unit/integration tests for migrations, authorization matrix, validation, deduplication, server failures, sync retries, privacy constraints, and semester boundaries.
- Test upgrades from IndexedDB versions 1 to 2 and preserve the browser-owned IndexedDB contract; do not modify `storage.js`.
- Add staging smoke checks for app-shell cache/update behavior and API sync while keeping every frozen frontend file unchanged.

## Change-control reminder

The user explicitly constrained this handoff work to new Markdown files in `docs/`. Future backend implementation must continue honoring the frontend freeze until the project owner explicitly authorizes a particular existing frontend file to change.
