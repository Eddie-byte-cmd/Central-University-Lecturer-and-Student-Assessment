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

## App structure

- `app.js`, `styles.css`, `index.html`: portal views, interaction flows, responsive UI.
- `data.js`: sample courses and anonymized semester feedback.
- `storage.js`: IndexedDB reviews, baseline survey responses, and the salted duplicate-prevention ledger.
- `api.js`: API adapter. Configure `globalThis.CU_API_BASE_URL` before `app.js` to POST evaluations to `/evaluations`; without it, sync is a local demo acknowledgement.
- `sw.js`, `manifest.webmanifest`, `Images/PROJECT-LOGO.png`, `icons/`: offline app shell, background-sync notification, install metadata and Central University logo.

When publishing a release, increment the service worker cache name in `sw.js` so installed clients replace cached assets.

## Deploy to Firebase Hosting

The hosted app shell is mirrored from the repository root into `backend/public/` by `backend/sync-public.js`, which runs automatically before every deploy and `emulators:start` (the `predeploy` hook in `backend/firebase.json`). Edit the root files, never the copies in `backend/public/`.

From `backend/`:

```powershell
npx --yes firebase-tools@latest login
npx --yes firebase-tools@latest deploy --only hosting,functions
```

`backend/functions/.env` is git-ignored, so recreate it from `backend/functions/.env.example` before an authenticated deploy; the CLI ships it with the function config.

Authentication and authorization are demo-only. Production deployment needs a trusted identity provider, an authenticated API, server-side authorization, durable server storage, and a reviewed privacy/retention policy. The client never puts student identity into an evaluation record; the duplicate receipt and random salt are kept in the local IndexedDB ledger.
