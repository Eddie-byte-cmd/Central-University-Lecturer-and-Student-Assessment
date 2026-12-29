import { courses, initialReviews, questions, classQuestions, accounts as accountFixtures } from "../../data.js";
import { reviewStore } from "../../storage.js";
import { hasBackend, getToken, clearSession, userKey, me, getCourses, createCourse, updateCourse, deleteCourse, listAdminUsers, setUserApproval, getAnalyticsReviews } from "../../api.js";
import { mountProfile, paintAvatar } from "../../auth.js?v=43";
import { seedAdmins, listAdmins, loginLog, removeAdmin, isPrivilegedAdmin } from "./admin-db.js";

const content = document.querySelector("#view-content");
const modalRoot = document.querySelector("#modal-root");
const toastRegion = document.querySelector("#toast-region");
const app = document.querySelector("#app");

const TABS = [
  ["overview", "Overview"],
  ["analytics", "Analytics & reports"],
  ["courses", "Courses"],
  ["reviews", "Review moderation"],
  ["users", "Users & roles"],
  ["access", "Admin access"]
];

const state = {
  view: "admin",
  tab: "overview",
  selectedSemester: "2026-27 · Semester 1",
  search: "",
  typeFilter: "all",
  levelFilter: "all",
  adminSearch: "",
  adminLevelFilter: "all",
  adminDeptFilter: "all",
  adminTypeFilter: "all",
  adminStatusFilter: "all",
  adminRoleFilter: "all",
  lecturerStatusFilter: "all",
  // Lecturer accounts awaiting (or cleared for) approval, read from the backend.
  lecturers: [],
  moderation: {},
  accounts: accountFixtures.map(account => ({ ...account })),
  reviews: [],
  analytics: null,
  currentUser: JSON.parse(localStorage.getItem(userKey()) || "null")
};

const fmt = value => new Intl.NumberFormat("en-GH").format(value);
const mean = values => values.length ? values.reduce((total, value) => total + value, 0) / values.length : 0;
const average = values => mean(values).toFixed(1);
const initials = name => name.split(/\s+/).slice(-2).map(part => part[0]).join("").toUpperCase();
const fmtDateTime = value => {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
};
const safe = value => String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
function icon(name) {
  const icons = { arrow: "↗", chevron: "⌄", search: "⌕", filter: "≡", plus: "+", calendar: "▦", refresh: "↻" };
  return icons[name] || "·";
}
function header(eyebrow, title, description, actions = "") {
  return `<div class="page-heading"><div><div class="eyebrow">${eyebrow}</div><h1>${title}</h1><p>${description}</p></div><div class="heading-actions">${actions}</div></div>`;
}
const semesterRanges = {
  "2026-27 · Semester 1": ["2026-08-01", "2027-01-31"],
  "2025-26 · Semester 2": ["2026-01-01", "2026-07-31"],
  "2025-26 · Semester 1": ["2025-08-01", "2025-12-31"]
};
// Newest-first, so the following entry is always the previous semester.
const SEMESTER_ORDER = Object.keys(semesterRanges);
const reviewsInSemester = semester => {
  const range = semesterRanges[semester];
  if (!range) return [];
  const [start, end] = range;
  return state.reviews.filter(review => review.date >= start && review.date <= end);
};
const semesterReviews = () => reviewsInSemester(state.selectedSemester);
const previousSemester = () => {
  const position = SEMESTER_ORDER.indexOf(state.selectedSemester);
  return position >= 0 && position < SEMESTER_ORDER.length - 1 ? SEMESTER_ORDER[position + 1] : null;
};
// Anchors the timeline charts to the month of a set's most recent review.
function chartAnchor(reviews) {
  const latest = reviews.reduce((value, review) => (review.date > value ? review.date : value), "");
  return latest ? new Date(`${latest}T12:00:00`) : new Date();
}
// Per-calendar-month counts for `months` months ending with the anchor month.
function monthlyCounts(months, reviews, anchor = new Date()) {
  const buckets = Array.from({ length: months }, (_, offset) => {
    const date = new Date(anchor.getFullYear(), anchor.getMonth() - (months - 1 - offset), 1);
    return { key: `${date.getFullYear()}-${date.getMonth()}`, label: date.toLocaleDateString("en-GB", { month: "short" }), student: 0, lecturer: 0, low: 0, ratingSum: 0, rated: 0 };
  });
  const position = new Map(buckets.map((bucket, index) => [bucket.key, index]));
  reviews.forEach(review => {
    const date = new Date(`${review.date}T12:00:00`);
    const index = position.get(`${date.getFullYear()}-${date.getMonth()}`);
    if (index === undefined) return;
    const bucket = buckets[index];
    if (review.type === "student") bucket.student += 1; else bucket.lecturer += 1;
    if (Number(review.rating) > 0) {
      bucket.ratingSum += Number(review.rating);
      bucket.rated += 1;
      if (Number(review.rating) < 2.5) bucket.low += 1;
    }
  });
  return buckets;
}
// Six-month series for a review set, anchored to its most recent review.
const overviewMonths = reviews => monthlyCounts(6, reviews, chartAnchor(reviews));
// Rounds up to a multiple of four so the axis ticks stay whole numbers.
const axisMax = value => Math.max(4, Math.ceil(value / 4) * 4);
// Splits reviews into the four rating bands shown on the dashboard.
function ratingBands(reviews) {
  const rated = reviews.filter(review => Number(review.rating) > 0);
  const definitions = [
    { key: "excellent", label: "Excellent", test: value => value >= 4.5 },
    { key: "good", label: "Good", test: value => value >= 3.5 && value < 4.5 },
    { key: "average", label: "Average", test: value => value >= 2.5 && value < 3.5 },
    { key: "low", label: "Needs work", test: value => value < 2.5 }
  ];
  const rows = definitions.map(band => ({ ...band, count: rated.filter(review => band.test(Number(review.rating))).length }));
  rows.forEach(row => { row.percent = rated.length ? Math.round((row.count / rated.length) * 100) : 0; });
  // Nudge the largest band so the percentages always total 100.
  const drift = 100 - rows.reduce((sum, row) => sum + row.percent, 0);
  if (rated.length && drift) {
    const largest = rows.reduce((max, row) => (row.count > max.count ? row : max), rows[0]);
    largest.percent += drift;
  }
  return { rows, total: rated.length };
}
// Change badge for a KPI, blank-safe when there is no prior semester to compare.
function deltaBadge(current, previous) {
  if (!previous) return current ? `<small><b class="positive-text">New</b> this semester</small>` : `<small>No reviews yet</small>`;
  const change = ((current - previous) / previous) * 100;
  const rounded = Math.abs(change) < 0.05 ? 0 : change;
  const className = rounded >= 0 ? "positive-text" : "warning-text";
  return `<small><b class="${className}">${rounded > 0 ? "+" : ""}${rounded.toFixed(1)}%</b> vs last semester</small>`;
}
// Point-change badge for the average-rating KPI.
function ratingDeltaBadge(current, previous) {
  if (!previous) return `<small>No prior rating</small>`;
  const change = Number((current - previous).toFixed(1));
  if (!change) return `<small>Held steady</small>`;
  const className = change > 0 ? "positive-text" : "warning-text";
  return `<small><b class="${className}">${change > 0 ? "+" : ""}${change.toFixed(1)}</b> vs last semester</small>`;
}

// --- Persistence (frontend-only, localStorage backed) ----------------------
const ADMIN_KEYS = { courses: "cu-admin-courses", accounts: "cu-admin-accounts", moderation: "cu-admin-moderation" };
const adminStore = {
  read(key, fallback) {
    try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; }
    catch (error) { return fallback; }
  },
  write(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); }
    catch (error) { console.warn("Admin changes could not be saved on this device.", error); }
  }
};
const slug = value => String(value).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
function downloadCsv(filename, rows) {
  const csv = rows.map(row => row.map(value => `"${String(value ?? "").replace(/"/g, '""')}"`).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url; link.download = filename; link.click(); URL.revokeObjectURL(url);
}
// Restores any catalog/account/moderation edits made in this portal.
function applyAdminOverrides() {
  const savedAccounts = adminStore.read(ADMIN_KEYS.accounts, null);
  if (Array.isArray(savedAccounts) && savedAccounts.length) state.accounts = savedAccounts;
  const savedModeration = adminStore.read(ADMIN_KEYS.moderation, null);
  if (savedModeration && typeof savedModeration === "object") state.moderation = savedModeration;
  const savedCourses = adminStore.read(ADMIN_KEYS.courses, null);
  if (Array.isArray(savedCourses) && savedCourses.length) courses.splice(0, courses.length, ...savedCourses);
}

// Replaces the bundled sample catalog with the shared backend catalog so every
// admin edit works against the same courses the student and lecturer see.
async function loadCatalog() {
  if (!hasBackend() || !getToken()) return;
  try {
    const data = await getCourses();
    if (data && Array.isArray(data.courses) && data.courses.length) {
      courses.splice(0, courses.length, ...data.courses);
      adminStore.write(ADMIN_KEYS.courses, courses);
    }
  } catch (error) {
    console.warn("Shared course catalog unavailable; using the bundled sample.", error);
  }
}

// Lecturer self-service sign-ups arrive in a "pending" state and stay locked
// out of the platform until a faculty administrator approves them. The queue is
// read from the backend, so every administrator sees the same accounts no
// matter which device they sign in from.
async function loadLecturerApprovals() {
  if (!hasBackend() || !getToken()) return;
  try {
    const data = await listAdminUsers({ role: "Lecturer" });
    state.lecturers = data && Array.isArray(data.users) ? data.users : [];
  } catch (error) {
    console.warn("Lecturer approval queue unavailable.", error);
  }
}

async function loadReviews() {
  // With a live admin session every figure comes from the canonical evaluations
  // the students and lecturers actually submitted, so the statistics reflect
  // the whole faculty rather than just this browser. The local store (and the
  // sample fixtures) are only used when the portal runs without a backend.
  if (hasBackend() && getToken()) {
    try {
      const data = await getAnalyticsReviews({ limit: 1000 });
      state.reviews = data && Array.isArray(data.reviews) ? data.reviews : [];
    } catch (error) {
      console.error("Could not load evaluations from the server.", error);
      state.reviews = [];
      toast("Evaluations could not be loaded from the server.", "error");
    }
    return;
  }
  try {
    const saved = await reviewStore.all();
    state.reviews = [...initialReviews, ...saved.filter(review => !initialReviews.some(existing => existing.id === review.id))];
  } catch (error) {
    console.error("Could not load locally saved evaluations.", error);
    state.reviews = [...initialReviews];
    toast("Saved evaluations could not be opened on this device.", "error");
  }
}

function toast(message, kind = "success") {
  const item = document.createElement("div");
  item.className = `toast ${kind}`;
  item.innerHTML = `<span>${kind === "success" ? "✓" : "!"}</span>${safe(message)}`;
  toastRegion.append(item);
  window.setTimeout(() => item.remove(), 3900);
}

function setUser(name, role, email, avatar = "") {
  state.currentUser = { name, role, email, avatar };
  localStorage.setItem(userKey(), JSON.stringify(state.currentUser));
  const nameEl = document.querySelector("#user-name");
  const roleEl = document.querySelector("#user-role");
  const avatarEl = document.querySelector("#user-avatar");
  const menuAvatar = document.querySelector(".profile-menu-avatar");
  const menuName = document.querySelector(".profile-menu-name");
  const menuRole = document.querySelector(".profile-menu-role");
  const topAvatar = document.querySelector(".top-avatar");
  const roleLabel = role === "Admin" ? "Administrator" : `${role} account`;
  if (nameEl) nameEl.textContent = name;
  if (roleEl) roleEl.textContent = roleLabel;
  [avatarEl, menuAvatar, topAvatar].forEach(node => { if (!node) { return; } node.textContent = initials(name); paintAvatar(node, avatar); });
  if (menuName) menuName.textContent = name;
  if (menuRole) menuRole.textContent = roleLabel;
}

function deriveName(email) {
  const prefix = String(email || "").split("@")[0] || "";
  const name = prefix.split(/[._-]/).filter(Boolean).map(part => part.charAt(0).toUpperCase() + part.slice(1)).join(" ").trim();
  return name || "Central University User";
}

// Verifies a stored session with the backend and hydrates the user profile.
async function restoreSession() {
  if (!hasBackend() || !getToken()) return;
  try {
    const profile = await me();
    // This portal is for administrators only: never adopt a student/lecturer
    // session, even if one leaked into this namespace.
    if (profile.role !== "Admin") {
      clearSession();
      state.currentUser = null;
      localStorage.removeItem(userKey());
      return;
    }
    state.currentUser = {
      name: profile.name || deriveName(profile.email),
      role: profile.role,
      email: profile.email || "",
      avatar: profile.avatar || ""
    };
    localStorage.setItem(userKey(), JSON.stringify(state.currentUser));
  } catch (error) {
    if (error && error.status === 401) {
      clearSession();
      state.currentUser = null;
      localStorage.removeItem(userKey());
    } else {
      console.warn("Could not verify the stored session; continuing with cached profile.", error);
    }
  }
}

function signOut() {
  clearSession();
  state.currentUser = null;
  localStorage.removeItem(userKey());
  modalRoot.innerHTML = "";
  toast("You have been signed out.");
  window.location.href = "./admin-entry.html";
}

function closeModal() {
  modalRoot.innerHTML = "";
  if (!state.currentUser || state.currentUser.role !== "Admin") window.location.href = "./admin-entry.html";
}

// --- Header + tab shell ----------------------------------------------------
function adminHeaderMeta(tab) {
  if (tab === "analytics") return ["FACULTY ANALYTICS", "Reports & trends.", "A grounded view of every evaluation recorded this semester.", `<button class="button button-outline" data-action="admin-export-reviews">Export CSV</button><button class="button button-primary" data-action="admin-print">Print report</button>`];
  if (tab === "courses") return ["CATALOG", "Courses & lecturers.", "Add, edit or retire courses in the university catalog.", `<button class="button button-primary" data-action="admin-add-course">${icon("plus")} Add course</button>`];
  if (tab === "reviews") return ["MODERATION", "Review moderation.", "Review anonymised feedback and track follow-up on classes that need attention.", `<button class="button button-outline" data-action="admin-export-reviews">Export CSV</button>`];
  if (tab === "users") return ["ACCESS", "Users & roles.", "Manage accounts and role assignments across the university.", `<button class="button button-primary" data-action="admin-add-user">${icon("plus")} Add user</button>`];
  if (tab === "access") return ["SECURITY", "Admin access.", "Review the administrator directory and every administrator sign-in saved on this device.", `<button class="button button-outline" data-action="admin-export-logins">Export log</button>`];
  return ["FACULTY OVERVIEW", "Good morning, Faculty Office.", "A pulse on teaching and learning across Central University.", `<label class="select-wrap">${icon("calendar")}<select id="semester-select"><option value="2026-27 · Semester 1" ${state.selectedSemester === "2026-27 · Semester 1" ? "selected" : ""}>2026-27 · Semester 1</option><option value="2025-26 · Semester 2" ${state.selectedSemester === "2025-26 · Semester 2" ? "selected" : ""}>2025-26 · Semester 2</option><option value="2025-26 · Semester 1" ${state.selectedSemester === "2025-26 · Semester 1" ? "selected" : ""}>2025-26 · Semester 1</option></select></label><button class="button button-outline" data-action="admin-refresh">${icon("refresh")} Refresh</button><button class="button button-primary" data-action="export">Export report</button>`];
}

function adminView() {
  const body = state.tab === "analytics" ? adminAnalytics()
    : state.tab === "courses" ? adminCourses()
    : state.tab === "reviews" ? adminReviews()
    : state.tab === "users" ? adminUsers()
    : state.tab === "access" ? adminAccess()
    : adminOverview();
  const [eyebrow, title, subtitle, actions] = adminHeaderMeta(state.tab);
  return `${header(eyebrow, title, subtitle, actions)}${body}`;
}

function adminOverview() {
  const currentReviews = semesterReviews();
  const priorReviews = previousSemester() ? reviewsInSemester(previousSemester()) : [];
  const studentReviews = currentReviews.filter(review => review.type === "student");
  const lecturerReviews = currentReviews.filter(review => review.type === "lecturer");
  const ratedReviews = currentReviews.filter(review => Number(review.rating) > 0);
  const flagged = currentReviews.filter(review => Number(review.rating) < 2.5);
  const analytics = state.analytics;
  // Prefer server-computed KPIs; otherwise derive every figure from the reviews.
  const studentCount = analytics ? analytics.studentReviews : studentReviews.length;
  const lecturerCount = analytics ? analytics.lecturerReviews : lecturerReviews.length;
  const overallRating = analytics ? Number(analytics.averageRating) : (ratedReviews.length ? Number(average(ratedReviews.map(review => review.rating))) : 0);
  const attentionCount = analytics ? analytics.needsAttention : flagged.length;
  const priorStudent = priorReviews.filter(review => review.type === "student").length;
  const priorLecturer = priorReviews.filter(review => review.type === "lecturer").length;
  const priorRated = priorReviews.filter(review => Number(review.rating) > 0);
  const priorRating = priorRated.length ? Number(average(priorRated.map(review => review.rating))) : 0;
  const months = overviewMonths(currentReviews);
  const bands = ratingBands(currentReviews);
  const ratingDisplay = ratedReviews.length ? overallRating.toFixed(1) : "—";
  const levelRows = analytics && Array.isArray(analytics.levels) && analytics.levels.length
    ? analytics.levels
    : [100, 200, 300, 400].map(level => {
        const levelReviews = currentReviews.filter(review => Number(review.level) === level);
        return { level, count: levelReviews.length, score: levelReviews.length ? Number(average(levelReviews.map(review => review.rating))) : null };
      });
  return `<section class="admin-kpis"><article class="kpi-card"><div><span>STUDENT REVIEWS</span></div><strong>${fmt(studentCount)}</strong>${deltaBadge(studentCount, priorStudent)}<div class="kpi-spark">${sparkline(months.map(month => month.student))}</div></article><article class="kpi-card"><div><span>LECTURER REVIEWS</span></div><strong>${fmt(lecturerCount)}</strong>${deltaBadge(lecturerCount, priorLecturer)}<div class="kpi-spark">${sparkline(months.map(month => month.lecturer))}</div></article><article class="kpi-card"><div><span>AVERAGE RATING</span></div><strong>${ratingDisplay}<small class="kpi-outof">/ 5</small></strong>${ratingDeltaBadge(overallRating, priorRating)}<div class="kpi-spark">${sparkline(months.map(month => month.rated ? month.ratingSum / month.rated : 0))}</div></article><article class="kpi-card warning-kpi"><div><span>NEEDS ATTENTION</span></div><strong>${String(attentionCount).padStart(2,"0")}<small class="kpi-outof"> reviews</small></strong><small><b class="warning-text">Below 2.5 rating</b></small><div class="kpi-spark">${sparkline(months.map(month => month.low))}</div></article></section>
    <section class="admin-charts"><article class="panel trend-panel"><div class="panel-heading"><div><div class="eyebrow">REVIEW ACTIVITY</div><h2>Feedback over time</h2></div><select class="quiet-select" id="chart-range"><option>Last 6 months</option><option>This semester</option></select></div>${trendChart()}</article><article class="panel distribution-panel"><div class="panel-heading"><div><div class="eyebrow">ALL REVIEWS</div><h2>Rating distribution</h2></div><button class="more-button">···</button></div><div class="distribution-layout">${donutChart(overallRating, bands)}<div class="distribution-legend">${bands.rows.map(band => `<span><i class="legend-dot ${band.key}"></i> ${band.label} <b>${band.percent}%</b></span>`).join("")}</div></div></article></section>
    <section class="section-block admin-levels"><div class="section-heading"><div><div class="eyebrow">ACADEMIC PROGRESS</div><h2>Level progress reports</h2></div><button class="text-button" data-action="level-report">Full report ${icon("arrow")}</button></div><div class="level-progress">${levelRows.map(entry=>{const count=entry.count;const score=entry.score;return `<article class="level-card"><div><span>LEVEL ${entry.level}</span><span class="level-badge">${count ? `${count} reviews` : "—"}</span></div><strong>${count && score ? Number(score).toFixed(1) : "—"}<small> / 5.0</small></strong><div class="progress-track"><span style="width:${count && score ? Number(score)*20 : 6}%"></span></div><small class="progress-caption">${count ? "Review coverage developing" : "Awaiting semester reviews"}</small></article>`}).join("")}</div></section>
    <section class="section-block"><div class="section-heading"><div><div class="eyebrow">RECENT FEEDBACK</div><h2>Review activity</h2></div><button class="text-button" data-action="student-details">View all activity ${icon("arrow")}</button></div><div class="review-panels"><article class="review-panel"><div class="review-panel-heading"><div><h3>Student to lecturer</h3><p>${fmt(studentCount)} reviews this semester</p></div><button class="text-button" data-action="student-details">View details ${icon("arrow")}</button></div>${studentReviews.slice(0,3).map(reviewRow).join("")}</article><article class="review-panel"><div class="review-panel-heading"><div><h3>Lecturer to class</h3><p>${fmt(lecturerCount)} reviews this semester</p></div><button class="text-button" data-action="lecturer-details">View details ${icon("arrow")}</button></div>${lecturerReviews.slice(0,3).map(reviewRow).join("")}</article></div></section>`;
}

function sparkline(values) {
  const max = Math.max(1, ...values);
  const step = values.length > 1 ? 120 / (values.length - 1) : 0;
  const points = values.map((value, index) => `${(index * step).toFixed(1)},${(30 - (value / max) * 26).toFixed(1)}`).join(" ");
  return `<svg viewBox="0 0 120 34" preserveAspectRatio="none" aria-hidden="true"><polyline points="${points}" fill="none" stroke="currentColor" stroke-width="2"/></svg>`;
}
// Draws a trend line across the 650×200 chart canvas for a series of counts.
function trendLine(values, max, close = false) {
  const step = values.length > 1 ? 650 / (values.length - 1) : 0;
  const path = values.map((value, index) => `${index === 0 ? "M" : "L"}${(index * step).toFixed(1)} ${(200 - (value / max) * 178).toFixed(1)}`).join(" ");
  return close ? `${path} L650 200 L0 200 Z` : path;
}
function trendChart() {
  const months = overviewMonths(semesterReviews());
  const peak = Math.max(1, ...months.map(month => Math.max(month.student, month.lecturer)));
  const max = axisMax(peak);
  const axisLabels = [max, max * 0.75, max * 0.5, max * 0.25, 0].map(value => fmt(Math.round(value)));
  const total = months.reduce((sum, month) => sum + month.student + month.lecturer, 0);
  return `<div class="chart-legend"><span><i class="legend-dot crimson"></i> Student reviews</span><span><i class="legend-dot lavender-dot"></i> Lecturer reviews</span><span class="chart-total">Total <strong>${fmt(total)}</strong></span></div><div class="trend-chart"><div class="chart-y-labels">${axisLabels.map(label => `<span>${label}</span>`).join("")}</div><div class="chart-main"><div class="chart-grid">${Array.from({length:5},()=>"<i></i>").join("")}</div><svg viewBox="0 0 650 200" preserveAspectRatio="none" class="chart-lines"><defs><linearGradient id="chart-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#c81e2b" stop-opacity=".16"/><stop offset="1" stop-color="#c81e2b" stop-opacity="0"/></linearGradient></defs><path d="${trendLine(months.map(month => month.student), max, true)}" fill="url(#chart-fill)"/><path d="${trendLine(months.map(month => month.student), max)}" fill="none" stroke="#c81e2b" stroke-width="3"/><path d="${trendLine(months.map(month => month.lecturer), max)}" fill="none" stroke="#a9a2c3" stroke-width="2.5" stroke-dasharray="6 6"/></svg><div class="chart-x-labels">${months.map(month => `<span>${month.label}</span>`).join("")}</div></div></div>`;
}
// Renders the average-rating ring with a slice per rating band.
function donutChart(rating, bands) {
  const palette = { excellent: "#c81e2b", good: "#dd9ba2", average: "#eac48b", low: "#e8e8ec" };
  let cursor = 0;
  const stops = bands.rows.map(band => {
    const start = cursor;
    cursor += band.percent;
    return `${palette[band.key]} ${start}% ${cursor}%`;
  }).join(",");
  const ring = bands.total ? `conic-gradient(${stops})` : "conic-gradient(#e8e8ec 0 100%)";
  return `<div class="donut" style="background:${ring}"><div><strong>${bands.total ? rating.toFixed(1) : "—"}</strong><small>out of 5.0</small></div></div>`;
}

// --- Sections --------------------------------------------------------------
function saveCatalog() { adminStore.write(ADMIN_KEYS.courses, courses); }
function saveAccounts() { adminStore.write(ADMIN_KEYS.accounts, state.accounts); }
function saveModeration() { adminStore.write(ADMIN_KEYS.moderation, state.moderation); }

// --- Catalog sync (mirror edits into the shared backend catalog) -----------
// Level 100 is the first year of study, 400 the final year.
const YEARS = [100, 200, 300, 400];
const DEPARTMENTS = ["Computer Science", "Information Technology", "Civil Engineering"];

function courseFields(course) {
  return {
    id: course.id,
    code: course.code,
    name: course.name,
    lecturer: course.lecturer,
    department: course.department,
    level: Number(course.level),
    room: course.room || "",
    time: course.time || ""
  };
}

// The portal always updates its local copy first; when it is connected to the
// API the change is also written to the shared catalog so the student and
// lecturer portals pick it up.
async function syncCatalog(action, course) {
  if (!hasBackend() || !getToken()) return;
  try {
    if (action === "create") await createCourse(courseFields(course));
    else if (action === "update") await updateCourse(course.id, courseFields(course));
    else if (action === "delete") await deleteCourse(course.id);
  } catch (error) {
    if (error && error.status === 403) toast("Only administrators can change the shared catalog.", "error");
    else console.warn("Catalog change saved on this device but not on the server.", error);
  }
}

// Moves a course to another year of study and mirrors the change to the catalog.
function changeCourseYear(course, level) {
  if (!course || !YEARS.includes(level) || Number(course.level) === level) return;
  course.level = level;
  saveCatalog();
  refresh();
  toast(`${course.code} moved to Year ${level / 100}.`);
  syncCatalog("update", course);
}

// Moves a course to another department and mirrors the change to the catalog.
function changeCourseDepartment(course, department) {
  if (!course || !department || course.department === department) return;
  course.department = department;
  saveCatalog();
  refresh();
  toast(`${course.code} moved to ${department}.`);
  syncCatalog("update", course);
}

// Assigns a different lecturer to a course and mirrors the change to the catalog.
function changeCourseLecturer(course, lecturer) {
  const name = String(lecturer || "").trim();
  if (!course || !name || course.lecturer === name) return;
  course.lecturer = name;
  course.initials = initials(name);
  saveCatalog();
  refresh();
  toast(`${course.code} lecturer set to ${name}.`);
  syncCatalog("update", course);
}

function adminAnalytics() {
  const currentReviews = semesterReviews();
  const rated = currentReviews.filter(review => Number(review.rating) > 0);
  const overall = rated.length ? rated.reduce((total, review) => total + Number(review.rating), 0) / rated.length : 0;
  const distribution = [5, 4, 3, 2, 1].map(star => ({ star, count: currentReviews.filter(review => Math.round(Number(review.rating)) === star).length }));
  const maxDistribution = Math.max(1, ...distribution.map(item => item.count));
  const byLevel = [100, 200, 300, 400].map(level => {
    const rows = currentReviews.filter(review => Number(review.level) === level);
    const levelRated = rows.filter(review => Number(review.rating) > 0);
    return { level, count: rows.length, score: levelRated.length ? levelRated.reduce((total, review) => total + Number(review.rating), 0) / levelRated.length : null };
  });
  const maxLevelCount = Math.max(1, ...byLevel.map(item => item.count));
  const grouped = key => [...new Set(currentReviews.map(review => review[key]))].map(value => {
    const rows = currentReviews.filter(review => review[key] === value);
    return { label: value, course: rows[0].course, count: rows.length, score: rows.reduce((total, review) => total + Number(review.rating), 0) / rows.length };
  }).filter(item => item.label).sort((a, b) => b.score - a.score);
  const courseStats = grouped("courseCode");
  const lecturerStats = grouped("lecturer");
  const needsAttention = currentReviews.filter(review => Number(review.rating) < 2.5);
  return `<section class="admin-kpis"><article class="kpi-card"><div><span>TOTAL REVIEWS</span></div><strong>${fmt(currentReviews.length)}</strong><small>${safe(state.selectedSemester)}</small></article><article class="kpi-card"><div><span>AVERAGE RATING</span></div><strong>${currentReviews.length ? overall.toFixed(1) : "—"}<small class="kpi-outof">/ 5</small></strong><small>across all levels</small></article><article class="kpi-card"><div><span>COURSES TRACKED</span></div><strong>${courseStats.length}</strong><small>with recorded feedback</small></article><article class="kpi-card warning-kpi"><div><span>NEEDS ATTENTION</span></div><strong>${String(needsAttention.length).padStart(2, "0")}<small class="kpi-outof"> reviews</small></strong><small><b class="warning-text">Below 2.5 rating</b></small></article></section>
    <section class="detail-breakdowns admin-analytics"><article class="panel breakdown-panel"><div class="eyebrow">DISTRIBUTION</div><h2>Rating spread</h2>${distribution.map(item => `<div class="rating-distribution-row"><span>${item.star} <i>★</i></span><div class="progress-track"><span style="width:${item.count / maxDistribution * 100}%"></span></div><b>${item.count}</b></div>`).join("")}</article><article class="panel breakdown-panel"><div class="eyebrow">BY LEVEL</div><h2>Coverage & score</h2>${byLevel.map(item => `<div class="rating-distribution-row"><span>L${item.level}</span><div class="progress-track"><span style="width:${item.count / maxLevelCount * 100}%"></span></div><b>${item.count ? `${item.count} · ${item.score.toFixed(1)}` : "—"}</b></div>`).join("")}</article></section>
    <section class="detail-breakdowns"><article class="panel breakdown-panel"><div class="eyebrow">COURSE LEADERBOARD</div><h2>By average rating</h2>${courseStats.length ? courseStats.map((item, index) => `<div class="leaderboard-row"><span class="leaderboard-rank">${index + 1}</span><div class="leaderboard-copy"><strong>${safe(item.label)}</strong><small>${safe(item.course || "")} · ${item.count} review${item.count === 1 ? "" : "s"}</small></div><b>${item.score.toFixed(1)}</b></div>`).join("") : `<p class="empty-state">No reviews recorded yet.</p>`}</article><article class="panel breakdown-panel"><div class="eyebrow">LECTURER LEADERBOARD</div><h2>By average rating</h2>${lecturerStats.length ? lecturerStats.map((item, index) => `<div class="leaderboard-row"><span class="leaderboard-rank">${index + 1}</span><div class="leaderboard-copy"><strong>${safe(item.label)}</strong><small>${item.count} review${item.count === 1 ? "" : "s"}</small></div><b>${item.score.toFixed(1)}</b></div>`).join("") : `<p class="empty-state">No reviews recorded yet.</p>`}</article></section>`;
}

function adminCourses() {
  const level = state.adminLevelFilter;
  const department = state.adminDeptFilter;
  const query = state.adminSearch.trim().toLowerCase();
  const rows = courses.filter(course =>
    (department === "all" || course.department === department) &&
    (level === "all" || String(course.level) === level) &&
    `${course.code} ${course.name} ${course.lecturer} ${course.department}`.toLowerCase().includes(query)
  );
  const deptTabs = [["all", "All departments"], ...DEPARTMENTS.map(value => [value, value])].map(([value, label]) =>
    `<button class="admin-tab ${department === value ? "selected" : ""}" data-action="admin-dept" data-dept="${safe(value)}">${safe(label)}</button>`
  ).join("");
  return `<div class="admin-tabs" role="tablist">${deptTabs}</div>
    <div class="admin-toolbar"><label class="search-box">${icon("search")}<input type="search" class="admin-search" id="admin-course-search" placeholder="Search courses or lecturers..." value="${safe(state.adminSearch)}"></label><label class="select-wrap">${icon("filter")}<select id="admin-course-level"><option value="all">All levels</option>${YEARS.map(value => `<option value="${value}" ${level === String(value) ? "selected" : ""}>Level ${value}</option>`).join("")}</select></label><span class="admin-count">${rows.length} of ${courses.length} courses</span></div>
    <section class="detail-table panel admin-table-wrap"><div class="table-wrap"><table class="table-cards"><thead><tr><th>CODE</th><th>COURSE</th><th>LECTURER</th><th>DEPARTMENT</th><th>LEVEL</th><th>SCHEDULE</th><th></th></tr></thead><tbody>${rows.map(course => `<tr><td data-label="Code"><strong>${safe(course.code)}</strong></td><td data-label="Course">${safe(course.name)}<small>${safe(course.room || "")}</small></td><td data-label="Lecturer"><input class="catalog-input" data-action="admin-course-lecturer" data-id="${course.id}" value="${safe(course.lecturer)}" aria-label="Lecturer for ${safe(course.code)}" placeholder="Lecturer name"></td><td data-label="Department"><select class="catalog-select" data-action="admin-course-department" data-id="${course.id}" aria-label="Department for ${safe(course.code)}">${DEPARTMENTS.map(value => `<option value="${safe(value)}" ${course.department === value ? "selected" : ""}>${safe(value)}</option>`).join("")}</select></td><td data-label="Level"><select class="catalog-select" data-action="admin-course-level" data-id="${course.id}" aria-label="Level for ${safe(course.code)}">${YEARS.map(value => `<option value="${value}" ${Number(course.level) === value ? "selected" : ""}>Level ${value}</option>`).join("")}</select></td><td data-label="Schedule">${safe(course.time || "—")}</td><td class="admin-row-actions"><button class="icon-button" data-action="admin-edit-course" data-id="${course.id}" aria-label="Edit ${safe(course.code)}" title="Edit">✎</button><button class="icon-button danger" data-action="admin-delete-course" data-id="${course.id}" aria-label="Delete ${safe(course.code)}" title="Delete">×</button></td></tr>`).join("") || `<tr><td colspan="7" class="empty-state">No courses match your filters.</td></tr>`}</tbody></table></div></section>`;
}

function adminReviews() {
  const level = state.adminLevelFilter;
  const type = state.adminTypeFilter;
  const status = state.adminStatusFilter;
  const query = state.adminSearch.trim().toLowerCase();
  const statusFor = review => (state.moderation[review.id]?.status) || (Number(review.rating) < 2.5 ? "follow-up" : "new");
  const rows = state.reviews.filter(review =>
    (level === "all" || String(review.level) === level) &&
    (type === "all" || review.type === type) &&
    (status === "all" || statusFor(review) === status) &&
    `${review.course} ${review.courseCode} ${review.lecturer}`.toLowerCase().includes(query)
  );
  const options = [["new", "New"], ["follow-up", "Following up"], ["resolved", "Resolved"]];
  return `<div class="admin-toolbar"><label class="search-box">${icon("search")}<input type="search" class="admin-search" id="admin-review-search" placeholder="Search courses or lecturers..." value="${safe(state.adminSearch)}"></label><label class="select-wrap">${icon("filter")}<select id="admin-review-type"><option value="all">All types</option><option value="student" ${type === "student" ? "selected" : ""}>Student → Lecturer</option><option value="lecturer" ${type === "lecturer" ? "selected" : ""}>Lecturer → Class</option></select></label><label class="select-wrap">${icon("calendar")}<select id="admin-review-level"><option value="all">All levels</option>${[100, 200, 300, 400].map(value => `<option value="${value}" ${level === String(value) ? "selected" : ""}>Level ${value}</option>`).join("")}</select></label><label class="select-wrap"><select id="admin-review-status"><option value="all">All statuses</option>${options.map(([value, label]) => `<option value="${value}" ${status === value ? "selected" : ""}>${label}</option>`).join("")}</select></label><span class="admin-count">${rows.length} reviews</span></div>
    <section class="detail-table panel admin-table-wrap"><div class="table-wrap"><table class="table-cards"><thead><tr><th>COURSE</th><th>LECTURER</th><th>TYPE</th><th>RATING</th><th>DATE</th><th>STATUS</th><th>NOTE</th></tr></thead><tbody>${rows.map(review => { const mod = state.moderation[review.id] || {}; const current = statusFor(review); return `<tr><td data-label="Course"><strong>${safe(review.courseCode)}</strong><small>${safe(review.course)}</small></td><td data-label="Lecturer">${safe(review.lecturer)}<small>Level ${review.level}</small></td><td data-label="Type"><span class="type-badge ${review.type}">${review.type === "student" ? "Student → Lecturer" : "Lecturer → Class"}</span></td><td data-label="Rating" class="${Number(review.rating) < 2.5 ? "low-rating" : ""}">★ ${Number(review.rating).toFixed(1)}</td><td data-label="Date">${new Date(`${review.date}T12:00:00`).toLocaleDateString("en-GB", { day: "2-digit", month: "short" })}</td><td data-label="Status"><select class="moderation-select ${current}" data-action="admin-status" data-id="${review.id}">${options.map(([value, label]) => `<option value="${value}" ${current === value ? "selected" : ""}>${label}</option>`).join("")}</select></td><td data-label="Note"><button class="text-button" data-action="admin-note" data-id="${review.id}">${mod.note ? "Edit note" : "Add note"}</button>${mod.note ? `<small class="moderation-note">${safe(mod.note)}</small>` : ""}</td></tr>`; }).join("") || `<tr><td colspan="7" class="empty-state">No reviews match your filters.</td></tr>`}</tbody></table></div></section>`;
}

// Lecturer approval queue, shown at the top of the "Users & roles" tab. New
// self-service sign-ups appear as "pending" until an administrator acts on them.
function lecturerApprovals() {
  const labels = { pending: "Pending", approved: "Approved", rejected: "Rejected" };
  const badge = { pending: "invited", approved: "active", rejected: "suspended" };
  const rank = status => (status === "pending" ? 0 : status === "rejected" ? 1 : 2);
  const filter = state.lecturerStatusFilter;
  const pending = state.lecturers.filter(user => user.approvalStatus === "pending").length;
  const rows = state.lecturers
    .filter(user => filter === "all" || user.approvalStatus === filter)
    .sort((a, b) => rank(a.approvalStatus) - rank(b.approvalStatus) || String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
  const toolbar = `<div class="admin-toolbar"><label class="select-wrap">${icon("filter")}<select id="admin-lecturer-status"><option value="all">All lecturers</option>${["pending", "approved", "rejected"].map(value => `<option value="${value}" ${filter === value ? "selected" : ""}>${labels[value]}</option>`).join("")}</select></label><button class="button button-outline" data-action="admin-refresh-lecturers">Refresh</button><span class="admin-count">${pending} awaiting approval</span></div>`;
  const actions = user => user.approvalStatus === "approved"
    ? `<button class="icon-button danger" data-action="admin-set-approval" data-uid="${user.uid}" data-status="rejected" aria-label="Revoke approval for ${safe(user.name || user.email)}" title="Revoke approval">×</button>`
    : `<button class="small-button" data-action="admin-set-approval" data-uid="${user.uid}" data-status="approved">Approve</button>${user.approvalStatus === "pending" ? `<button class="icon-button danger" data-action="admin-set-approval" data-uid="${user.uid}" data-status="rejected" aria-label="Reject ${safe(user.name || user.email)}" title="Reject">×</button>` : ""}`;
  const body = rows.map(user => `<tr><td data-label="Name">${safe(user.name || "—")}</td><td data-label="Email">${safe(user.email || "—")}</td><td data-label="Department">${safe(user.department || "—")}</td><td data-label="Signed up">${fmtDateTime(user.createdAt)}</td><td data-label="Status"><span class="status-badge ${badge[user.approvalStatus] || "invited"}">${labels[user.approvalStatus] || user.approvalStatus}</span></td><td class="admin-row-actions">${actions(user)}</td></tr>`).join("")
    || `<tr><td colspan="6" class="empty-state">${hasBackend() ? "No lecturer accounts to review." : "Approvals become available once the backend is connected."}</td></tr>`;
  return `<section class="section-block"><div class="section-heading"><div><div class="eyebrow">APPROVALS</div><h2>Lecturer sign-ups</h2></div></div>${toolbar}
    <section class="detail-table panel admin-table-wrap"><div class="table-wrap"><table class="table-cards"><thead><tr><th>NAME</th><th>EMAIL</th><th>DEPARTMENT</th><th>SIGNED UP</th><th>STATUS</th><th></th></tr></thead><tbody>${body}</tbody></table></div></section></section>`;
}

// Records an administrator's decision on a lecturer account and mirrors it in
// the queue so the row updates without a reload.
async function updateLecturerApproval(uid, status) {
  const lecturer = state.lecturers.find(user => user.uid === uid);
  if (!lecturer) return;
  const name = lecturer.name || lecturer.email || "this lecturer";
  if (status === "rejected" && !window.confirm(`Reject ${name}'s lecturer account? They will not be able to sign in.`)) return;
  try {
    await setUserApproval(uid, status);
    lecturer.approvalStatus = status;
    toast(status === "approved" ? `${name} approved.` : `${name} rejected.`);
  } catch (error) {
    toast(error && error.message ? error.message : "Could not update the approval.", "error");
  }
  refresh();
}

function adminUsers() {
  const role = state.adminRoleFilter;
  const query = state.adminSearch.trim().toLowerCase();
  const rows = state.accounts.filter(account =>
    (role === "all" || account.role === role) &&
    `${account.name} ${account.email} ${account.department}`.toLowerCase().includes(query)
  );
  return `${lecturerApprovals()}
    <div class="admin-toolbar"><label class="search-box">${icon("search")}<input type="search" class="admin-search" id="admin-user-search" placeholder="Search name or email..." value="${safe(state.adminSearch)}"></label><label class="select-wrap">${icon("filter")}<select id="admin-role-filter"><option value="all">All roles</option>${["Admin", "Lecturer", "Student"].map(value => `<option value="${value}" ${role === value ? "selected" : ""}>${value}</option>`).join("")}</select></label><span class="admin-count">${rows.length} of ${state.accounts.length} accounts</span></div>
    <section class="detail-table panel admin-table-wrap"><div class="table-wrap"><table class="table-cards"><thead><tr><th>NAME</th><th>EMAIL</th><th>ROLE</th><th>DEPARTMENT</th><th>STATUS</th><th></th></tr></thead><tbody>${rows.map(account => `<tr><td data-label="Name">${safe(account.name)}</td><td data-label="Email">${safe(account.email)}</td><td data-label="Role"><span class="role-badge ${account.role.toLowerCase()}">${account.role}</span></td><td data-label="Department">${safe(account.department || "—")}</td><td data-label="Status"><span class="status-badge ${account.status.toLowerCase()}">${account.status}</span></td><td class="admin-row-actions"><button class="icon-button" data-action="admin-edit-user" data-id="${account.id}" aria-label="Edit ${safe(account.name)}" title="Edit">✎</button><button class="icon-button danger" data-action="admin-delete-user" data-id="${account.id}" aria-label="Remove ${safe(account.name)}" title="Remove">×</button></td></tr>`).join("") || `<tr><td colspan="6" class="empty-state">No accounts match your filters.</td></tr>`}</tbody></table></div></section>`;
}

// --- Admin access (local directory + login history) ------------------------
const adminStatusClass = status => status === "Approved" ? "active" : "invited";

function adminAccess() {
  const admins = listAdmins();
  const log = loginLog();
  const directoryBlock = `<section class="detail-table panel admin-table-wrap"><div class="table-wrap"><table class="table-cards"><thead><tr><th>NAME</th><th>EMAIL</th><th>STATUS</th><th>LAST LOGIN</th><th></th></tr></thead><tbody>${admins.map(admin => { const pinned = isPrivilegedAdmin(admin.email); return `<tr><td data-label="Name">${safe(admin.name)}</td><td data-label="Email">${safe(admin.email)}</td><td data-label="Status"><span class="status-badge ${adminStatusClass(admin.status)}">${admin.status}</span></td><td data-label="Last login">${fmtDateTime(admin.lastLoginAt)}</td><td class="admin-row-actions">${pinned ? "" : `<button class="icon-button danger" data-action="admin-remove" data-email="${safe(admin.email)}" aria-label="Remove ${safe(admin.name)}" title="Remove">×</button>`}</td></tr>`; }).join("") || `<tr><td colspan="5" class="empty-state">No administrators recorded yet.</td></tr>`}</tbody></table></div></section>`;
  const logBlock = log.length
    ? `<section class="detail-table panel admin-table-wrap"><div class="table-wrap"><table class="table-cards"><thead><tr><th>NAME</th><th>EMAIL</th><th>SIGNED IN</th><th>METHOD</th></tr></thead><tbody>${log.map(entry => `<tr><td data-label="Name">${safe(entry.name)}</td><td data-label="Email">${safe(entry.email)}</td><td data-label="Signed in">${fmtDateTime(entry.at)}</td><td data-label="Method">${safe(entry.method || "password")}</td></tr>`).join("")}</tbody></table></div></section>`
    : `<p class="empty-state">No administrator sign-ins saved on this device yet.</p>`;
  return `<section class="admin-kpis"><article class="kpi-card"><div><span>ADMINISTRATORS</span></div><strong>${fmt(admins.length)}</strong><small>saved on this device</small></article><article class="kpi-card"><div><span>SAVED LOGINS</span></div><strong>${fmt(log.length)}</strong><small>stored locally</small></article></section>
    <section class="section-block"><div class="section-heading"><div><div class="eyebrow">DIRECTORY</div><h2>Administrator accounts</h2></div><span class="admin-count">${admins.length} records</span></div>${directoryBlock}</section>
    <section class="section-block"><div class="section-heading"><div><div class="eyebrow">LOCAL DATABASE</div><h2>Saved sign-ins</h2></div><span class="admin-count">${log.length} entries</span></div>${logBlock}</section>`;
}

function courseFormModal(course) {
  const editing = Boolean(course);
  const value = course || { code: "", name: "", lecturer: "", department: "Information Technology", level: 300, room: "", time: "" };
  const departments = ["Information Technology", "Computer Science", "Civil Engineering"];
  modalRoot.innerHTML = `<div class="modal-backdrop" data-action="close-modal"><section class="evaluation-modal admin-form glass" role="dialog" aria-modal="true"><button class="modal-close" data-action="close-modal" aria-label="Close dialog">×</button><div class="modal-kicker">CATALOG · ${editing ? "EDIT COURSE" : "NEW COURSE"}</div><h2>${editing ? "Edit course" : "Add a course"}</h2><p class="modal-subtitle">Course details appear on the student and lecturer portals.</p><form id="course-form" class="admin-form-grid"><label>Course code<input name="code" required value="${safe(value.code)}" placeholder="IT 320"></label><label>Course name<input name="name" required value="${safe(value.name)}" placeholder="Data Structures"></label><label>Lecturer<input name="lecturer" required value="${safe(value.lecturer)}" placeholder="Dr. Ama Darko"></label><label>Department<select name="department">${departments.map(item => `<option ${value.department === item ? "selected" : ""}>${item}</option>`).join("")}</select></label><label>Level<select name="level">${[100, 200, 300, 400].map(item => `<option value="${item}" ${Number(value.level) === item ? "selected" : ""}>Level ${item}</option>`).join("")}</select></label><label>Room<input name="room" value="${safe(value.room || "")}" placeholder="Lab 04"></label><label>Schedule<input name="time" value="${safe(value.time || "")}" placeholder="Thu · 9:00 AM"></label><div class="modal-footer"><span>Changes apply immediately this session.</span><button class="button button-primary" type="submit">${editing ? "Save changes" : "Add course"} ${icon("arrow")}</button></div></form></section></div>`;
  modalRoot.querySelector("#course-form").addEventListener("submit", event => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const payload = {
      code: String(data.get("code")).trim().toUpperCase(),
      name: String(data.get("name")).trim(),
      lecturer: String(data.get("lecturer")).trim(),
      department: String(data.get("department")),
      level: Number(data.get("level")),
      room: String(data.get("room")).trim(),
      time: String(data.get("time")).trim()
    };
    if (!payload.code || !payload.name || !payload.lecturer) { toast("Course code, name and lecturer are required.", "error"); return; }
    let saved;
    if (editing) {
      Object.assign(course, payload);
      saved = course;
    } else {
      saved = { id: slug(payload.code) || `course-${Date.now()}`, initials: initials(payload.lecturer), faculty: "School of Engineering and Technology", rating: 0, reviews: 0, color: "mint", status: "Needs your voice", ...payload };
      courses.push(saved);
    }
    saveCatalog();
    closeModal();
    toast(editing ? "Course updated." : "Course added to the catalog.");
    refresh();
    syncCatalog(editing ? "update" : "create", saved);
  });
}

function userFormModal(account) {
  const editing = Boolean(account);
  const value = account || { name: "", email: "", role: "Student", department: "Information Technology", status: "Active" };
  const departments = ["Information Technology", "Computer Science", "Civil Engineering"];
  modalRoot.innerHTML = `<div class="modal-backdrop" data-action="close-modal"><section class="evaluation-modal admin-form glass" role="dialog" aria-modal="true"><button class="modal-close" data-action="close-modal" aria-label="Close dialog">×</button><div class="modal-kicker">ACCESS · ${editing ? "EDIT ACCOUNT" : "NEW ACCOUNT"}</div><h2>${editing ? "Edit account" : "Add an account"}</h2><p class="modal-subtitle">Role changes take effect the next time the user signs in.</p><form id="user-form" class="admin-form-grid"><label>Full name<input name="name" required value="${safe(value.name)}" placeholder="Ama Mensah"></label><label>Email<input type="email" name="email" required value="${safe(value.email)}" placeholder="name@central.edu.gh"></label><label>Role<select name="role">${["Admin", "Lecturer", "Student"].map(item => `<option ${value.role === item ? "selected" : ""}>${item}</option>`).join("")}</select></label><label>Department<select name="department"><option value="">—</option>${departments.map(item => `<option ${value.department === item ? "selected" : ""}>${item}</option>`).join("")}</select></label><label>Status<select name="status">${["Active", "Invited", "Suspended"].map(item => `<option ${value.status === item ? "selected" : ""}>${item}</option>`).join("")}</select></label><div class="modal-footer"><span>Accounts are stored for this session.</span><button class="button button-primary" type="submit">${editing ? "Save changes" : "Add user"} ${icon("arrow")}</button></div></form></section></div>`;
  modalRoot.querySelector("#user-form").addEventListener("submit", event => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const email = String(data.get("email")).trim().toLowerCase();
    if (!/@central\.edu\.gh$/.test(email)) { toast("Please use a Central University email address.", "error"); return; }
    const payload = {
      name: String(data.get("name")).trim(),
      email,
      role: String(data.get("role")),
      department: String(data.get("department")),
      status: String(data.get("status"))
    };
    if (!payload.name) { toast("A full name is required.", "error"); return; }
    if (editing) Object.assign(account, payload);
    else state.accounts.push({ id: `u-${Date.now()}`, ...payload });
    saveAccounts();
    closeModal();
    toast(editing ? "Account updated." : "Account added.");
    refresh();
  });
}

function moderationModal(review) {
  const mod = state.moderation[review.id] || {};
  modalRoot.innerHTML = `<div class="modal-backdrop" data-action="close-modal"><section class="evaluation-modal admin-form glass" role="dialog" aria-modal="true"><button class="modal-close" data-action="close-modal" aria-label="Close dialog">×</button><div class="modal-kicker">MODERATION · FOLLOW-UP</div><h2>${safe(review.courseCode)} note</h2><p class="modal-subtitle">${safe(review.course)} · ${safe(review.lecturer)} · Level ${review.level}</p><form id="moderation-form"><label class="form-question">Internal note<textarea name="note" maxlength="400" placeholder="What action is being taken?">${safe(mod.note || "")}</textarea></label><div class="modal-footer"><span>Notes are internal to faculty.</span><button class="button button-primary" type="submit">Save note ${icon("arrow")}</button></div></form></section></div>`;
  modalRoot.querySelector("#moderation-form").addEventListener("submit", event => {
    event.preventDefault();
    const note = String(new FormData(event.currentTarget).get("note") || "").trim();
    state.moderation[review.id] = { ...(state.moderation[review.id] || {}), note };
    saveModeration();
    closeModal();
    toast(note ? "Moderation note saved." : "Moderation note cleared.");
    refresh();
  });
}

function reviewRow(review) {
  const low = review.rating < 2.5;
  return `<div class="review-row"><div class="review-row-copy"><strong>${review.courseCode} <span>·</span> ${review.course}</strong><small>${review.lecturer} · Level ${review.level}</small></div><div class="review-rating ${low ? "low-rating" : ""}">★ ${review.rating.toFixed(1)}</div><span class="review-date">${new Date(`${review.date}T12:00:00`).toLocaleDateString("en-GB",{day:"2-digit",month:"short"})}</span></div>`;
}

function detailsView(type) {
  const details = semesterReviews().filter(review =>
    (state.typeFilter === "all" || review.type === state.typeFilter) &&
    (state.levelFilter === "all" || review.level === Number(state.levelFilter)) &&
    `${review.course} ${review.courseCode} ${review.lecturer}`.toLowerCase().includes(state.search.toLowerCase())
  );
  const breakdownReviews = details.filter(review => review.type === type);
  const breakdownQuestions = type === "student" ? questions : classQuestions;
  const ratingDistribution = [1, 2, 3, 4, 5].map(rating => ({
    rating,
    count: breakdownReviews.filter(review => Math.round(review.rating) === rating).length
  }));
  const maxRatingCount = Math.max(1, ...ratingDistribution.map(item => item.count));
  return `${header(type === "student" ? "STUDENT VOICE" : "CLASSROOM INSIGHTS", type === "student" ? "Student evaluations." : "Lecturer class evaluations.", "Explore anonymous feedback and teaching trends across the semester.", `<button class="button button-outline" data-action="admin-back">← Overview</button>`)}
    <div class="detail-tools"><label class="search-box">${icon("search")}<input type="search" id="review-search" placeholder="Search courses or lecturers..." value="${safe(state.search)}"></label><label class="select-wrap">${icon("filter")}<select id="type-filter"><option value="all">All review types</option><option value="student" ${state.typeFilter==="student"?"selected":""}>Student to lecturer</option><option value="lecturer" ${state.typeFilter==="lecturer"?"selected":""}>Lecturer to class</option></select></label><label class="select-wrap">${icon("calendar")}<select id="level-filter"><option value="all">All levels</option>${[100,200,300,400].map(level=>`<option value="${level}" ${state.levelFilter===String(level)?"selected":""}>Level ${level}</option>`).join("")}</select></label></div>
    <section class="detail-breakdowns"><article class="panel breakdown-panel"><div class="eyebrow">STAR DISTRIBUTION</div><h2>${type==="student"?"Overall lecture rating":"Overall class rating"}</h2>${ratingDistribution.slice().reverse().map(item=>`<div class="rating-distribution-row"><span>${item.rating} <i>★</i></span><div class="progress-track"><span style="width:${item.count/maxRatingCount*100}%"></span></div><b>${item.count}</b></div>`).join("")}</article><article class="panel breakdown-panel"><div class="eyebrow">QUESTIONNAIRE BREAKDOWN</div><h2>What matters to learners</h2>${breakdownQuestions.map(question=>{const score=average(breakdownReviews.map(review=>Number(review.answers?.[question.key]||0)).filter(value=>value>0));return `<div class="question-breakdown"><span>${question.label}</span><b>${breakdownReviews.length?score:"—"}<small> / 5</small></b></div>`}).join("")}</article></section>
    <section class="detail-table panel"><div class="table-heading"><div><div class="eyebrow">ANONYMIZED FEEDBACK</div><h2>${details.length} recent reviews</h2></div><span class="privacy-inline">No student identifiers</span></div><div class="table-wrap"><table class="table-cards"><thead><tr><th>COURSE</th><th>LECTURER</th><th>REVIEW TYPE</th><th>RATING</th><th>DATE</th><th>FEEDBACK</th></tr></thead><tbody>${details.map(review=>`<tr><td data-label="Course"><strong>${review.courseCode}</strong><small>${review.course}</small></td><td data-label="Lecturer">${review.lecturer}<small>Level ${review.level}</small></td><td data-label="Type"><span class="type-badge ${review.type}">${review.type==="student"?"Student → Lecturer":"Lecturer → Class"}</span></td><td data-label="Rating" class="${review.rating<2.5?"low-rating":""}">★ ${review.rating.toFixed(1)}</td><td data-label="Date">${new Date(`${review.date}T12:00:00`).toLocaleDateString("en-GB",{day:"2-digit",month:"short",year:"numeric"})}</td><td data-label="Feedback">${safe(review.suggestion || "No written suggestion")}</td></tr>`).join("") || `<tr><td colspan="6" class="empty-state">No feedback matches your search.</td></tr>`}</tbody></table></div></section>`;
}

function exportReport() {
  const rows=[["Date","Type","Course","Lecturer","Level","Rating","Suggestion"],...state.reviews.map(review=>[review.date,review.type,review.courseCode,review.lecturer,review.level,review.rating,review.suggestion])];
  const csv=rows.map(row=>row.map(value=>`"${String(value).replace(/"/g,'""')}"`).join(",")).join("\r\n");
  const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
  const link=document.createElement("a");link.href=url;link.download="central-university-semester-reviews.csv";link.click();URL.revokeObjectURL(url);
  toast("Your anonymized semester report has been exported.");
}

// --- Rendering + interaction ----------------------------------------------
function render() {
  content.classList.remove("view-enter");
  void content.offsetWidth;
  content.classList.add("view-enter");
  if (state.view === "studentDetails" || state.view === "lecturerDetails") {
    content.innerHTML = detailsView(state.view === "lecturerDetails" ? "lecturer" : "student");
  } else {
    content.innerHTML = adminView();
  }
}

function syncChrome() {
  const crumb = document.querySelector("#page-crumb");
  const tabLabel = (TABS.find(([key]) => key === state.tab) || [, "Overview"])[1];
  const label = state.view === "studentDetails" ? "Student evaluations" : state.view === "lecturerDetails" ? "Class evaluations" : tabLabel;
  if (crumb) crumb.textContent = label;
  document.querySelectorAll('.nav-item[data-action="admin-tab"], .profile-menu-item[data-action="admin-tab"]').forEach(button =>
    button.classList.toggle("active", state.view === "admin" && button.dataset.tab === state.tab));
}

function refresh() { render(); syncChrome(); }

function setTab(tab) {
  state.view = "admin";
  state.tab = tab;
  state.adminSearch = "";
  refresh();
}

document.addEventListener("click", async event => {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const { action, id, email } = button.dataset;
  if (action === "close-modal" && event.target === button) closeModal();
  else if (action === "admin-tab") setTab(button.dataset.tab);
  else if (action === "admin-dept") { state.adminDeptFilter = button.dataset.dept; refresh(); }
  else if (action === "sign-out") signOut();
  else if (action === "edit-profile") profile.openProfile();
  else if (action === "change-password") profile.openPassword();
  else if (action === "back-to-app") window.location.href = "../../index.html";
  else if (action === "admin-back") { state.view = "admin"; refresh(); }
  else if (action === "student-details") { state.typeFilter = "student"; state.search = ""; state.view = "studentDetails"; refresh(); }
  else if (action === "lecturer-details") { state.typeFilter = "lecturer"; state.search = ""; state.view = "lecturerDetails"; refresh(); }
  else if (action === "admin-add-course") courseFormModal(null);
  else if (action === "admin-edit-course") courseFormModal(courses.find(course => course.id === id));
  else if (action === "admin-delete-course") {
    const course = courses.find(item => item.id === id);
    if (course && window.confirm(`Remove ${course.code} from the catalog?`)) { courses.splice(courses.indexOf(course), 1); saveCatalog(); toast(`${course.code} removed from the catalog.`); refresh(); syncCatalog("delete", course); }
  }
  else if (action === "admin-add-user") userFormModal(null);
  else if (action === "admin-set-approval") updateLecturerApproval(button.dataset.uid, button.dataset.status);
  else if (action === "admin-refresh-lecturers") { await loadLecturerApprovals(); refresh(); toast("Lecturer sign-ups refreshed."); }
  else if (action === "admin-refresh") { await loadReviews(); await loadCatalog(); await loadLecturerApprovals(); refresh(); toast("Dashboard refreshed."); }
  else if (action === "admin-edit-user") userFormModal(state.accounts.find(account => account.id === id));
  else if (action === "admin-delete-user") {
    const account = state.accounts.find(item => item.id === id);
    if (account && window.confirm(`Remove ${account.name}'s account?`)) { state.accounts.splice(state.accounts.indexOf(account), 1); saveAccounts(); toast("Account removed."); refresh(); }
  }
  else if (action === "admin-remove") {
    if (window.confirm(`Remove ${email} from the administrator directory?`)) { removeAdmin(email); toast("Administrator removed."); refresh(); }
  }
  else if (action === "admin-export-logins") {
    downloadCsv("central-university-admin-logins.csv", [["Name", "Email", "Signed in", "Method"], ...loginLog().map(entry => [entry.name, entry.email, entry.at, entry.method || "password"])]);
    toast("Administrator login log exported.");
  }
  else if (action === "admin-note") moderationModal(state.reviews.find(review => review.id === id));
  else if (action === "admin-export-reviews") {
    downloadCsv("central-university-reviews.csv", [["Date", "Type", "Course", "Lecturer", "Level", "Rating", "Suggestion"], ...state.reviews.map(review => [review.date, review.type, review.courseCode, review.lecturer, review.level, review.rating, review.suggestion])]);
    toast("Review report exported.");
  }
  else if (action === "admin-print") window.print();
  else if (action === "export") exportReport();
  else if (action === "level-report") toast("Level progress reports are shown above for Levels 100–400.");
});

document.addEventListener("input", event => {
  if (event.target.classList.contains("admin-search")) {
    state.adminSearch = event.target.value;
    const inputId = event.target.id;
    const cursor = event.target.selectionStart;
    render();
    const input = document.querySelector(`#${inputId}`);
    if (input) { input.focus(); input.setSelectionRange(cursor, cursor); }
    return;
  }
  if (event.target.id === "review-search") {
    state.search = event.target.value;
    const cursor = event.target.selectionStart;
    render();
    const input = document.querySelector("#review-search");
    if (input) { input.focus(); input.setSelectionRange(cursor, cursor); }
  }
});

document.addEventListener("change", event => {
  const id = event.target.id;
  if (event.target.dataset.action === "admin-course-level") {
    changeCourseYear(courses.find(course => course.id === event.target.dataset.id), Number(event.target.value));
    return;
  }
  if (event.target.dataset.action === "admin-course-department") {
    changeCourseDepartment(courses.find(course => course.id === event.target.dataset.id), event.target.value);
    return;
  }
  if (event.target.dataset.action === "admin-course-lecturer") {
    changeCourseLecturer(courses.find(course => course.id === event.target.dataset.id), event.target.value);
    return;
  }
  if (event.target.classList.contains("admin-search")) return;
  if (id === "semester-select") { state.selectedSemester = event.target.value; refresh(); toast(`Showing ${event.target.value} semester summary.`); return; }
  if (id === "admin-course-level" || id === "admin-review-level") { state.adminLevelFilter = event.target.value; refresh(); return; }
  if (id === "admin-review-type") { state.adminTypeFilter = event.target.value; refresh(); return; }
  if (id === "admin-review-status") { state.adminStatusFilter = event.target.value; refresh(); return; }
  if (id === "admin-role-filter") { state.adminRoleFilter = event.target.value; refresh(); return; }
  if (id === "admin-lecturer-status") { state.lecturerStatusFilter = event.target.value; refresh(); return; }
  if (id === "type-filter") { state.typeFilter = event.target.value; refresh(); return; }
  if (id === "level-filter") { state.levelFilter = event.target.value; refresh(); return; }
  if (event.target.dataset.action === "admin-status") {
    const reviewId = event.target.dataset.id;
    state.moderation[reviewId] = { ...(state.moderation[reviewId] || {}), status: event.target.value };
    saveModeration();
    refresh();
  }
});

document.addEventListener("keydown", event => { if (event.key === "Escape" && modalRoot.innerHTML) closeModal(); });

// Profile section: the topbar avatar toggles a menu that now hosts the section
// switcher (previously a mobile <select>).
function setProfileMenu(menu, open) {
  if (!menu) return;
  menu.hidden = !open;
  const toggle = menu.closest(".profile-section")?.querySelector(".profile-toggle");
  if (toggle) toggle.setAttribute("aria-expanded", String(open));
}
function closeProfileMenus(except) {
  document.querySelectorAll(".profile-menu").forEach(menu => { if (menu !== except) setProfileMenu(menu, false); });
}
document.querySelectorAll(".profile-toggle").forEach(toggle => toggle.addEventListener("click", () => {
  const menu = toggle.closest(".profile-section")?.querySelector(".profile-menu");
  if (!menu) return;
  const willOpen = menu.hidden;
  closeProfileMenus(menu);
  setProfileMenu(menu, willOpen);
}));
document.addEventListener("click", event => {
  if (event.target.closest(".profile-toggle")) return;
  closeProfileMenus();
});

const profile = mountProfile({
  modalRoot,
  notify: toast,
  getUser: () => state.currentUser,
  onSignOut: signOut,
  onUpdated: updated => {
    const user = state.currentUser || {};
    setUser(updated.name || user.name, user.role || "Admin", updated.email || user.email, updated.avatar !== undefined ? updated.avatar : (user.avatar || ""));
    refresh();
  }
});

async function boot() {
  seedAdmins(accountFixtures);
  await loadReviews();
  applyAdminOverrides();
  await restoreSession();
  const user = state.currentUser;
  if (!user || user.role !== "Admin") {
    // The faculty workspace is entered through the standalone sign-in page.
    window.location.href = "./admin-entry.html";
    return;
  }
  setUser(user.name, user.role, user.email || "", user.avatar || "");
  await loadCatalog();
  await loadLecturerApprovals();
  app.hidden = false;
  refresh();
}
boot();
