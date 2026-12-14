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
 *
 * Uses Application Default Credentials against the real project, or the
 * Firebase emulators when FIRESTORE_EMULATOR_HOST / FIREBASE_AUTH_EMULATOR_HOST
 * are set. Re-running is safe: course counters are preserved.
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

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
const { semesterForDate } = require("../src/services/semester");
const {
  SEMESTERS,
  ADMIN_EMAILS,
  LECTURER_EMAILS,
  LECTURER_NAME,
  SCHOOL_EMAIL_DOMAIN,
  STUDENT_QUESTION_KEYS,
  LECTURER_QUESTION_KEYS,
  TAGS,
  ROLES,
  SCHOOL_NAME
} = require("../src/config");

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

  for (const course of seedCourses) {
    const ref = db.collection("courses").doc(course.id);
    const snapshot = await ref.get();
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
  }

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

// --- Evaluation fixtures ----------------------------------------------------
//
// Deterministic, realistic-looking evaluations so the admin and lecturer
// dashboards show real numbers straight after seeding. The generator is a pure
// function of the course catalog, so re-running produces identical documents.

/** Deterministic PRNG (mulberry32) so fixtures never drift between runs. */
function mulberry32(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(value) {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) | 0;
  }
  return hash >>> 0;
}

function pick(rand, list) {
  return list[Math.floor(rand() * list.length)];
}

/** Samples an integer 1-5 rating skewed towards the course's baseline quality. */
function sampleRating(rand, quality) {
  const excellent = Math.min(Math.max((quality - 3.0) / 2.0, 0.2), 0.85);
  const rest = 1 - excellent;
  const good = rest * 0.75;
  const average = rest * 0.18;
  const poor = rest * 0.07;
  const roll = rand();
  if (roll < poor) return rand() < 0.55 ? 1 : 2;
  if (roll < poor + average) return 3;
  if (roll < poor + average + good) return 4;
  return 5;
}

function sampleAnswers(rand, rating, keys) {
  const jitter = [0, 0, 0, 1, -1];
  const answers = {};
  for (const key of keys) {
    answers[key] = Math.min(5, Math.max(1, rating + pick(rand, jitter)));
  }
  return answers;
}

function sampleTags(rand, rating, type) {
  const pool = TAGS[type] || [];
  const count = rating >= 4 ? (rand() < 0.5 ? 1 : 0) : rand() < 0.7 ? 2 : 1;
  const chosen = new Set();
  while (chosen.size < count && pool.length) chosen.add(pick(rand, pool));
  return [...chosen];
}

const SUGGESTIONS = {
  high: [
    "Excellent delivery — the examples made the concepts click.",
    "Really enjoyed the pace and the practical demonstrations.",
    "The lecture notes were clear and easy to revise from.",
    "Loved the interactive session; keep it up.",
    ""
  ],
  mid: [
    "Good session overall, though a few points went by quickly.",
    "Could use more worked examples during class.",
    "The slides helped, but more discussion time would be nice.",
    ""
  ],
  low: [
    "Please slow down and share the slides beforehand.",
    "It was hard to follow the derivations; more reinforcement needed.",
    "More structure and a recap at the start of each session would help."
  ]
};

function randomDate(rand, start, end) {
  const startTime = Date.parse(`${start}T00:00:00Z`);
  const endTime = Date.parse(`${end}T00:00:00Z`);
  const time = startTime + Math.floor(rand() * (endTime - startTime + 1));
  return new Date(time).toISOString().slice(0, 10);
}

/** Builds the full set of seeded evaluation documents (pure, no I/O). */
function buildSeedEvaluations(now = new Date()) {
  const today = now.toISOString().slice(0, 10);
  const docs = [];

  for (const course of seedCourses) {
    const rand = mulberry32(hashString(course.id));
    const range = { start: "2025-08-01", end: today };

    SEMESTERS.forEach((semester, semesterIndex) => {
      const start = semester.start < range.start ? range.start : semester.start;
      const end = semester.end > today ? today : semester.end;
      if (end < start) return; // semester is entirely in the future

      const base = semesterIndex === 0 ? 22 : 12;
      const count = base + Math.floor(rand() * 8);

      for (let index = 0; index < count; index += 1) {
        const type = rand() < 0.75 ? "student" : "lecturer";
        const rating = sampleRating(rand, course.rating);
        const date = randomDate(rand, start, end);
        docs.push({
          id: `seed-${course.id}-${semesterIndex}-${index}`,
          clientId: null,
          type,
          courseId: course.id,
          course: course.name,
          courseCode: course.code,
          lecturer: course.lecturer,
          level: course.level,
          department: course.department,
          faculty: FACULTY,
          date,
          semester: semesterForDate(date),
          rating,
          answers: sampleAnswers(rand, rating, type === "student" ? STUDENT_QUESTION_KEYS : LECTURER_QUESTION_KEYS),
          tags: sampleTags(rand, rating, type),
          suggestion: pick(rand, rating >= 4 ? SUGGESTIONS.high : rating === 3 ? SUGGESTIONS.mid : SUGGESTIONS.low),
          source: "seed"
        });
      }
    });
  }

  return docs;
}

/** Writes the evaluation fixtures with stable ids so re-running is idempotent. */
async function seedEvaluations(db) {
  const docs = buildSeedEvaluations(new Date());
  let written = 0;

  for (let offset = 0; offset < docs.length; offset += 400) {
    const batch = db.batch();
    for (const doc of docs.slice(offset, offset + 400)) {
      batch.set(db.collection("evaluations").doc(doc.id), {
        ...doc,
        createdAt: admin.firestore.FieldValue.serverTimestamp()
      });
    }
    await batch.commit();
    written += Math.min(400, docs.length - offset);
  }

  return { count: docs.length, written };
}

/**
 * Creates (if missing) an auth user plus its profile document and role claim.
 * Existing accounts are reused, so re-running never resets a password.
 */
async function ensureAccount(email, { role, department = "", name, passwordEnv = "ADMIN_PASSWORD", label }) {
  const auth = admin.auth();
  let user;
  try {
    user = await auth.getUserByEmail(email);
  } catch (error) {
    if (error.code !== "auth/user-not-found") throw error;
    const password = process.env[passwordEnv] || `${crypto.randomBytes(9).toString("base64url")}Aa1!`;
    user = await auth.createUser({ email, password, displayName: name, emailVerified: false });
    console.log(`  created ${label} auth user "${email}" with temporary password: ${password}`);
  }

  await auth.setCustomUserClaims(user.uid, { role, department });
  await admin
    .firestore()
    .collection("users")
    .doc(user.uid)
    .set(
      {
        uid: user.uid,
        email,
        name: name || user.displayName || "Central University User",
        role,
        department,
        school: SCHOOL_NAME,
        disabled: false,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
      },
      { merge: true }
    );
  return user.uid;
}

function ensureAdmin(email) {
  return ensureAccount(email, { role: ROLES.ADMIN, department: "", name: "Faculty Office", label: "admin" });
}

function ensureLecturer(email, name) {
  return ensureAccount(email, { role: ROLES.LECTURER, department: "", name, label: "lecturer" });
}

async function main() {
  const db = admin.firestore();

  const courses = await seedCourseCatalog(db);
  console.log(`Courses: ${courses.created} created, ${courses.updated} updated.`);

  const semesters = await seedSemesters(db);
  console.log(`Semesters: ${semesters} upserted.`);

  const evaluations = await seedEvaluations(db);
  console.log(`Evaluations: ${evaluations.written} fixtures written.`);

  if (!ADMIN_EMAILS.length) {
    console.log('No admins seeded. Set ADMIN_EMAILS in functions/.env (e.g. "admin@central.edu.gh") and re-run.');
  } else {
    for (const email of ADMIN_EMAILS) {
      const uid = await ensureAdmin(email);
      console.log(`Admin ready: ${email} (${uid}).`);
    }
  }

  // A demo lecturer whose name matches the seeded IT 302 evaluations, so the
  // lecturer feedback dashboard has data out of the box.
  const lecturerEmail = LECTURER_EMAILS[0] || `lecturer@${SCHOOL_EMAIL_DOMAIN}`;
  const lecturerName = LECTURER_NAME || seedCourses[0].lecturer;
  const lecturerUid = await ensureLecturer(lecturerEmail, lecturerName);
  console.log(`Lecturer ready: ${lecturerEmail} (${lecturerName}) (${lecturerUid}).`);

  console.log("Seed complete.");
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("Seed failed:", error);
    process.exit(1);
  });
