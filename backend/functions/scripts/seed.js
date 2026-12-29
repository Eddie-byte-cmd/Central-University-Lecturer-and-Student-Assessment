"use strict";

/**
 * One-off database seed.
 *
 *   npm run seed            (from backend/functions)
 *   node scripts/seed.js
 *
 * Seeds:
 *   - the course catalog (from the frozen data.js fixtures)
 *   - the semester reference collection
 *   - Admin accounts listed in ADMIN_EMAILS (role claim + profile doc)
 *   - OPTIONALLY the shared default password (Central@123) on every account,
 *     only when SEED_RESET_PASSWORDS=true (off by default so a rollout never
 *     overwrites real users' passwords).
 *
 * Uses Application Default Credentials against the real project, or the
 * Firebase emulators when FIRESTORE_EMULATOR_HOST / FIREBASE_AUTH_EMULATOR_HOST
 * are set. Re-running is safe: course counters are preserved.
 */

const fs = require("fs");
const path = require("path");

/** Minimal .env reader for functions/.env (no external dependency). */
function loadEnvFile(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const separator = trimmed.indexOf("=");
    if (separator === -1) continue;
    const key = trimmed.slice(0, separator).trim();
    let value = trimmed.slice(separator + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}

loadEnvFile(path.join(__dirname, "..", ".env"));

const admin = require("firebase-admin");
const { seedCourses, FACULTY } = require("../src/data/courses");
const { SEMESTERS, ADMIN_EMAILS, ROLES, SCHOOL_NAME, DEFAULT_PASSWORD } = require("../src/config");

function resolveProjectId() {
  if (process.env.PROJECT_ID) return process.env.PROJECT_ID;
  if (process.env.GCLOUD_PROJECT) return process.env.GCLOUD_PROJECT;
  try {
    const rc = JSON.parse(fs.readFileSync(path.join(__dirname, "..", ".firebaserc"), "utf8"));
    return rc.projects && rc.projects.default;
  } catch (error) {
    return undefined;
  }
}

admin.initializeApp({ projectId: resolveProjectId() });

async function seedCourseCatalog(db) {
  const batch = db.batch();
  let created = 0;
  let updated = 0;

  // One batched read for the whole catalog instead of a get() per course.
  const refs = seedCourses.map((course) => db.collection("courses").doc(course.id));
  const snapshots = refs.length ? await db.getAll(...refs) : [];

  seedCourses.forEach((course, index) => {
    const ref = refs[index];
    const snapshot = snapshots[index];
    const presentation = {
      id: course.id,
      code: course.code,
      name: course.name,
      lecturer: course.lecturer,
      initials: course.initials,
      faculty: FACULTY,
      department: course.department,
      level: course.level,
      room: course.room,
      time: course.time,
      day: course.day,
      color: course.color,
      status: course.status,
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    };

    if (snapshot.exists) {
      batch.set(ref, presentation, { merge: true });
      updated += 1;
    } else {
      const reviews = Number(course.reviews) || 0;
      const ratingSum = Math.round((Number(course.rating) || 0) * reviews * 10) / 10;
      batch.set(ref, {
        ...presentation,
        reviews,
        ratingSum,
        createdAt: admin.firestore.FieldValue.serverTimestamp()
      });
      created += 1;
    }
  });

  await batch.commit();
  return { created, updated };
}

async function seedSemesters(db) {
  const batch = db.batch();
  for (const semester of SEMESTERS) {
    const id = semester.name.replace(/[^\w-]+/g, "_");
    batch.set(
      db.collection("semesters").doc(id),
      { name: semester.name, start: semester.start, end: semester.end },
      { merge: true }
    );
  }
  await batch.commit();
  return SEMESTERS.length;
}

async function seedAdmins(db, emails) {
  const auth = admin.auth();

  // Resolve every admin account in a single lookup instead of one
  // getUserByEmail round-trip per address.
  const { users } = await auth.getUsers(emails.map((email) => ({ email })));
  const byEmail = new Map(users.map((user) => [String(user.email).toLowerCase(), user]));

  const resolved = [];
  for (const email of emails) {
    let user = byEmail.get(email.toLowerCase());
    if (!user) {
      user = await auth.createUser({ email, password: DEFAULT_PASSWORD, displayName: "Faculty Office", emailVerified: false });
      console.log(`  created admin auth user "${email}" with default password.`);
    }
    resolved.push(user);
  }

  const batch = db.batch();
  for (const user of resolved) {
    await auth.setCustomUserClaims(user.uid, { role: ROLES.ADMIN, department: "" });
    batch.set(
      db.collection("users").doc(user.uid),
      {
        uid: user.uid,
        email: user.email,
        name: user.displayName || "Faculty Office",
        role: ROLES.ADMIN,
        department: "",
        school: SCHOOL_NAME,
        disabled: false,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
      },
      { merge: true }
    );
  }
  await batch.commit();

  return resolved.map((user) => ({ email: user.email, uid: user.uid }));
}

// Sets the shared default password on every existing account so all approved
// accounts can sign in with the same credentials.
async function seedDefaultPasswords(password) {
  const auth = admin.auth();
  let updated = 0;
  let pageToken;
  do {
    const page = await auth.listUsers(1000, pageToken);
    for (const user of page.users) {
      await auth.updateUser(user.uid, { password });
      updated += 1;
    }
    pageToken = page.pageToken;
  } while (pageToken);
  return updated;
}

async function main() {
  const db = admin.firestore();

  const courses = await seedCourseCatalog(db);
  console.log(`Courses: ${courses.created} created, ${courses.updated} updated.`);

  const semesters = await seedSemesters(db);
  console.log(`Semesters: ${semesters} upserted.`);

  if (!ADMIN_EMAILS.length) {
    console.log('No admins seeded. Set ADMIN_EMAILS in functions/.env (e.g. "admin@central.edu.gh") and re-run.');
  } else {
    const admins = await seedAdmins(db, ADMIN_EMAILS);
    for (const adminUser of admins) {
      console.log(`Admin ready: ${adminUser.email} (${adminUser.uid}).`);
    }
  }

  // Overwriting EVERY account with one shared default is a demo convenience and
  // a rollout hazard, so it is opt-in: set SEED_RESET_PASSWORDS=true to enable.
  if (String(process.env.SEED_RESET_PASSWORDS || "").toLowerCase() === "true") {
    const accounts = await seedDefaultPasswords(DEFAULT_PASSWORD);
    console.log(`Default password set for ${accounts} account(s).`);
  } else {
    console.log("Skipping the shared default-password reset (set SEED_RESET_PASSWORDS=true to enable).");
  }

  console.log("Seed complete.");
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("Seed failed:", error);
    process.exit(1);
  });
