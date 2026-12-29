import { courses, initialReviews, questions, classQuestions } from "./data.js";
import { ledger, makeReceipt, reviewStore, surveyStore } from "./storage.js";
import {
  submitEvaluation as sendEvaluation,
  hasBackend,
  getToken,
  setSession,
  clearSession,
  userKey,
  register,
  login,
  me,
  getCourses,
  submitSurvey,
  getAnalyticsSummary,
  getAnalyticsReviews,
  getAnalyticsHistory,
  getMyFeedback
} from "./api.js";

const content = document.querySelector("#view-content");
const modalRoot = document.querySelector("#modal-root");
const toastRegion = document.querySelector("#toast-region");
const app = document.querySelector("#app");

// A cached profile only counts as a live session when an auth token is also
// present. Without this guard a stale cached profile left on the device makes
// the app look like it auto-signed in as a generic account.
function storedSession() {
  if (!getToken()) {
    localStorage.removeItem(userKey());
    return null;
  }
  try {
    const user = JSON.parse(localStorage.getItem(userKey()) || "null");
    if (user && user.role && user.name) return user;
  } catch (error) {
    /* malformed cache — fall through and clear it */
  }
  localStorage.removeItem(userKey());
  return null;
}

const state = {
  view: "student",
  selectedLevel: 300,
  selectedCourseId: "",
  selectedSemester: "2026-27 · Semester 1",
  search: "",
  typeFilter: "all",
  levelFilter: "all",
  syncing: false,
  reviews: [],
  analytics: null,
  history: null,
  myFeedback: null,
  lastAttention: null,
  liveTimer: null,
  currentUser: storedSession()
};

const fmt = value => new Intl.NumberFormat("en-GH").format(value);
const mean = values => values.length ? values.reduce((total, value) => total + value, 0) / values.length : 0;
const initials = name => name.split(/\s+/).slice(-2).map(part => part[0]).join("").toUpperCase();
const average = values => mean(values).toFixed(1);
const stars = rating => `<span class="stars" aria-label="${rating} out of 5 stars">${"★".repeat(Math.max(0, Math.round(rating)))}<span class="star-empty">${"★".repeat(5 - Math.max(0, Math.round(rating)))}</span></span>`;
const safe = value => String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const semesterRanges = {
  "2026-27 · Semester 1": ["2026-08-01", "2027-01-31"],
  "2025-26 · Semester 2": ["2026-01-01", "2026-07-31"],
  "2025-26 · Semester 1": ["2025-08-01", "2025-12-31"]
};
const semesterReviews = () => {
  const [start, end] = semesterRanges[state.selectedSemester];
  return state.reviews.filter(review => review.date >= start && review.date <= end);
};

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthLabel = key => MONTH_SHORT[Number(String(key).split("-")[1]) - 1] || key;
const round1 = value => Math.round(Number(value) * 10) / 10;
// Rounds an axis maximum up to a tidy value so gridlines read cleanly.
const niceMax = value => {
  if (value <= 5) return 5;
  const power = Math.pow(10, Math.floor(Math.log10(value)));
  return Math.ceil(value / power) * power;
};
const DISTRIBUTION_BANDS = [
  { key: "excellent", label: "Excellent", test: rating => rating >= 5 },
  { key: "good", label: "Good", test: rating => rating === 4 },
  { key: "average", label: "Average", test: rating => rating === 3 },
  { key: "low", label: "Needs work", test: rating => rating <= 2 }
];

// Mirrors the server-side analytics shape so the dashboard renders identically
// when the backend is unavailable (local-only demo mode).
function buildLocalAnalytics(reviews) {
  const studentReviews = reviews.filter(review => review.type === "student").length;
  const lecturerReviews = reviews.filter(review => review.type === "lecturer").length;
  const ratings = reviews.map(review => Number(review.rating)).filter(value => value > 0);
  const total = reviews.length || 1;
  const distribution = DISTRIBUTION_BANDS.map(band => {
    const count = reviews.filter(review => band.test(Math.round(Number(review.rating) || 0))).length;
    return { key: band.key, label: band.label, count, percent: Math.round((count / total) * 100) };
  });
  const levels = [100, 200, 300, 400].map(level => {
    const levelReviews = reviews.filter(review => Number(review.level) === level);
    const levelRatings = levelReviews.map(review => Number(review.rating)).filter(value => value > 0);
    return {
      level,
      count: levelReviews.length,
      score: levelRatings.length ? round1(levelRatings.reduce((a, b) => a + b, 0) / levelRatings.length) : null
    };
  });
  const now = new Date();
  const months = [];
  for (let index = 5; index >= 0; index -= 1) {
    const date = new Date(now.getFullYear(), now.getMonth() - index, 1);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    const inMonth = reviews.filter(review => String(review.date || "").slice(0, 7) === key);
    const monthRatings = inMonth.map(review => Number(review.rating)).filter(value => value > 0);
    months.push({
      month: key,
      studentReviews: inMonth.filter(review => review.type === "student").length,
      lecturerReviews: inMonth.filter(review => review.type === "lecturer").length,
      total: inMonth.length,
      averageRating: monthRatings.length ? round1(monthRatings.reduce((a, b) => a + b, 0) / monthRatings.length) : 0,
      needsAttention: inMonth.filter(review => Number(review.rating) < 2.5).length
    });
  }
  return {
    summary: {
      semester: null,
      totalReviews: reviews.length,
      studentReviews,
      lecturerReviews,
      averageRating: ratings.length ? round1(ratings.reduce((a, b) => a + b, 0) / ratings.length) : 0,
      needsAttention: reviews.filter(review => Number(review.rating) < 2.5).length,
      distribution,
      levels
    },
    history: { months }
  };
}

function icon(name) {
  const icons = { arrow: "↗", chevron: "⌄", search: "⌕", filter: "≡", plus: "+", calendar: "▦" };
  return icons[name] || "·";
}
state.syncing = false;

async function loadReviews() {
  try {
    const saved = await reviewStore.all();
    state.reviews = [...initialReviews, ...saved.filter(review => !initialReviews.some(existing => existing.id === review.id))];
  } catch (error) {
    console.error("Could not load locally saved evaluations.", error);
    state.reviews = [...initialReviews];
    toast("Saved evaluations could not be opened on this device.", "error");
  }
}

function setUser(name, role, email, department = "") {
  state.currentUser = { name, role, email, department };
  localStorage.setItem(userKey(), JSON.stringify(state.currentUser));
  document.querySelector("#user-name").textContent = name;
  document.querySelector("#user-role").textContent = role === "Student" && department
    ? department
    : `${role} account`;
  document.querySelector(".avatar").textContent = initials(name);
  document.querySelector(".top-avatar").textContent = initials(name);
  const signOutButton = document.querySelector('[data-action="sign-out"]');
  if (signOutButton) signOutButton.hidden = false;
  configureShell(role);
}

// Resets the sidebar/topbar identity to a neutral "signed out" state.
function configureSignedOut() {
  document.querySelectorAll(".avatar, .top-avatar").forEach(node => { node.textContent = "–"; });
  const nameEl = document.querySelector("#user-name");
  const roleEl = document.querySelector("#user-role");
  if (nameEl) nameEl.textContent = "Not signed in";
  if (roleEl) roleEl.textContent = "Choose a portal to continue";
  const signOutButton = document.querySelector('[data-action="sign-out"]');
  if (signOutButton) signOutButton.hidden = true;
  configureShell(null);
}

function deriveName(email) {
  const prefix = String(email || "").split("@")[0] || "";
  const name = prefix.split(/[._-]/).filter(Boolean).map(part => part.charAt(0).toUpperCase() + part.slice(1)).join(" ").trim();
  return name || "Central University User";
}

// Replaces the bundled sample catalog, in place, with the backend course list.
async function loadCourses() {
  if (!hasBackend() || !getToken()) return;
  try {
    const data = await getCourses();
    if (data && Array.isArray(data.courses) && data.courses.length) {
      courses.splice(0, courses.length, ...data.courses);
    }
  } catch (error) {
    console.warn("Course catalog unavailable; using the bundled sample.", error);
  }
}

// Verifies a stored session with the backend and hydrates the user profile.
async function restoreSession() {
  if (!hasBackend() || !getToken()) return;
  try {
    const profile = await me();
    state.currentUser = {
      name: profile.name || deriveName(profile.email),
      role: profile.role,
      email: profile.email || "",
      department: profile.department || ""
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

// Loads faculty KPIs, monthly history and the anonymised review list.
async function loadAdminData(semester) {
  if (!hasBackend() || state.currentUser?.role !== "Admin") return;
  try {
    const [summary, reviews, history] = await Promise.all([
      getAnalyticsSummary(semester ? { semester } : {}),
      getAnalyticsReviews(semester ? { semester } : {}),
      getAnalyticsHistory({ months: 6 })
    ]);
    state.analytics = summary || null;
    state.history = history || null;
    if (reviews && Array.isArray(reviews.reviews)) state.reviews = reviews.reviews;

    // Alert the faculty office when the count of low-rated reviews rises.
    const attention = summary ? Number(summary.needsAttention) || 0 : null;
    const previous = state.lastAttention;
    if (attention !== null && previous && previous.semester === (semester || null) && attention > previous.value) {
      toast(`New feedback flagged — ${attention - previous.value} more review(s) now below 2.5.`, "error");
    }
    state.lastAttention = { semester: semester || null, value: attention };
  } catch (error) {
    console.warn("Faculty analytics are unavailable.", error);
  }
}

// Loads the signed-in lecturer's own aggregated, anonymous feedback.
async function loadLecturerFeedback(semester) {
  if (!hasBackend() || state.currentUser?.role !== "Lecturer") return;
  try {
    state.myFeedback = await getMyFeedback(semester ? { semester } : {});
  } catch (error) {
    console.warn("Lecturer feedback is unavailable.", error);
  }
}

// Live refresh: silently re-pulls the faculty KPIs while the dashboard is open.
function stopLive() {
  if (state.liveTimer) {
    window.clearInterval(state.liveTimer);
    state.liveTimer = null;
  }
}
function startLive() {
  stopLive();
  state.liveTimer = window.setInterval(() => {
    if (document.hidden) return;
    if (state.view !== "admin" || state.currentUser?.role !== "Admin") return;
    loadAdminData(state.selectedSemester).then(render).catch(() => {});
  }, 20000);
}

function signOut() {
  clearSession();
  stopLive();
  state.currentUser = null;
  state.analytics = null;
  state.history = null;
  state.myFeedback = null;
  state.lastAttention = null;
  localStorage.removeItem(userKey());
  configureSignedOut();
  render();
  closeModal();
  toast("You have been signed out.");
}

function configureShell(role) {
  const navItems = [...document.querySelectorAll(".nav-item")];
  navItems.forEach(item => {
    item.hidden = false;
  });

  const sidebarNav = document.querySelector(".main-nav");
  const resources = document.querySelector(".resources-caption");
  const studentNav = sidebarNav?.querySelector('[data-view="student"]');
  const lecturerNav = sidebarNav?.querySelector('[data-view="lecturer"]');
  const adminNav = sidebarNav?.querySelector('[data-view="admin"]');
  const surveyNav = document.querySelector('[data-view="survey"]');
  const accountNav = document.querySelector('[data-action="student-sign-in"]');
  const privacyNote = document.querySelector(".privacy-note");

  if (role === "Student") {
    if (lecturerNav) lecturerNav.hidden = true;
    if (adminNav) adminNav.hidden = true;
  } else if (role === "Lecturer") {
    if (studentNav) studentNav.hidden = true;
    if (adminNav) adminNav.hidden = true;
    if (surveyNav) surveyNav.hidden = true;
  } else if (role === "Admin") {
    if (studentNav) studentNav.hidden = true;
    if (lecturerNav) lecturerNav.hidden = true;
    if (surveyNav) surveyNav.hidden = true;
  }

  if (role === "Lecturer") {
    if (studentNav) studentNav.classList.remove("active");
    if (lecturerNav) lecturerNav.classList.add("active");
  }
  if (resources) resources.hidden = role === "Lecturer";
  if (privacyNote) privacyNote.hidden = role === "Lecturer";
  if (accountNav) {
    accountNav.textContent = "Switch account";
    accountNav.dataset.action = role === "Lecturer" ? "lecturer-sign-in" : "student-sign-in";
  }

  const mobileSelect = document.querySelector("#mobile-view-select");
  if (mobileSelect) {
    if (role === "Student") {
      mobileSelect.innerHTML = '<option value="student">Student portal</option><option value="survey">Baseline survey</option><option value="student-sign-in">Switch account</option>';
    } else if (role === "Lecturer") {
      mobileSelect.innerHTML = '<option value="lecturer">Lecturer portal</option><option value="lecturer-sign-in">Switch account</option>';
    } else if (role === "Admin") {
      mobileSelect.innerHTML = '<option value="admin">Faculty dashboard</option><option value="student-sign-in">Switch account</option>';
    } else {
      mobileSelect.innerHTML = '<option value="student">Student portal</option><option value="lecturer">Lecturer portal</option><option value="admin">Faculty dashboard</option><option value="survey">Baseline survey</option>';
    }
  }
}

function toast(message, kind = "success") {
  const item = document.createElement("div");
  item.className = `toast ${kind}`;
  item.innerHTML = `<span>${kind === "success" ? "✓" : "!"}</span>${safe(message)}`;
  toastRegion.append(item);
  window.setTimeout(() => item.remove(), 3900);
}

function header(eyebrow, title, description, actions = "") {
  return `<div class="page-heading"><div><div class="eyebrow">${eyebrow}</div><h1>${title}</h1><p>${description}</p></div><div class="heading-actions">${actions}</div></div>`;
}

function showSkeleton() {
  content.innerHTML = `<div class="skeleton-heading skeleton"></div><div class="skeleton-subtitle skeleton"></div><div class="skeleton-grid">${Array.from({ length: 3 }, () => `<div class="skeleton-card skeleton"></div>`).join("")}</div>`;
}

function setView(view) {
  if (!state.currentUser) { render(); return; }
  const role = state.currentUser?.role;
  if (role === "Student" && ["lecturer", "admin", "lecturerDetails"].includes(view)) {
    view = "student";
  }
  if (role === "Lecturer" && ["student", "admin", "survey", "studentDetails"].includes(view)) {
    view = "lecturer";
  }
  state.view = view;
  if (view === "survey") {
    surveyPart = 0;
    state.surveyAnswers = {};
  }
  document.querySelectorAll(".nav-item[data-view]").forEach(button => button.classList.toggle("active", button.dataset.view === view));
  document.querySelector("#page-crumb").textContent = ({ student: "Student portal", lecturer: "Lecturer portal", admin: "Faculty dashboard", survey: "Baseline survey", studentDetails: "Student evaluations", lecturerDetails: "Class evaluations" })[view] || "Workspace";
  const mobileView = document.querySelector("#mobile-view-select");
  if (mobileView) mobileView.value = view === "studentDetails" ? "student" : view === "lecturerDetails" ? "lecturer" : view;
  showSkeleton();
  stopLive();
  if (view === "admin" && state.currentUser?.role === "Admin") {
    loadAdminData(state.selectedSemester).finally(render);
    startLive();
  } else if (view === "lecturer" && state.currentUser?.role === "Lecturer") {
    loadLecturerFeedback(state.selectedSemester).finally(render);
  } else {
    window.setTimeout(render, 250);
  }
}

function render() {
  content.classList.remove("view-enter");
  void content.offsetWidth;
  content.classList.add("view-enter");
  if (!state.currentUser) { content.innerHTML = signedOutView(); return; }
  if (state.view === "student") content.innerHTML = studentView();
  else if (state.view === "lecturer") content.innerHTML = lecturerView();
  else if (state.view === "admin") content.innerHTML = adminView();
  else if (state.view === "survey") content.innerHTML = surveyView();
  else content.innerHTML = detailsView(state.view === "studentDetails" ? "student" : "lecturer");
}

function signedOutView() {
  return `${header("WELCOME", "Central University lecture evaluation", "Sign in to open your student, lecturer or faculty workspace.", `<button class="button button-primary" data-action="open-auth">Sign in ${icon("arrow")}</button>`)}
    <section class="bottom-grid"><article class="privacy-card"><div><h3>Your feedback is always anonymous</h3><p>Your name is never attached to a review. Sign in to share feedback and follow your courses.</p><button class="button button-primary" data-action="open-auth">Choose a portal ${icon("arrow")}</button></div></article><article class="quote-card glass"><p>Small reflections today make for remarkable classrooms tomorrow.</p><span>— CENTRAL UNIVERSITY TEACHING & LEARNING</span></article></section>`;
}

function studentView() {
  const department = state.currentUser.department || "Information Technology";
  const departmentCourses = courses.filter(course => course.department === department);
  const coursesPending = departmentCourses.filter(course => course.status !== "Evaluated").length;
  const queuedReviews = state.reviews.filter(review => !review.synced);
  return `${header("MONDAY, NOVEMBER 23, 2026", `Good morning, ${safe(state.currentUser.name.split(" ")[0])}`, `School of Engineering and Technology · ${department}`, `<button class="button button-outline" data-action="quick-launch">${icon("plus")} Quick evaluate</button>`)}
    ${queuedReviews.length ? `<div class="offline-notice"><div><strong>Saved Offline — Will Sync Automatically</strong><small>${queuedReviews.length} evaluation${queuedReviews.length === 1 ? "" : "s"} safely stored on this device.</small></div></div>` : ""}
    <section class="student-hero">
      <div class="hero-copy"><span class="hero-label"><span class="live-dot"></span> SEMESTER 1 · 2026/27</span><h2>A better class<br>starts with <span class="hero-accent">your voice.</span></h2><p>Share what worked, what didn't, and help your lecturers shape the next great lecture.</p><button class="button button-light" data-action="scroll-courses">Explore my courses <span>↓</span></button></div>
      <div class="hero-index">01 <span>/ 03</span></div>
    </section>
    <section class="stat-row student-stats">
      <article class="mini-stat"><div><span>MY COURSES</span><strong>${departmentCourses.length}</strong></div><small>${department}</small></article>
      <article class="mini-stat"><div><span>TO EVALUATE</span><strong>${coursesPending}</strong></div><small class="status-text">Your feedback is needed</small></article>
    </section>
    <section class="section-block" id="my-courses"><div class="section-heading"><div><div class="eyebrow">YOUR LEARNING</div><h2>Courses this semester</h2></div><button class="text-button" data-action="all-courses">View all courses ${icon("arrow")}</button></div>
      <div class="course-grid">${departmentCourses.map(courseCard).join("")}</div>
    </section>
    <section class="bottom-grid"><article class="quote-card glass"><p>Small reflections today make for remarkable classrooms tomorrow.</p><span>— CENTRAL UNIVERSITY TEACHING & LEARNING</span></article><article class="privacy-card"><div><h3>Your feedback is always anonymous</h3><p>Your name is never attached to a review. Share openly and help us grow together.</p><button class="text-button" data-action="privacy">How we protect you ${icon("arrow")}</button></div></article></section>`;
}

function courseCard(course) {
  return `<article class="course-card" data-course-card="${course.id}"><div class="course-top"><span class="course-art ${course.color}"><span>${course.code.split(" ")[0]}</span></span><button class="more-button" aria-label="More about ${course.code}">···</button></div>
    <div class="course-code">${course.code} <span>·</span> LEVEL ${course.level}</div><h3>${course.name}</h3><div class="lecturer-line"><span class="avatar tiny">${course.initials}</span><span>${course.lecturer}</span></div>
    <div class="course-meta"><span>${course.time}</span><span>${course.room}</span></div><div class="course-footer"><span class="review-count">${stars(course.rating)} <b>${course.rating.toFixed(1)}</b> <i>(${course.reviews})</i></span><button class="course-action ${course.status === "Evaluated" ? "completed" : ""}" data-action="evaluate" data-id="${course.id}">${course.status === "Evaluated" ? "Evaluated ✓" : "Evaluate"} ${course.status === "Evaluated" ? "" : icon("arrow")}</button></div></article>`;
}

function lecturerView() {
  const levelCourses = courses.filter(course => course.level === state.selectedLevel);
  const relevant = state.reviews.filter(review => review.type === "lecturer" && review.level === state.selectedLevel);
  const levelAvg = average(relevant.map(review => review.rating));
  return `${header("TEACHING INSIGHTS", "A clearer view of your classroom.", "Reflect on the moments that move learning forward.", `<button class="button button-outline" data-action="lecturer-sign-in">↗ Lecturer sign in</button>`)}
    <section class="lecturer-banner"><div class="lecturer-banner-copy"><span class="hero-label"><span class="live-dot"></span> YOUR TEACHING SPACE</span><h2>Every perspective<br>helps us <span class="hero-accent">grow.</span></h2><p>Thoughtful, anonymous feedback gives you a clearer picture of how your students are learning.</p></div></section>${lecturerFeedbackSection()}
    <section class="section-block lecturer-section"><div class="section-heading"><div><div class="eyebrow">YOUR COURSES</div><h2>Classroom reflections</h2></div><div class="lecturer-controls"><label class="select-wrap">${icon("filter")}<select id="lecturer-course-select"><option value="">Choose a course</option>${levelCourses.map(course=>`<option value="${course.id}" ${state.selectedCourseId===course.id?"selected":""}>${course.code} · ${course.name}</option>`).join("")}</select></label><span class="privacy-inline">Anonymous & aggregated</span></div></div>
      <div class="level-tabs">${[100,200,300,400].map(level => `<button class="level-tab ${state.selectedLevel === level ? "selected" : ""}" data-action="level" data-level="${level}">Level ${level}</button>`).join("")}</div>
      <div class="lecturer-summary"><div class="summary-label">LEVEL ${state.selectedLevel} · THIS SEMESTER</div><div><strong>${relevant.length ? levelAvg : "—"}</strong><span>${stars(Number(levelAvg))}</span><small>${relevant.length ? `${relevant.length} anonymized class reviews` : "No class feedback yet"}</small></div><div class="summary-trend">${state.selectedLevel === 300 ? "↑ 0.3" : "Steady"}<small>from last month</small></div></div>
      ${levelCourses.length ? `<div class="lecturer-course-list">${levelCourses.map(course => `<article class="lecturer-course"><span class="course-art compact ${course.color}"><span>${course.code.split(" ")[0]}</span></span><div class="lecturer-course-copy"><div class="course-code">${course.code} <span>·</span> ${course.level}</div><h3>${course.name}</h3><p>${course.reviews} responses this semester · ${stars(course.rating)} <b>${course.rating.toFixed(1)}</b></p></div><div class="lecturer-course-actions"><button class="button button-outline small-button" data-action="class-summary" data-id="${course.id}">Weekly summary</button><button class="button button-primary small-button" data-action="class-evaluate" data-id="${course.id}">Evaluate class ${icon("arrow")}</button></div></article>`).join("")}</div>` : `<div class="empty-state">No courses assigned at Level ${state.selectedLevel} yet.</div>`}
    </section>`;
}

function lecturerFeedbackSection() {
  const data = state.myFeedback;
  if (state.currentUser?.role !== "Lecturer" || !data) {
    return `<section class="section-block lecturer-feedback"><div class="empty-state"><strong>Sign in to see your feedback</strong><p>Your anonymous class ratings, recurring themes and suggestions appear here once you sign in.</p><button class="button button-primary small-button" data-action="lecturer-sign-in">Lecturer sign in ${icon("arrow")}</button></div></section>`;
  }
  if (!data.totalReviews) {
    return `<section class="section-block lecturer-feedback"><div class="section-heading"><div><div class="eyebrow">YOUR FEEDBACK · ANONYMOUS</div><h2>How your classes are going</h2></div><span class="privacy-inline">Aggregated · no student identifiers</span></div><div class="empty-state">No feedback for ${safe(data.lecturer || "your courses")} in this semester yet.</div></section>`;
  }
  const courses = data.courses || [];
  const tags = (data.tags || []).slice(0, 8);
  const recent = data.recent || [];
  return `<section class="section-block lecturer-feedback"><div class="section-heading"><div><div class="eyebrow">YOUR FEEDBACK · ANONYMOUS</div><h2>How your classes are going</h2></div><span class="privacy-inline">Aggregated · no student identifiers</span></div>
    <section class="admin-kpis lecturer-kpis"><article class="kpi-card"><div><span>TOTAL RESPONSES</span></div><strong>${fmt(data.totalReviews)}</strong><small>${fmt(data.studentReviews)} student · ${fmt(data.lecturerReviews)} class</small></article><article class="kpi-card"><div><span>AVERAGE RATING</span></div><strong>${Number(data.averageRating || 0).toFixed(1)}<small class="kpi-outof">/ 5</small></strong><small>across your courses</small></article><article class="kpi-card warning-kpi"><div><span>NEEDS ATTENTION</span></div><strong>${String(data.needsAttention || 0).padStart(2, "0")}<small class="kpi-outof"> reviews</small></strong><small><b class="warning-text">Below 2.5 rating</b></small></article></section>
    <div class="lecturer-feedback-grid"><article class="panel"><div class="eyebrow">BY COURSE</div><h2>Course performance</h2>${courses.map(course => `<div class="question-breakdown"><span>${safe(course.courseCode)} · ${safe(course.course)}</span><b>${Number(course.rating).toFixed(1)}<small> / 5 · ${course.reviews} responses</small></b></div>`).join("") || `<div class="empty-state">No course data yet.</div>`}</article><article class="panel"><div class="eyebrow">RECURRING THEMES</div><h2>What students mention</h2>${tags.length ? `<div class="tag-cloud">${tags.map(item => `<span class="tag">${safe(item.tag)} <b>${item.count}</b></span>`).join("")}</div>` : `<div class="empty-state">No themes tagged yet.</div>`}</article></div>
    ${recent.length ? `<article class="panel lecturer-recent"><div class="eyebrow">RECENT SUGGESTIONS</div><h2>In students' words</h2><div class="suggestion-list">${recent.map(item => `<div class="suggestion-item"><div class="suggestion-head"><strong>${safe(item.courseCode)}</strong><span class="review-rating ${item.rating < 2.5 ? "low-rating" : ""}">★ ${Number(item.rating).toFixed(1)}</span></div><p>${safe(item.suggestion)}</p><small>${new Date(`${item.date}T12:00:00`).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}</small></div>`).join("")}</div></article>` : ""}
  </section>`;
}

function adminView() {
  const currentReviews = semesterReviews();
  const studentReviews = currentReviews.filter(review => review.type === "student");
  const lecturerReviews = currentReviews.filter(review => review.type === "lecturer");
  const local = buildLocalAnalytics(currentReviews);
  // Prefer server-computed KPIs; fall back to the local sample when offline.
  const analytics = state.analytics || local.summary;
  const months = state.history && Array.isArray(state.history.months) && state.history.months.length
    ? state.history.months
    : local.history.months;
  const studentCount = Number(analytics.studentReviews) || 0;
  const lecturerCount = Number(analytics.lecturerReviews) || 0;
  const overallRating = Number(analytics.averageRating) ? Number(analytics.averageRating).toFixed(1) : "—";
  const attentionCount = Number(analytics.needsAttention) || 0;
  const distribution = Array.isArray(analytics.distribution) && analytics.distribution.length
    ? analytics.distribution
    : local.summary.distribution;
  const levelRows = Array.isArray(analytics.levels) && analytics.levels.length ? analytics.levels : local.summary.levels;

  const spark = key => sparkline(months.map(month => Number(month[key]) || 0));
  const delta = (key, asPoints = false) => {
    if (months.length < 2) return `<small>this semester</small>`;
    const previous = Number(months[months.length - 2][key]) || 0;
    const latest = Number(months[months.length - 1][key]) || 0;
    if (!latest && !previous) return `<small>no activity this month</small>`;
    const change = latest - previous;
    const positive = change >= 0;
    const amount = asPoints
      ? Math.abs(change).toFixed(1)
      : previous
        ? `${Math.abs((change / previous) * 100).toFixed(1)}%`
        : `${Math.abs(change)}`;
    return `<small><b class="${positive ? "positive-text" : "warning-text"}">${positive ? "↑" : "↓"} ${amount}</b> vs last month</small>`;
  };
  const legend = distribution.map(band => `<span><i class="legend-dot ${band.key}"></i> ${band.label} <b>${band.percent}%</b></span>`).join("");
  return `${header("FACULTY OVERVIEW", "Good morning, Faculty Office.", "A pulse on teaching and learning across Central University.", `<label class="select-wrap">${icon("calendar")}<select id="semester-select"><option>2026-27 · Semester 1</option><option>2025-26 · Semester 2</option><option>2025-26 · Semester 1</option></select></label><button class="button button-primary" data-action="export">Export report</button>`)}
    <section class="admin-kpis"><article class="kpi-card"><div><span>STUDENT REVIEWS</span></div><strong>${fmt(studentCount)}</strong>${delta("studentReviews")}<div class="kpi-spark">${spark("studentReviews")}</div></article><article class="kpi-card"><div><span>LECTURER REVIEWS</span></div><strong>${fmt(lecturerCount)}</strong>${delta("lecturerReviews")}<div class="kpi-spark">${spark("lecturerReviews")}</div></article><article class="kpi-card"><div><span>AVERAGE RATING</span></div><strong>${overallRating}<small class="kpi-outof">/ 5</small></strong>${delta("averageRating", true)}<div class="kpi-spark">${spark("averageRating")}</div></article><article class="kpi-card warning-kpi"><div><span>NEEDS ATTENTION</span></div><strong>${String(attentionCount).padStart(2,"0")}<small class="kpi-outof"> reviews</small></strong><small><b class="warning-text">Below 2.5 rating</b></small><div class="kpi-spark">${spark("needsAttention")}</div></article></section>
    <section class="admin-charts"><article class="panel trend-panel"><div class="panel-heading"><div><div class="eyebrow">REVIEW ACTIVITY</div><h2>Feedback over time</h2></div><span class="quiet-select">Last 6 months</span></div>${trendChart(months)}</article><article class="panel distribution-panel"><div class="panel-heading"><div><div class="eyebrow">STUDENT REVIEWS</div><h2>Rating distribution</h2></div><button class="more-button">···</button></div><div class="distribution-layout">${donutChart(overallRating, distribution)}<div class="distribution-legend">${legend}</div></div></article></section>
    <section class="section-block admin-levels"><div class="section-heading"><div><div class="eyebrow">ACADEMIC PROGRESS</div><h2>Level progress reports</h2></div><button class="text-button" data-action="level-report">Full report ${icon("arrow")}</button></div><div class="level-progress">${levelRows.map(entry=>{const count=entry.count;const score=entry.score;return `<article class="level-card"><div><span>LEVEL ${entry.level}</span><span class="level-badge">${count ? `${count} reviews` : "—"}</span></div><strong>${count && score ? Number(score).toFixed(1) : "—"}<small> / 5.0</small></strong><div class="progress-track"><span style="width:${count && score ? Number(score)*20 : 6}%"></span></div><small class="progress-caption">${count ? "Review coverage developing" : "Awaiting semester reviews"}</small></article>`}).join("")}</div></section>
    <section class="section-block"><div class="section-heading"><div><div class="eyebrow">RECENT FEEDBACK</div><h2>Review activity</h2></div><button class="text-button" data-action="student-details">View all activity ${icon("arrow")}</button></div><div class="review-panels"><article class="review-panel"><div class="review-panel-heading"><div><h3>Student to lecturer</h3><p>${fmt(studentCount)} reviews this semester</p></div><button class="text-button" data-action="student-details">View details ${icon("arrow")}</button></div>${studentReviews.slice(0,3).map(reviewRow).join("") || `<div class="empty-state">No student reviews yet.</div>`}</article><article class="review-panel"><div class="review-panel-heading"><div><h3>Lecturer to class</h3><p>${fmt(lecturerCount)} reviews this semester</p></div><button class="text-button" data-action="lecturer-details">View details ${icon("arrow")}</button></div>${lecturerReviews.slice(0,3).map(reviewRow).join("") || `<div class="empty-state">No class reviews yet.</div>`}</article></div></section>`;
}

function sparkline(values) {
  const list = values && values.length ? values.map(value => Number(value) || 0) : [0];
  const max = Math.max(1, ...list);
  const step = list.length > 1 ? 120 / (list.length - 1) : 120;
  const points = list.map((value, index) => `${(index * step).toFixed(1)},${(32 - (value / max) * 28).toFixed(1)}`).join(" ");
  return `<svg viewBox="0 0 120 34" preserveAspectRatio="none" aria-hidden="true"><polyline points="${points}" fill="none" stroke="currentColor" stroke-width="2"/></svg>`;
}

function trendChart(months) {
  if (!months || !months.length) return `<div class="empty-state">No review activity recorded yet.</div>`;
  const studentValues = months.map(month => Number(month.studentReviews) || 0);
  const lecturerValues = months.map(month => Number(month.lecturerReviews) || 0);
  const maxVal = niceMax(Math.max(1, ...studentValues, ...lecturerValues));
  const width = 650, height = 200, padTop = 20, baseY = 190;
  const stepX = months.length > 1 ? width / (months.length - 1) : width;
  const toPoints = values => values.map((value, index) => [index * stepX, baseY - (value / maxVal) * (baseY - padTop)]);
  const toPath = points => points.map(([x, y], index) => `${index === 0 ? "M" : "L"} ${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const studentPath = toPath(toPoints(studentValues));
  const lecturerPath = toPath(toPoints(lecturerValues));
  const areaPath = `${studentPath} L ${width} ${height} L 0 ${height} Z`;
  const total = months.reduce((sum, month) => sum + (Number(month.total) || 0), 0);
  const yLabels = [1, 0.75, 0.5, 0.25, 0].map(fraction => fmt(Math.round(maxVal * fraction)));
  return `<div class="chart-legend"><span><i class="legend-dot crimson"></i> Student reviews</span><span><i class="legend-dot lavender-dot"></i> Lecturer reviews</span><span class="chart-total">Total <strong>${fmt(total)}</strong></span></div><div class="trend-chart"><div class="chart-y-labels">${yLabels.map(label => `<span>${label}</span>`).join("")}</div><div class="chart-main"><div class="chart-grid">${Array.from({ length: 5 }, () => "<i></i>").join("")}</div><svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" class="chart-lines"><defs><linearGradient id="chart-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#c81e2b" stop-opacity=".16"/><stop offset="1" stop-color="#c81e2b" stop-opacity="0"/></linearGradient></defs><path d="${areaPath}" fill="url(#chart-fill)"/><path d="${studentPath}" fill="none" stroke="#c81e2b" stroke-width="3"/><path d="${lecturerPath}" fill="none" stroke="#a9a2c3" stroke-width="2.5" stroke-dasharray="6 6"/></svg><div class="chart-x-labels">${months.map(month => `<span>${monthLabel(month.month)}</span>`).join("")}</div></div></div>`;
}

function donutChart(rating, distribution) {
  const colors = { excellent: "#c81e2b", good: "#dd9ba2", average: "#eac48b", low: "#e8e8ec" };
  let cursor = 0;
  const stops = [];
  (distribution || []).forEach(band => {
    const start = cursor;
    cursor += Number(band.percent) || 0;
    stops.push(`${colors[band.key] || "#e8e8ec"} ${start}% ${cursor}%`);
  });
  if (cursor < 100) stops.push(`#e8e8ec ${cursor}% 100%`);
  const gradient = stops.length ? stops.join(",") : "#e8e8ec 0% 100%";
  return `<div class="donut" style="background:conic-gradient(${gradient})"><div><strong>${rating}</strong><small>out of 5.0</small></div></div>`;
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
  return `${header(type === "student" ? "STUDENT VOICE" : "CLASSROOM INSIGHTS", type === "student" ? "Student evaluations." : "Lecturer class evaluations.", "Explore anonymous feedback and teaching trends across the semester.", `<button class="button button-outline" data-action="back-dashboard">← Dashboard</button>`)}
    <div class="detail-tools"><label class="search-box">${icon("search")}<input type="search" id="review-search" placeholder="Search courses or lecturers..." value="${safe(state.search)}"></label><label class="select-wrap">${icon("filter")}<select id="type-filter"><option value="all">All review types</option><option value="student" ${state.typeFilter==="student"?"selected":""}>Student to lecturer</option><option value="lecturer" ${state.typeFilter==="lecturer"?"selected":""}>Lecturer to class</option></select></label><label class="select-wrap">${icon("calendar")}<select id="level-filter"><option value="all">All levels</option>${[100,200,300,400].map(level=>`<option value="${level}" ${state.levelFilter===String(level)?"selected":""}>Level ${level}</option>`).join("")}</select></label></div>
    <section class="detail-breakdowns"><article class="panel breakdown-panel"><div class="eyebrow">STAR DISTRIBUTION</div><h2>${type==="student"?"Overall lecture rating":"Overall class rating"}</h2>${ratingDistribution.slice().reverse().map(item=>`<div class="rating-distribution-row"><span>${item.rating} <i>★</i></span><div class="progress-track"><span style="width:${item.count/maxRatingCount*100}%"></span></div><b>${item.count}</b></div>`).join("")}</article><article class="panel breakdown-panel"><div class="eyebrow">QUESTIONNAIRE BREAKDOWN</div><h2>What matters to learners</h2>${breakdownQuestions.map(question=>{const score=average(breakdownReviews.map(review=>Number(review.answers?.[question.key]||0)).filter(value=>value>0));return `<div class="question-breakdown"><span>${question.label}</span><b>${breakdownReviews.length?score:"—"}<small> / 5</small></b></div>`}).join("")}</article></section>
    <section class="detail-table panel"><div class="table-heading"><div><div class="eyebrow">ANONYMIZED FEEDBACK</div><h2>${details.length} recent reviews</h2></div><span class="privacy-inline">No student identifiers</span></div><div class="table-wrap"><table><thead><tr><th>COURSE</th><th>LECTURER</th><th>REVIEW TYPE</th><th>RATING</th><th>DATE</th><th>FEEDBACK</th></tr></thead><tbody>${details.map(review=>`<tr><td><strong>${review.courseCode}</strong><small>${review.course}</small></td><td>${review.lecturer}<small>Level ${review.level}</small></td><td><span class="type-badge ${review.type}">${review.type==="student"?"Student → Lecturer":"Lecturer → Class"}</span></td><td class="${review.rating<2.5?"low-rating":""}">★ ${review.rating.toFixed(1)}</td><td>${new Date(`${review.date}T12:00:00`).toLocaleDateString("en-GB",{day:"2-digit",month:"short",year:"numeric"})}</td><td>${safe(review.suggestion || "No written suggestion")}</td></tr>`).join("") || `<tr><td colspan="6" class="empty-state">No feedback matches your search.</td></tr>`}</tbody></table></div></section>`;
}

function surveyView() {
  return `${header("RESEARCH & ONBOARDING", "Help shape the way we listen.", "Three short parts. One better way to learn together.", "")}<div class="survey-progress"><span class="survey-step current"><i>01</i><b>Today</b><small>Your current experience</small></span><span class="survey-connector"></span><span class="survey-step"><i>02</i><b>The online tool</b><small>Features & access</small></span><span class="survey-connector"></span><span class="survey-step"><i>03</i><b>Your perspective</b><small>Trust & what matters</small></span></div><form id="baseline-form" class="survey-form panel"><div class="eyebrow">PART 1 OF 3</div><h2>Let's start with today.</h2><p class="form-intro">Tell us about your experience with the current physical course evaluation process.</p>
    <label class="form-question">How are course evaluations currently completed?<div class="choice-grid"><label><input type="radio" name="current" value="Paper forms" required><span>Paper forms</span></label><label><input type="radio" name="current" value="Online form"><span>Online form</span></label><label><input type="radio" name="current" value="Not sure"><span>Not sure</span></label></div></label>
    <label class="form-question">How easy is it to share honest feedback today?<div class="range-labels"><span>Not easy</span><span>Very easy</span></div><input class="survey-range" type="range" min="1" max="5" value="3" name="ease"></label>
    <label class="form-question">What would make it easier for you to take part?<textarea name="need" placeholder="A little more about what would help..."></textarea></label>
    <div class="survey-foot"><span>◉ &nbsp; Your responses are confidential</span><button class="button button-primary" type="submit">Continue to Part 2 ${icon("arrow")}</button></div></form>`;
}

function evaluationModal(course, type) {
  const isClass = type === "lecturer";
  const formQuestions = isClass ? classQuestions : questions;
  const title = isClass ? "Classroom reflection" : "Share your perspective";
  modalRoot.innerHTML = `<div class="modal-backdrop" data-action="close-modal"><section class="evaluation-modal glass" role="dialog" aria-modal="true" aria-labelledby="modal-title"><button class="modal-close" data-action="close-modal" aria-label="Close dialog">×</button><div class="modal-kicker">${isClass?"CLASS FEEDBACK · ANONYMOUS":"YOUR VOICE · ALWAYS ANONYMOUS"}</div><div class="modal-course"><span class="course-art compact ${course.color}"><span>${course.code.split(" ")[0]}</span></span><div><strong>${course.code} · ${course.name}</strong><small>${isClass?course.lecturer:course.lecturer} · ${isClass?"Class reflection":"Lecture evaluation"}</small></div></div><h2 id="modal-title">${title}</h2><p class="modal-subtitle">A few quick taps. Your feedback helps shape what comes next.</p><form id="evaluation-form" data-course="${course.id}" data-type="${type}"><div class="questions-list">${formQuestions.map((question,index)=>`<div class="question-row"><span class="question-index">${String(index+1).padStart(2,"0")}</span><label for="q-${question.key}">${question.label}</label><select required name="${question.key}" id="q-${question.key}" aria-label="${question.label}"><option value="">Rate</option><option value="1">1 · Not really</option><option value="2">2 · A little</option><option value="3">3 · Somewhat</option><option value="4">4 · Mostly</option><option value="5">5 · Definitely</option></select></div>`).join("")}</div><fieldset class="rating-field"><legend>Overall, how would you rate this ${isClass?"class":"lecture"}?</legend><div class="star-picker" role="radiogroup" aria-label="Overall rating">${[1,2,3,4,5].map(number=>`<button type="button" class="rating-star" data-action="rate" data-value="${number}" aria-label="${number} star${number===1?"":"s"}" aria-checked="false">★</button>`).join("")}</div><div class="rating-labels"><span>Poor</span><span id="rating-label">Select a rating</span><span>Excellent</span></div><input type="hidden" name="rating" required></fieldset><div class="suggestion-field"><div><label for="suggestion">One thing that could be even better?</label><small>Optional · Your ideas are always welcome</small></div><textarea name="suggestion" id="suggestion" maxlength="400" placeholder="Share an idea for next time..."></textarea><div class="tag-picks">${(isClass?["#Pace","#Reinforcement","#Participation","#Examples"]:["#Pace","#Examples","#AudioVisual","#Clarity"]).map(tag=>`<button type="button" class="tag-pick" data-action="tag" data-tag="${tag}">${tag}</button>`).join("")}</div></div><div class="modal-footer"><span>◉ &nbsp; No names. No judgement. Just progress.</span><button class="button button-primary" type="submit">Send feedback ${icon("arrow")}</button></div></form></section></div>`;
  modalRoot.querySelector(".modal-backdrop").addEventListener("click", event => { if (event.target === event.currentTarget) closeModal(); });
  modalRoot.querySelector("form").addEventListener("submit", submitEvaluation);
  modalRoot.querySelector("#suggestion").addEventListener("input", updateTextCount);
  document.addEventListener("keydown", escapeModal, { once: true });
}

function updateTextCount(event) {
  let count = document.querySelector("#suggestion-count");
  if (!count) {
    count = document.createElement("small");
    count.id = "suggestion-count";
    event.target.after(count);
  }
  count.textContent = `${event.target.value.length}/400`;
}

function escapeModal(event) { if (event.key === "Escape" && modalRoot.innerHTML) closeModal(); }
function closeModal() {
  modalRoot.innerHTML = "";
  if (!state.currentUser) showAuthGate();
}

async function submitEvaluation(event) {
  event.preventDefault();
  const form = event.currentTarget;
  try {
    if (!form.reportValidity()) return;
    const data = new FormData(form);
    if (!data.get("rating")) {
      toast("Please choose an overall star rating.", "error");
      return;
    }
    const course = courses.find(item => item.id === form.dataset.course);
    const sessionId = `${course.id}:${new Date().toISOString().slice(0,10)}:${form.dataset.type}`;
    const receipt = await makeReceipt(state.currentUser.email, sessionId, await ledger.salt());
    if (await ledger.has(receipt)) {
      closeModal();
      toast("Your feedback for this session has already been recorded.");
      return;
    }
    const answers = Object.fromEntries((form.dataset.type === "lecturer" ? classQuestions : questions).map(question => [question.key, Number(data.get(question.key))]));
    const review = {
      id: `local-${crypto.randomUUID()}`,
      type: form.dataset.type,
      courseId: course.id,
      course: course.name,
      courseCode: course.code,
      lecturer: course.lecturer,
      level: course.level,
      date: new Date().toISOString().slice(0,10),
      rating: Number(data.get("rating")),
      answers,
      tags: [...form.querySelectorAll(".tag-pick.selected")].map(button => button.dataset.tag),
      suggestion: String(data.get("suggestion") || "").trim(),
      synced: false
    };
    await reviewStore.add(review);
    await ledger.add({ receipt, createdAt: new Date().toISOString() });
    state.reviews.push(review);
    closeModal();
    toast(navigator.onLine ? "Feedback saved securely on this device." : "Saved Offline — Will Sync Automatically");
    if (navigator.onLine) syncQueuedReviews();
    else registerBackgroundSync();
    render();
  } catch (error) {
    console.error("Could not save evaluation locally.", error);
    toast("Your feedback could not be saved on this device. Please try again.", "error");
  }
}

async function syncQueuedReviews() {
  if (!navigator.onLine) return;
  const queued = state.reviews.filter(review => !review.synced);
  if (state.syncing) return;
  state.syncing = true;
  for (const review of queued) {
    try {
      const result = await sendEvaluation(review);
      review.synced = true;
      await reviewStore.update(review);
      if (result.demo) toast("Demo sync complete on this device. Configure CU_API_BASE_URL to connect a server.");
    } catch (error) {
      console.error("Evaluation sync failed and will be retried.", error);
    }
  }
  if (queued.length) render();
  updateNetworkStatus();
}

async function registerBackgroundSync() {
  if ("serviceWorker" in navigator && "SyncManager" in window) {
    try {
      const registration = await navigator.serviceWorker.ready;
      await registration.sync.register("sync-evaluations");
    } catch (error) {
      console.warn("Background sync registration was unavailable; retrying on next connection.", error);
    }
  }
}

function updateNetworkStatus() {
  const status = document.querySelector("#network-status");
  status.classList.toggle("offline", !navigator.onLine);
  status.querySelector("span").textContent = navigator.onLine ? "Online" : "Offline";
}

function quickLaunch() {
  const department = state.currentUser.department || "Information Technology";
  const departmentCourses = courses.filter(course => course.department === department);
  modalRoot.innerHTML = `<div class="modal-backdrop" data-action="close-modal"><section class="evaluation-modal quick-modal glass" role="dialog" aria-modal="true"><button class="modal-close" data-action="close-modal" aria-label="Close dialog">×</button><div class="modal-kicker">QUICK EVALUATE · ${safe(department).toUpperCase()}</div><h2>Jump right into a review.</h2><p class="modal-subtitle">Enter the lecture PIN shared by your lecturer, or choose one of your department courses.</p><form id="quick-form"><label class="form-question">Lecture PIN or QR token<div class="quick-input"><input name="token" autocomplete="off" placeholder="e.g. CU-302-8452" maxlength="24"><button class="button button-primary" type="submit">Find lecture</button></div></label></form><div class="quick-divider"><span>OR CHOOSE A COURSE</span></div>${departmentCourses.map(course=>`<button class="quick-course" data-action="quick-course" data-id="${course.id}"><span class="course-art compact ${course.color}"><span>${course.code.split(" ")[0]}</span></span><span><b>${course.code} · ${course.name}</b><small>${course.lecturer}</small></span>${icon("arrow")}</button>`).join("")}</section></div>`;
  modalRoot.querySelector(".modal-backdrop").addEventListener("click", event => { if(event.target===event.currentTarget) closeModal(); });
  modalRoot.querySelector("#quick-form").addEventListener("submit",event=>{event.preventDefault();const token=new FormData(event.currentTarget).get("token").trim();const match=/CU-(\d{3})-\d{4}/i.exec(token);const course=match?courses.find(item=>item.code.endsWith(match[1])):null;if(course){evaluationModal(course,"student");return;}toast(token?"That PIN wasn't recognized. Ask your lecturer for the current lecture code.":"Enter your lecture PIN to continue.","error");});
}

function classEvaluationModal(course) {
  modalRoot.innerHTML = `<div class="modal-backdrop" data-action="close-modal"><section class="evaluation-modal class-modal glass" role="dialog" aria-modal="true"><button class="modal-close" data-action="close-modal" aria-label="Close dialog">×</button><div class="modal-kicker">ANONYMIZED CLASS SUMMARY</div><div class="modal-course"><span class="course-art compact ${course.color}"><span>${course.code.split(" ")[0]}</span></span><div><strong>${course.code} · ${course.name}</strong><small>${course.lecturer} · Level ${course.level}</small></div></div><h2>This week's class pulse.</h2><p class="modal-subtitle">A thoughtful overview of your students' experience, shared without individual responses.</p><div class="class-score"><strong>${course.rating.toFixed(1)}</strong><span>${stars(course.rating)}<small>Based on ${course.reviews} semester responses</small></span><span class="positive-text">↑ 0.3 <small>from last month</small></span></div>${[["Engagement",82],["Topic understanding",76],["Preparedness",70],["Punctuality",91]].map(([label,value])=>`<div class="class-metric"><span>${label}</span><div class="progress-track"><span style="width:${value}%"></span></div><b>${value}%</b></div>`).join("")}<div class="class-comment"><span>“</span><div><p>Students are responding well to real-world examples. A slower pace through the last topic may help.</p><small>ANONYMOUS WEEKLY THEME</small></div></div><button class="button button-primary modal-full-button" data-action="close-modal">Got it ${icon("arrow")}</button></section></div>`;
  modalRoot.querySelector(".modal-backdrop").addEventListener("click", event=>{if(event.target===event.currentTarget)closeModal();});
}

function closeModalAndNavigate(view) { closeModal(); setView(view); }

document.addEventListener("click", event => {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const { action, id } = button.dataset;
  if (action === "auth-student") showLogin("Student");
  else if (action === "auth-lecturer") showLogin("Lecturer");
  else if (action === "auth-mode") showLogin(button.dataset.role, button.dataset.mode);
  else if (action === "close-modal" && event.target === button) closeModal();
  else if (action === "evaluate") evaluationModal(courses.find(course => course.id === id), "student");
  else if (action === "class-evaluate") evaluationModal(courses.find(course => course.id === id), "lecturer");
  else if (action === "class-summary") classEvaluationModal(courses.find(course => course.id === id));
  else if (action === "rate") {
    const value = Number(button.dataset.value);
    const form = button.closest("form");
    form.querySelector('[name="rating"]').value = value;
    form.querySelectorAll(".rating-star").forEach(star => { const selected=Number(star.dataset.value)<=value;star.classList.toggle("selected",selected);star.setAttribute("aria-checked",String(Number(star.dataset.value)===value)); });
    form.querySelector("#rating-label").textContent = ["","Poor","Fair","Good","Very good","Excellent"][value];
  } else if (action === "tag") { button.classList.toggle("selected"); }
  else if (action === "quick-launch") quickLaunch();
  else if (action === "scroll-courses") document.querySelector("#my-courses")?.scrollIntoView({ behavior:"smooth" });
  else if (action === "quick-course") evaluationModal(courses.find(course=>course.id===id),"student");
  else if (action === "level") { state.selectedLevel=Number(button.dataset.level);state.selectedCourseId="";render(); }
  else if (action === "student-details") { state.typeFilter="student";state.search="";setView("studentDetails"); }
  else if (action === "lecturer-details") { state.typeFilter="lecturer";state.search="";setView("lecturerDetails"); }
  else if (action === "back-dashboard") setView("admin");
  else if (action === "export") exportReport();
  else if (action === "level-report") toast("Level progress reports are shown above for Levels 100–400.");
  else if (action === "all-courses") toast("Showing all courses for your current semester.");
  else if (action === "privacy") toast("Evaluations contain no student identity. A one-way receipt prevents duplicates.");
  else if (action === "lecturer-sign-in") showLogin("Lecturer");
  else if (action === "student-sign-in") showLogin("Student");
  else if (action === "sign-out") signOut();
  else if (action === "open-auth") showAuthGate();
});

document.addEventListener("input", event => {
  if (event.target.id === "review-search") { state.search=event.target.value;const cursor=event.target.selectionStart;render();const input=document.querySelector("#review-search");input.focus();input.setSelectionRange(cursor,cursor); }
});
document.addEventListener("change", event => {
  if (event.target.id==="type-filter") {state.typeFilter=event.target.value;render();}
  if (event.target.id==="level-filter") {state.levelFilter=event.target.value;render();}
  if (event.target.id==="semester-select") {state.selectedSemester=event.target.value;render();toast(`Showing ${event.target.value} semester summary.`);}
  if (event.target.id==="lecturer-course-select"&&event.target.value) {
    state.selectedCourseId=event.target.value;
    evaluationModal(courses.find(course=>course.id===state.selectedCourseId),"lecturer");
  }
});
document.querySelectorAll(".nav-item[data-view], .mobile-brand").forEach(button=>button.addEventListener("click",()=>{
  if(!state.currentUser){showAuthGate();return;}
  if(button.dataset.view==="admin"&&state.currentUser.role!=="Admin"){showLogin("Admin");return;}
  setView(button.dataset.view);
}));
document.querySelector("#mobile-view-select").addEventListener("change",event=>{
  if(event.target.value==="student-sign-in"){showLogin("Student");return;}
  if(event.target.value==="lecturer-sign-in"){showLogin("Lecturer");return;}
  if(!state.currentUser){showAuthGate();return;}
  if(event.target.value==="admin"&&state.currentUser.role!=="Admin"){showLogin("Admin");return;}
  setView(event.target.value);
});

function showAuthGate() {
  modalRoot.innerHTML = `<div class="modal-backdrop auth-gate"><section class="evaluation-modal login-modal glass" role="dialog" aria-modal="true"><div class="modal-kicker">CENTRAL UNIVERSITY · LECTURE EVALUATION</div><h2>Welcome to your workspace.</h2><p class="modal-subtitle">Choose how you will use the system.</p><div class="role-choice-grid"><button type="button" class="role-choice" data-action="auth-student"><strong>I'm a student</strong><small>Sign in or create a student account</small><b>Open student portal ↗</b></button><button type="button" class="role-choice" data-action="auth-lecturer"><strong>I'm a lecturer</strong><small>Sign in or create a lecturer account</small><b>Open lecturer portal ↗</b></button></div></section></div>`;
}

function showLogin(role, mode = "Sign in") {
  const departmentFields = role === "Student"
    ? `<label>School<select name="school" required><option value="School of Engineering and Technology">School of Engineering and Technology</option></select></label>
       <label>Department<select name="department" required><option value="">Select department</option><option value="Information Technology">Information Technology</option><option value="Computer Science">Computer Science</option><option value="Civil Engineering">Civil Engineering</option></select></label>`
    : "";
  const nameField = mode === "Sign up" ? `<label>Full name<input type="text" name="fullName" required placeholder="Enter your full name"></label>` : "";
  modalRoot.innerHTML = `<div class="modal-backdrop" data-action="close-modal"><section class="evaluation-modal login-modal glass" role="dialog" aria-modal="true"><button class="modal-close" data-action="close-modal" aria-label="Close dialog">×</button><div class="modal-kicker">CENTRAL UNIVERSITY · ${role.toUpperCase()} ACCESS</div><h2>${mode === "Sign up" ? "Create" : ""} ${role.toLowerCase()} account</h2><div class="auth-tabs"><button type="button" class="${mode==="Sign in"?"selected":""}" data-action="auth-mode" data-role="${role}" data-mode="Sign in">Sign in</button><button type="button" class="${mode==="Sign up"?"selected":""}" data-action="auth-mode" data-role="${role}" data-mode="Sign up">Sign up</button></div><p class="modal-subtitle">${role==="Student"?"Use your school email and select your department.":"Use your Central University lecturer email."}</p><form id="login-form" class="login-form">${nameField}<label>University email<input type="email" name="email" required placeholder="${role.toLowerCase()}@central.edu.gh"></label>${departmentFields}<label>Password<input type="password" name="password" required minlength="8" placeholder="Enter your password (8+ characters)"></label><button class="button button-primary modal-full-button" type="submit">${mode} ${icon("arrow")}</button><small>${hasBackend() ? "Use your Central University email and password." : "Demo account · Use any valid @central.edu.gh email."}</small></form></section></div>`;
  modalRoot.querySelector(".modal-backdrop").addEventListener("click",event=>{if(event.target===event.currentTarget)closeModal();});
  modalRoot.querySelector("#login-form").addEventListener("submit", async event=>{
    event.preventDefault();
    const form = event.currentTarget;
    const submitButton = form.querySelector('button[type="submit"]');
    const data = new FormData(form);
    const email = String(data.get("email") || "").trim();
    const password = String(data.get("password") || "");
    if(!/@central\.edu\.gh$/i.test(email)){toast("Please use your Central University email address.","error");return;}
    if(role==="Student"&&!data.get("department")){toast("Please select your department.","error");return;}
    const department = role === "Student" ? data.get("department") : "";
    const name = String(data.get("fullName") || deriveName(email)).trim();

    if (!hasBackend()) {
      // Local-only demo mode: no server to authenticate against.
      setUser(name, role, email, department);
      closeModal();
      setView(role === "Lecturer" ? "lecturer" : role === "Admin" ? "admin" : "student");
      return;
    }

    if (submitButton) { submitButton.disabled = true; submitButton.textContent = "Please wait…"; }
    try {
      if (mode === "Sign up") {
        await register({ email, password, name, role, department, school: data.get("school") || undefined });
      }
      const session = await login(email, password);
      setSession(session);
      const signedInRole = session.role || role;
      setUser(session.name || name, signedInRole, session.email || email, department);
      closeModal();
      await loadCourses();
      setView(signedInRole === "Lecturer" ? "lecturer" : signedInRole === "Admin" ? "admin" : "student");
      toast(mode === "Sign up" ? "Account created — you are signed in." : "Welcome back.");
    } catch (error) {
      console.error("Authentication failed.", error);
      toast(error && error.message ? error.message : "Sign-in failed. Please try again.", "error");
      if (submitButton) { submitButton.disabled = false; submitButton.innerHTML = `${mode} ${icon("arrow")}`; }
    }
  });
}

function exportReport() {
  const rows=[["Date","Type","Course","Lecturer","Level","Rating","Suggestion"],...state.reviews.map(review=>[review.date,review.type,review.courseCode,review.lecturer,review.level,review.rating,review.suggestion])];
  const csv=rows.map(row=>row.map(value=>`"${String(value).replace(/"/g,'""')}"`).join(",")).join("\r\n");
  const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
  const link=document.createElement("a");link.href=url;link.download="central-university-semester-reviews.csv";link.click();URL.revokeObjectURL(url);
  toast("Your anonymized semester report has been exported.");
}

let surveyPart=0;
document.addEventListener("submit",async event=>{
  if(event.target.id!=="baseline-form")return;
  event.preventDefault();
  const answers = {};
  for (const [key, value] of new FormData(event.target).entries()) {
    if (key in answers) answers[key] = [...[].concat(answers[key]), value];
    else answers[key] = value;
  }
  Object.assign(state.surveyAnswers || (state.surveyAnswers = {}), answers);
  if(surveyPart===0){surveyPart++;showSurveyPart(1);}
  else if(surveyPart===1){surveyPart++;showSurveyPart(2);}
  else {
    try {
      const record = { id: crypto.randomUUID(), createdAt: new Date().toISOString(), answers: state.surveyAnswers };
      await surveyStore.add(record);
      if (hasBackend()) {
        try { await submitSurvey(record); }
        catch (error) { console.warn("The survey was saved locally but could not reach the server.", error); }
      }
      state.surveyAnswers = {};
      surveyPart=0;
      setView("student");
      toast("Thank you — your baseline survey response has been saved.");
    } catch (error) {
      console.error("Could not save baseline survey response.", error);
      toast("Your survey response could not be saved. Please try again.", "error");
    }
  }
});
function showSurveyPart(part) {
  document.querySelectorAll(".survey-step").forEach((element,index)=>element.classList.toggle("current",index===part));
  const form=document.querySelector("#baseline-form");
  const heading=part===1?"How should the online tool work?":"What matters most to you?";
  const description=part===1?"Tell us how you'd like to access and use the new evaluation tool.":"Your perspective helps us build a system you can trust.";
  const choiceQuestion=(name,title,options)=>`<label class="form-question">${title}<div class="choice-grid">${options.map((option,index)=>`<label><input type="radio" name="${name}" value="${safe(option)}" ${index===0?"required":""}><span>${safe(option)}</span></label>`).join("")}</div></label>`;
  const partContent=part===1
    ? `${choiceQuestion("offline","How important is offline access?",["Not important","A little","Somewhat","Important","Very important"])}${choiceQuestion("access","How would you prefer to open a lecture review?",["QR code","Short PIN","Either option","Neither"])}${choiceQuestion("timing","When should a review be available?",["During the lecture","Right after class","Any time this week","At semester end"])}`
    : `${choiceQuestion("weekly","Would a weekly feedback summary be useful?",["Yes","No","Not sure"])}<label class="form-question">What would help you trust an online evaluation?<div class="choice-grid"><label><input type="checkbox" name="trust" value="Anonymity"><span>Clear anonymity</span></label><label><input type="checkbox" name="trust" value="Weekly summaries"><span>Weekly summaries</span></label><label><input type="checkbox" name="trust" value="Access"><span>Easy access</span></label></div></label><label class="form-question">Any worries or other needs?<textarea name="needs" placeholder="Share anything else on your mind..."></textarea></label>`;
  form.innerHTML=`<div class="eyebrow">PART ${part+1} OF 3</div><h2>${heading}</h2><p class="form-intro">${description}</p>${partContent}<div class="survey-foot"><span>◉ &nbsp; Your responses are confidential</span><button class="button button-primary" type="submit">${part===2?"Complete survey":"Continue to Part 3"} ${icon("arrow")}</button></div>`;
}

async function boot() {
  await loadReviews();
  await restoreSession();
  await loadCourses();
  updateNetworkStatus();
  window.setTimeout(()=>{document.querySelector("#splash").classList.add("splash-away");app.hidden=false;window.setTimeout(()=>document.querySelector("#splash").remove(),500);},450);
  if (!state.currentUser) {
    configureSignedOut();
    render();
    window.setTimeout(showAuthGate, 500);
  } else {
    setUser(state.currentUser.name, state.currentUser.role, state.currentUser.email || "", state.currentUser.department || "");
    setView(state.currentUser.role === "Lecturer" ? "lecturer" : state.currentUser.role === "Admin" ? "admin" : "student");
  }
  if ("serviceWorker" in navigator) {
    try {
      const registration=await navigator.serviceWorker.register("./sw.js");
      registration.addEventListener("updatefound",()=>{const worker=registration.installing;if(!worker)return;worker.addEventListener("statechange",()=>{if(worker.state==="installed"&&navigator.serviceWorker.controller)toast("A fresh version is ready — refresh to update.");});});
      navigator.serviceWorker.addEventListener("message",event=>{if(event.data?.type==="SYNC_EVALUATIONS")syncQueuedReviews();});
    } catch(error) { console.error("Service worker registration failed.",error); }
  }
}
window.addEventListener("online",()=>{updateNetworkStatus();syncQueuedReviews();});
window.addEventListener("offline",updateNetworkStatus);
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")syncQueuedReviews();});
boot();
