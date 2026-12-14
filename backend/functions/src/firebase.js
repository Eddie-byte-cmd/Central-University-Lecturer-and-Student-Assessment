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

if (!admin.apps.length) {
  admin.initializeApp(PROJECT_ID ? { projectId: PROJECT_ID } : undefined);
}

const db = admin.firestore();

try {
  db.settings({ ignoreUndefinedProperties: true });
} catch (error) {
  // settings() throws if the client was already used; safe to ignore here.
}

const auth = admin.auth();

module.exports = { admin, db, auth };
