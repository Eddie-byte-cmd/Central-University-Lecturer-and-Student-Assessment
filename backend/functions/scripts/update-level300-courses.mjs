#!/usr/bin/env node
/**
 * One-off catalog update: replaces the placeholder IT and Computer Science
 * level-300 courses with the real timetable entries, against the LIVE catalog,
 * by signing in through the deployed REST API. No credentials are stored in
 * this file - they are read from the environment.
 *
 * PowerShell:
 *   $env:ADMIN_EMAIL="you@central.edu.gh"
 *   $env:ADMIN_PASSWORD="your-password"
 *   node backend/functions/scripts/update-level300-courses.mjs
 *
 * Optional: $env:API_BASE="https://cu-lsa.vercel.app" (default).
 */

const API_BASE = (process.env.API_BASE || "https://cu-lsa.vercel.app").replace(/\/+$/, "");
const EMAIL = process.env.ADMIN_EMAIL;
const PASSWORD = process.env.ADMIN_PASSWORD;

// The old placeholder level-300 courses to retire (IT and Computer Science).
const REMOVE = ["it302", "it305", "it307", "it309", "it311", "cs301", "cs308"];

// The real level-300 courses. `id` is derived from the code server-side.
const CREATE = [
  // Information Technology
  { code: "ITEC301", name: "Human-Computer Interaction", lecturer: "Dr. Seth Alornyo", department: "Information Technology", level: 300, room: "", time: "Thu · 3:00 PM – 5:00 PM", day: "Thursday", color: "mint" },
  { code: "ITEC303", name: "Software Engineering", lecturer: "Dr. Kingsford Obeng Kwakye", department: "Information Technology", level: 300, room: "", time: "Thu · 10:00 AM – 12:00 PM", day: "Thursday", color: "peach" },
  { code: "ITEC305", name: "Information Systems Project Management", lecturer: "Dr. Kingsford Obeng Kwakye", department: "Information Technology", level: 300, room: "", time: "Thu · 12:00 PM – 2:00 PM", day: "Thursday", color: "lavender" },
  { code: "ITEC311", name: "Advance Web Programming", lecturer: "Mr. Frimpong Bill Kissi", department: "Information Technology", level: 300, room: "", time: "Fri · 9:00 AM – 11:00 AM", day: "Friday", color: "blue" },
  { code: "ITEC313", name: "Cloud Computing and Communication", lecturer: "Mr. Charles Fomevor", department: "Information Technology", level: 300, room: "", time: "Wed · 12:30 PM – 3:00 PM", day: "Wednesday", color: "rose" },
  // Computer Science
  { code: "COMP301", name: "Data Structure & Algorithm", lecturer: "Mr. Emmanuel Kyei", department: "Computer Science", level: 300, room: "", time: "Wed · 12:00 PM – 2:00 PM", day: "Wednesday", color: "mint" },
  { code: "COMP303", name: "Operating System", lecturer: "Mr. Prince Modey", department: "Computer Science", level: 300, room: "", time: "Mon · 9:00 AM – 11:00 AM", day: "Monday", color: "peach" },
  { code: "COMP305", name: "Artificial Intelligence", lecturer: "Dr. George K. Agordzo", department: "Computer Science", level: 300, room: "", time: "Fri · 2:00 PM – 4:00 PM", day: "Friday", color: "lavender" },
  { code: "COMP309", name: "Intro. to Web Technology", lecturer: "Dr. Nana Baah Gyan", department: "Computer Science", level: 300, room: "", time: "Tue · 7:00 AM – 10:00 AM", day: "Tuesday", color: "blue" },
  { code: "COMP311", name: "Programming Languages", lecturer: "Mr. Justice Williams Asare", department: "Computer Science", level: 300, room: "", time: "Mon · 2:00 PM – 5:00 PM", day: "Monday", color: "rose" },
  { code: "COMP321", name: "Numerical Methods", lecturer: "Mr. Frederick Gardiner", department: "Computer Science", level: 300, room: "", time: "Tue · 11:00 AM – 2:00 PM", day: "Tuesday", color: "mint" }
];

const idFor = (code) => String(code).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

async function api(path, { method = "GET", token, body } = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let data;
  try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text }; }
  return { ok: res.ok, status: res.status, data };
}

async function main() {
  if (!EMAIL || !PASSWORD) {
    console.error("Set ADMIN_EMAIL and ADMIN_PASSWORD environment variables first.");
    process.exit(1);
  }

  const login = await api("/api/auth/login", { method: "POST", body: { email: EMAIL, password: PASSWORD } });
  if (!login.ok) {
    console.error(`Sign-in failed (${login.status}):`, login.data);
    process.exit(1);
  }
  if (login.data.role !== "Admin") {
    console.error(`That account is "${login.data.role}", not Admin. Use an administrator account.`);
    process.exit(1);
  }
  const token = login.data.idToken;
  console.log(`Signed in as ${EMAIL} against ${API_BASE}.`);

  for (const id of REMOVE) {
    const result = await api(`/api/courses/${id}`, { method: "DELETE", token });
    console.log(result.ok ? `  removed  ${id}` : `  skipped  ${id} (${result.status})`);
  }

  for (const course of CREATE) {
    const created = await api("/api/courses", { method: "POST", token, body: course });
    if (created.ok) { console.log(`  created  ${course.code}`); continue; }
    if (created.status === 409) {
      const patched = await api(`/api/courses/${idFor(course.code)}`, { method: "PATCH", token, body: course });
      console.log(patched.ok ? `  updated  ${course.code}` : `  failed   ${course.code} (${patched.status})`);
    } else {
      console.log(`  failed   ${course.code} (${created.status} ${JSON.stringify(created.data)})`);
    }
  }

  console.log("Catalog update complete.");
}

main().catch((error) => { console.error(error); process.exit(1); });
