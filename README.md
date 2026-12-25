# Central University Lecture Evaluation PWA

A responsive, offline-ready demo for student-to-lecturer and lecturer-to-class evaluations, faculty reporting, and the three-part baseline survey.

## Run locally

Serve this folder on `localhost` (service workers do not run from `file://`):

```powershell
python -m http.server 8080
```

Open `http://localhost:8080`. Demo sign-in accepts any email ending in `@central.edu.gh` and any password. Student and lecturer portals are available immediately; the faculty dashboard asks for a demo admin sign-in.

Student sign-in requires a department choice within the School of Engineering and Technology: Information Technology, Computer Science, or Civil Engineering.

At launch, users choose Student or Lecturer access. The selected account role determines the visible portal, navigation, and persistent session.

## Deploy (everything on Vercel)

The static shell and the Express API are both hosted on Vercel. The shell is served as static files from the repo root and the API runs as a Node Serverless Function; both talk to the same hosted Firebase project for Auth and Firestore.

- **Import this repository into Vercel** with no build step (see `vercel.json`). `outputDirectory` is the repo root, so `index.html` and the other pages are served as-is; `api/[...path].js` becomes the serverless function, and `rewrites` sends the frozen client's `POST /evaluations` to `/api/evaluations`.
- **Deployed hosts call their own origin.** Each page resolves `globalThis.CU_API_BASE_URL` to `location.origin`, so the shell and the API share one domain. Local and LAN hosts (including `file://`) still target the emulator at `http://127.0.0.1:5001/cu-lsa-evaluation/us-central1/api`.
- **Set Environment Variables** in the Vercel project (Production and Preview). A Vercel runtime has no GCP metadata server, so `firebase-admin` needs explicit credentials:

  | Variable | Purpose |
  | --- | --- |
  | `PROJECT_ID` | Firebase project id (`cu-lsa-evaluation`). |
  | `WEB_API_KEY` | Firebase Web API key; required by `/api/auth/login` and `/api/auth/refresh`. |
  | `FIREBASE_SERVICE_ACCOUNT` | Service-account JSON on one line. Preferred credential source. |
  | `FIREBASE_CLIENT_EMAIL` + `FIREBASE_PRIVATE_KEY` | Alternative to `FIREBASE_SERVICE_ACCOUNT`; `FIREBASE_PRIVATE_KEY` may keep its literal `\n` escapes. |
  | `ADMIN_EMAILS` | Comma-separated emails always granted the Admin role. |
  | `RECEIPT_SALT` | Salt for the duplicate-prevention receipt. |
  | `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | Optional outbound email (sign-in notices, password resets). Without `SMTP_USER`/`SMTP_PASS`, email is skipped and authentication keeps working. |

- **Deploy Firestore rules and indexes** to the same project (the API reads and writes the hosted Firestore; there is no local emulator state on Vercel):

  ```powershell
  cd backend
  npx firebase-tools@13 login          # once per machine
  npx firebase-tools@13 deploy --only firestore:rules,firestore:indexes
  ```

- **Seed the catalog and admin accounts** once after deploying: `cd backend/functions; npm install; npm run seed`.

## App structure

- `app.js`, `styles.css`, `index.html`: portal views, interaction flows, responsive UI.
- `data.js`: sample courses and anonymized semester feedback.
- `storage.js`: IndexedDB reviews, baseline survey responses, and the salted duplicate-prevention ledger.
- `api.js`: API adapter. Configure `globalThis.CU_API_BASE_URL` before `app.js` to POST evaluations to `/evaluations`; without it, sync is a local demo acknowledgement.
- `sw.js`, `manifest.webmanifest`, `Images/PROJECT-LOGO.png`, `icons/`: offline app shell, background-sync notification, install metadata and Central University logo.

When publishing a release, increment the service worker cache name in `sw.js` so installed clients replace cached assets.

Authentication and authorization are demo-only. Production deployment needs a trusted identity provider, an authenticated API, server-side authorization, durable server storage, and a reviewed privacy/retention policy. The client never puts student identity into an evaluation record; the duplicate receipt and random salt are kept in the local IndexedDB ledger.
