# Frontend Freeze and Guardrails

**Status: UNFROZEN (Editable) — superseded by project-owner instruction, 2026-11-20**  
**Original inspection baseline: 2026-11-20**

> **Update (2026-11-20):** The project owner explicitly requested that the
> frontend and every other previously frozen asset be unfrozen and wired to the
> Firebase backend. The read-only rules below are retained as historical
> context only; the files in the inventory may now be edited to connect the UI to
> the backend. See "Unfreeze & backend integration" at the end of this document.

This handoff records the frontend that was originally present in the repository. Backend and database work must fit these files and the contracts in [API_AND_DATA_SPEC.md](./API_AND_DATA_SPEC.md). The original instruction was not to use backend work as a reason to redesign, reformat, rename, or otherwise alter the frontend; that restriction has now been lifted by the project owner.

## Frozen inventory (formerly read-only; now editable)

The inspected project root contains these directories and files:

| Path | Classification | Freeze |
|---|---|---|
| `app.js` | Browser app state, views, routing-by-view, dialogs, forms, persistence orchestration, and UI/API calls | **FROZEN (Read-Only)** |
| `api.js` | Evaluation submission adapter | **FROZEN (Read-Only)** |
| `data.js` | Sample course, review, and questionnaire data | **FROZEN (Read-Only)** |
| `storage.js` | IndexedDB access and client-side receipt hashing | **FROZEN (Read-Only)** |
| `index.html` | Static document shell and module entry point | **FROZEN (Read-Only)** |
| `styles.css` | All app styles and responsive layouts | **FROZEN (Read-Only)** |
| `manifest.webmanifest` | PWA manifest | **FROZEN (Read-Only)** |
| `sw.js` | Service worker and app-shell cache | **FROZEN (Read-Only)** |
| `icons/` (`icons/icon.svg`) | Icon asset directory | **FROZEN (Read-Only)** |
| `Images/` (`Images/PROJECT-LOGO.png`) | Main logo asset directory | **FROZEN (Read-Only)** |

`README.md` is also present. It documents the current demo and local launch command; it is not an implementation target for backend work unless the project owner separately requests documentation changes.

There is no inspected frontend `components/`, `routes/`, `src/`, or `public/` directory. There is no package manifest, framework component tree, router dependency, or TypeScript source in the inspected project root. Whether files or infrastructure exist outside this project root is **[UNVERIFIED - CONFIRM MANUALLY]**.

## Existing views and route surface

The app implements view switching with `state.view` and `setView()` in `app.js`; these are **in-memory view names, not URL routes**. The browser URL is not changed by view navigation.

| View name | Current implementation |
|---|---|
| `student` | `studentView()`; department-filtered course cards, evaluation launch, and offline notice |
| `lecturer` | `lecturerView()`; level tabs, course selection, weekly summary, and class-evaluation flow |
| `admin` | `adminView()`; mock semester KPIs, charts, level cards, and recent review panels |
| `survey` | `surveyView()` followed by dynamically rendered survey parts 2 and 3 |
| `studentDetails` | `detailsView("student")`; search, type/level filtering, breakdowns, and table |
| `lecturerDetails` | `detailsView("lecturer")`; same details function with lecturer questionnaire |

The modal/auth surfaces are `showAuthGate()`, `showLogin()`, `evaluationModal()`, `quickLaunch()`, and `classEvaluationModal()`. These are functions in `app.js`, not independent component files. No route-based code splitting is present in the inspected code.

The auth gate directs visitors to Student or Lecturer demo forms. `configureShell()` hides navigation for some roles and `setView()` guards some cross-role view changes. These are client-side presentation restrictions, not server-side authorization. Actual identity verification, password verification, authorization, account creation, and route protection are **[UNVERIFIED - CONFIRM MANUALLY]** and are not implemented by the current frontend.

## Hard rules for the next AI agent

1. Treat every path in the frozen inventory as read-only. Do not edit, delete, rename, reformat, regenerate, or refactor it.
2. Implement backend, database, migrations, authentication, and API routes in new backend-owned files/directories. Do not place backend code in the frozen app files.
3. Match the payloads, local identifiers, and frontend behavior documented in [API_AND_DATA_SPEC.md](./API_AND_DATA_SPEC.md). If a backend needs a different internal schema, translate it in a backend adapter or service layer.
4. If the existing `api.js` needs a production integration, first build and test a compatible server endpoint. Any change to that adapter still violates this freeze and requires explicit project-owner approval.
5. Do not perform unsolicited UI improvements, accessibility passes, dependency upgrades, framework migrations, design changes, componentization, or visual rewrites. A backend task is not authorization to touch the UI.
6. Preserve offline/local-save semantics when implementing synchronization. A server rejection must not make a locally stored evaluation appear successfully synchronized.
7. Keep identity out of evaluation records. The current UI places a one-way receipt in a separate local ledger; do not infer that this client-side mechanism alone is a sufficient production privacy or duplicate-prevention guarantee.
8. Do not treat demo login, mock counts, sample review text, client role guards, or client storage as trusted identity, authorization, or authoritative analytics.
9. Do not invent missing behavior from filenames or product requirements. Mark assumptions and external decisions `[UNVERIFIED - CONFIRM MANUALLY]`; obtain approval for contract changes.
10. Add tests for backend behavior without modifying frozen UI files. If tests need frontend contract fixtures, place new fixtures in backend/test-owned paths and copy the observed shapes rather than editing `data.js`.

## Model Family Match & Agent Guidance

Backend work needs a code-oriented reasoning model/agent capable of:

- tracing the browser payload and persistence behavior across ES modules;
- designing relational schemas, migrations, indexes, and transaction-safe idempotency;
- implementing and testing authentication/authorization and HTTP API contracts;
- preserving privacy boundaries and distinguishing trusted server state from browser-provided fields;
- making narrow changes and validating them with focused tests.

The required model vendor, family, exact model name, and deployment/runtime are **[UNVERIFIED - CONFIRM MANUALLY]**. Choose a model with the capabilities above only after the project owner confirms the supported environment.

**Mandatory agent instruction:** “Backend/database-only task. All paths listed as FROZEN (Read-Only) are immutable. Do not rewrite, restyle, rename, reformat, or otherwise modify frontend files. Implement adapters and tests outside those files. If a frontend change appears necessary, stop and request explicit approval.”

## Unfreeze & backend integration (2026-11-20)

The project owner requested: “Unfreeze the frontend and any other thing that is frozen and link them all to the backend.” The freeze is lifted and the frontend is now wired to the Firebase backend.

### What changed

- **`api.js`** — rewritten from an evaluation-only adapter into the full browser client: session store (`cu-token` / `cu-refresh`), `ApiError`, an `Authorization: Bearer <idToken>` request helper with a single transparent 401 refresh, and `register`, `login`, `refreshSession`, `me`, `logout`, `getCourses`, `submitSurvey`, `getAnalyticsSummary`, `getAnalyticsReviews`, `getAnalyticsHistory`, `submitEvaluation`. When `CU_API_BASE_URL` is absent it still runs in local-only demo mode.
- **`app.js`** — `showLogin()` now calls the real `register` / `login` endpoints (with a demo fallback when no backend is configured), stores the session, loads the backend course catalog, and routes by the returned role. `boot()` restores and verifies a stored session via `GET /api/auth/me`, then loads backend courses. The admin dashboard loads real KPIs and anonymised reviews from `/api/analytics/*` (falling back to the local sample offline). The baseline survey POSTs to `/api/surveys`. A sign-out action clears the session and returns to the auth gate.
- **`index.html`** — the profile chip exposes a sign-out action; `globalThis.CU_API_BASE_URL` is injected before `app.js` loads.
- **`sw.js`** — cache name bumped so the updated shell reaches existing clients.

### Preserved guarantees

- Offline/local-save semantics are unchanged: an evaluation is stored in IndexedDB first, marked `synced` only after a 2xx server acknowledgement, and a duplicate submission returns `200` with `duplicate: true` so the client stops retrying.
- Evaluation records remain identity-free; the backend still computes one-way receipts.
- The frontend never becomes the source of truth for authorization — role checks remain enforced server-side via Firebase custom claims.

### Backend surface (Firebase Cloud Functions, Express)

`GET /api/health`, `POST /evaluations`, `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/refresh`, `POST /api/auth/forgot-password`, `GET /api/auth/me`, `GET /api/courses`, `POST /api/surveys`, `GET /api/analytics/summary`, `GET /api/analytics/reviews`, `GET /api/analytics/history`.
