"use strict";

/**
 * Shared Firebase Admin SDK handles.
 *
 * The Admin SDK bypasses Firestore security rules, so every write performed
 * through these handles is trustworthy server-side state. Rules in
 * backend/firestore.rules keep the browser from touching the same collections.
 */

const admin = require("firebase-admin");
const { PROJECT_ID } = require("./config");

/**
 * Builds an explicit credential when one is supplied through the environment.
 *
 * As a Firebase Cloud Function the Admin SDK resolves credentials from the
 * runtime metadata server, so nothing is needed there. Hosted elsewhere (for
 * example a Vercel Serverless Function) has no metadata server, so the service
 * account arrives as either a JSON blob (`FIREBASE_SERVICE_ACCOUNT`) or the
 * usual `FIREBASE_CLIENT_EMAIL` + `FIREBASE_PRIVATE_KEY` pair.
 */
function environmentCredential() {
  const inline = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (inline) {
    try {
      return admin.credential.cert(JSON.parse(inline));
    } catch (error) {
      console.error("FIREBASE_SERVICE_ACCOUNT is not valid JSON:", error.message);
    }
  }

  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY;
  if (clientEmail && privateKey) {
    return admin.credential.cert({
      projectId: PROJECT_ID,
      clientEmail,
      privateKey: privateKey.replace(/\\n/g, "\n")
    });
  }

  return null;
}

if (!admin.apps.length) {
  const credential = environmentCredential();
  admin.initializeApp({
    ...(PROJECT_ID ? { projectId: PROJECT_ID } : {}),
    ...(credential ? { credential } : {})
  });
}

const db = admin.firestore();

try {
  db.settings({ ignoreUndefinedProperties: true });
} catch (error) {
  // settings() throws if the client was already used; safe to ignore here.
}

const auth = admin.auth();

module.exports = { admin, db, auth };
