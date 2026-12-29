import { courses, initialReviews, questions } from "./data.js";
import { ledger, makeReceipt, reviewStore, surveyStore } from "./storage.js";
import {
  submitEvaluation as sendEvaluation,
  hasBackend,
  getToken,
  clearSession,
  userKey,
  me,
  getCourses,
  submitSurvey
} from "./api.js";
import { mountAuth, mountProfile, paintAvatar } from "./auth.js?v=43";

const content = document.querySelector("#view-content");
const modalRoot = document.querySelector("#modal-root");
const toastRegion = document.querySelector("#toast-region");
const app = document.querySelector("#app");
// A cached profile only counts as a live session when a token is present.
// Without the check a stale cached-profile entry would surface as a signed-in
// generic account after a failed or expired sign-in.
function storedSession() {
  try {
    if (!getToken()) { localStorage.removeItem(userKey()); return null; }
    const user = JSON.parse(localStorage.getItem(userKey()) || "null");
    if (user && user.role && user.name) return user;
  } catch (error) {
    // A corrupt cache falls through to a fresh signed-out state below.
  }
  localStorage.removeItem(userKey());
  return null;
}

const state = {
  view: "student",
  syncing: false,
  reviews: [],
  currentUser: storedSession()
};

const initials = name => name.split(/\s+/).slice(-2).map(part => part[0]).join("").toUpperCase();
const stars = rating => `<span class="stars" aria-label="${rating} out of 5 stars">${"★".repeat(Math.max(0, Math.round(rating)))}<span class="star-empty">${"★".repeat(5 - Math.max(0, Math.round(rating)))}</span></span>`;
const safe = value => String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);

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

function setUser(name, role, email, department = "", level = null, avatar = "") {
  state.currentUser = { name, role, email, department, level, avatar };
  localStorage.setItem(userKey(), JSON.stringify(state.currentUser));
  document.querySelector("#user-name").textContent = name;
  document.querySelector("#user-role").textContent = role === "Student" && department
    ? (level ? `${department} · Level ${level}` : department)
    : `${role} account`;
  applyAvatars(name, avatar);
  const menuName = document.querySelector(".profile-menu-name");
  const menuRole = document.querySelector(".profile-menu-role");
  if (menuName) menuName.textContent = name;
  if (menuRole) menuRole.textContent = document.querySelector("#user-role").textContent;
  setSignedInMenuItems(true);
}

// Paints the monogram (or an uploaded photo) onto every avatar in the chrome.
function applyAvatars(name, avatar) {
  [document.querySelector(".profile-chip .avatar"), document.querySelector(".top-avatar"), document.querySelector(".profile-menu-avatar")].forEach(node => {
    if (!node) return;
    node.textContent = initials(name);
    paintAvatar(node, avatar);
  });
}

// The profile menu swaps between the signed-out and signed-in action sets.
function setSignedInMenuItems(signedIn) {
  document.querySelectorAll('.profile-menu-item[data-action="edit-profile"], .profile-menu-item[data-action="change-password"], .profile-menu-item[data-action="sign-out"]').forEach(el => { el.hidden = !signedIn; });
  document.querySelectorAll('.profile-menu-item[data-action="student-sign-in"]').forEach(el => { el.hidden = signedIn; });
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
    // This portal is for students only: never adopt a lecturer/admin session,
    // even if one leaked into this namespace.
    if (profile.role !== "Student") {
      clearSession();
      state.currentUser = null;
      localStorage.removeItem(userKey());
      return;
    }
    state.currentUser = {
      name: profile.name || deriveName(profile.email),
      role: profile.role,
      email: profile.email || "",
      department: profile.department || "",
      level: profile.level || null,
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
  configureSignedOut();
  render();
  closeModal();
  toast("You have been signed out.");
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

function configureSignedOut() {
  document.querySelectorAll(".avatar, .top-avatar").forEach(node => { node.textContent = "–"; paintAvatar(node, ""); });
  const nameEl = document.querySelector("#user-name");
  const roleEl = document.querySelector("#user-role");
  if (nameEl) nameEl.textContent = "Not signed in";
  if (roleEl) roleEl.textContent = "Choose a portal to continue";
  const menuName = document.querySelector(".profile-menu-name");
  const menuRole = document.querySelector(".profile-menu-role");
  if (menuName) menuName.textContent = "Not signed in";
  if (menuRole) menuRole.textContent = "Choose a portal to continue";
  setSignedInMenuItems(false);
}

function signedOutView() {
  return `${header("WELCOME", "Central University lecture evaluation", "Sign in to open your student, lecturer or faculty workspace.", `<button class="button button-primary" data-action="open-auth">Sign in ${icon("arrow")}</button>`)}
    <section class="bottom-grid"><article class="quote-card glass"><p>Small reflections today make for remarkable classrooms tomorrow.</p><span>— CENTRAL UNIVERSITY TEACHING & LEARNING</span></article><article class="privacy-card"><div><h3>Your feedback is always anonymous</h3><p>Sign in to share what worked and what didn't. Your name is never attached to a review.</p></div></article></section>`;
}

function setView(view) {
  if (!state.currentUser) { render(); return; }
  state.view = view;
  if (view === "survey") {
    surveyPart = 0;
    state.surveyAnswers = {};
  }
  document.querySelectorAll(".nav-item[data-view]").forEach(button => button.classList.toggle("active", button.dataset.view === view));
  document.querySelector("#page-crumb").textContent = ({ student: "Student portal", survey: "Baseline survey" })[view] || "Workspace";
  document.querySelectorAll(".profile-menu-item[data-view]").forEach(item => item.classList.toggle("active", item.dataset.view === view));
  showSkeleton();
  window.setTimeout(render, 250);
}

function render() {
  content.classList.remove("view-enter");
  void content.offsetWidth;
  content.classList.add("view-enter");
  if (!state.currentUser) { content.innerHTML = signedOutView(); return; }
  if (state.view === "student") content.innerHTML = studentView();
  else if (state.view === "survey") content.innerHTML = surveyView();
}

function studentView() {
  const department = state.currentUser.department || "Information Technology";
  const level = state.currentUser.level || null;
  // Students see only the courses for their own department and year of study.
  const departmentCourses = courses.filter(course => course.department === department && (!level || course.level === level));
  const coursesPending = departmentCourses.filter(course => course.status !== "Evaluated").length;
  const queuedReviews = state.reviews.filter(review => !review.synced);
  const levelLabel = level ? ` · Level ${level}` : "";
  return `${header("MONDAY, NOVEMBER 23, 2026", `Good morning, ${safe(state.currentUser.name.split(" ")[0])}`, `School of Engineering and Technology · ${department}${levelLabel}`, `<button class="button button-outline" data-action="quick-launch">${icon("plus")} Quick evaluate</button>`)}
    ${queuedReviews.length ? `<div class="offline-notice"><div><strong>Saved Offline — Will Sync Automatically</strong><small>${queuedReviews.length} evaluation${queuedReviews.length === 1 ? "" : "s"} safely stored on this device.</small></div></div>` : ""}
    <section class="student-hero">
      <div class="hero-copy"><span class="hero-label"><span class="live-dot"></span> SEMESTER 1 · 2026/27</span><h2>A better class<br>starts with <span class="hero-accent">your voice.</span></h2><p>Share what worked, what didn't, and help your lecturers shape the next great lecture.</p><button class="button button-light" data-action="scroll-courses">Explore my courses <span>↓</span></button></div>
      <span class="hero-emblem" aria-hidden="true"><img src="./Images/CU.png" alt=""></span>
    </section>
    <section class="stat-row student-stats">
      <article class="mini-stat"><div><span>MY COURSES</span><strong>${departmentCourses.length}</strong></div><small>${department}${levelLabel}</small></article>
      <article class="mini-stat"><div><span>TO EVALUATE</span><strong>${coursesPending}</strong></div><small class="status-text">Your feedback is needed</small></article>
    </section>
    <section class="section-block" id="my-courses"><div class="section-heading"><div><div class="eyebrow">YOUR LEARNING</div><h2>Courses this semester</h2></div><button class="text-button" data-action="all-courses">View all courses ${icon("arrow")}</button></div>
      <div class="course-grid">${departmentCourses.map(courseCard).join("")}</div>
    </section>
    <section class="bottom-grid"><article class="quote-card glass"><p>Small reflections today make for remarkable classrooms tomorrow.</p><span>— CENTRAL UNIVERSITY TEACHING & LEARNING</span></article><article class="privacy-card"><div><h3>Your feedback is always anonymous</h3><p>Your name is never attached to a review. Share openly and help us grow together.</p><button class="text-button" data-action="privacy">How we protect you ${icon("arrow")}</button></div></article></section>`;
}

function courseCard(course) {
  return `<article class="course-card" data-course-card="${course.id}"><div class="course-top"><button class="more-button" aria-label="More about ${course.code}">···</button></div>
    <div class="course-code">${course.code} <span>·</span> LEVEL ${course.level}</div><h3>${course.name}</h3><div class="lecturer-line"><span class="avatar tiny">${course.initials}</span><span>${course.lecturer}</span></div>
    <div class="course-meta"><span>${course.time}</span><span>${course.room}</span></div><div class="course-footer"><span class="review-count">${stars(course.rating)} <b>${course.rating.toFixed(1)}</b> <i>(${course.reviews})</i></span><button class="course-action ${course.status === "Evaluated" ? "completed" : ""}" data-action="evaluate" data-id="${course.id}">${course.status === "Evaluated" ? "Evaluated ✓" : "Evaluate"} ${course.status === "Evaluated" ? "" : icon("arrow")}</button></div></article>`;
}

function surveyView() {
  return `${header("RESEARCH & ONBOARDING", "Help shape the way we listen.", "Three short parts. One better way to learn together.", "")}<div class="survey-progress"><span class="survey-step current"><i>01</i><b>Today</b><small>Your current experience</small></span><span class="survey-connector"></span><span class="survey-step"><i>02</i><b>The online tool</b><small>Features & access</small></span><span class="survey-connector"></span><span class="survey-step"><i>03</i><b>Your perspective</b><small>Trust & what matters</small></span></div><form id="baseline-form" class="survey-form panel"><div class="eyebrow">PART 1 OF 3</div><h2>Let's start with today.</h2><p class="form-intro">Tell us about your experience with the current physical course evaluation process.</p>
    <label class="form-question">How are course evaluations currently completed?<div class="choice-grid"><label><input type="radio" name="current" value="Paper forms" required><span>Paper forms</span></label><label><input type="radio" name="current" value="Online form"><span>Online form</span></label><label><input type="radio" name="current" value="Not sure"><span>Not sure</span></label></div></label>
    <label class="form-question">How easy is it to share honest feedback today?<div class="range-labels"><span>Not easy</span><span>Very easy</span></div><input class="survey-range" type="range" min="1" max="5" value="3" name="ease"></label>
    <label class="form-question">What would make it easier for you to take part?<textarea name="need" placeholder="A little more about what would help..."></textarea></label>
    <div class="survey-foot"><span>◉ &nbsp; Your responses are confidential</span><button class="button button-primary" type="submit">Continue to Part 2 ${icon("arrow")}</button></div></form>`;
}

function evaluationModal(course) {
  modalRoot.innerHTML = `<div class="modal-backdrop" data-action="close-modal"><section class="evaluation-modal glass" role="dialog" aria-modal="true" aria-labelledby="modal-title"><button class="modal-close" data-action="close-modal" aria-label="Close dialog">×</button><div class="modal-kicker">YOUR VOICE · ALWAYS ANONYMOUS</div><div class="modal-course"><div><strong>${course.code} · ${course.name}</strong><small>${course.lecturer} · Lecture evaluation</small></div></div><h2 id="modal-title">Share your perspective</h2><p class="modal-subtitle">A few quick taps. Your feedback helps shape what comes next.</p><form id="evaluation-form" data-course="${course.id}"><div class="questions-list">${questions.map((question,index)=>`<div class="question-row"><span class="question-index">${String(index+1).padStart(2,"0")}</span><label for="q-${question.key}">${question.label}</label><select required name="${question.key}" id="q-${question.key}" aria-label="${question.label}"><option value="">Rate</option><option value="1">1 · Not really</option><option value="2">2 · A little</option><option value="3">3 · Somewhat</option><option value="4">4 · Mostly</option><option value="5">5 · Definitely</option></select></div>`).join("")}</div><fieldset class="rating-field"><legend>Overall, how would you rate this lecture?</legend><div class="star-picker" role="radiogroup" aria-label="Overall rating">${[1,2,3,4,5].map(number=>`<button type="button" class="rating-star" data-action="rate" data-value="${number}" aria-label="${number} star${number===1?"":"s"}" aria-checked="false">★</button>`).join("")}</div><div class="rating-labels"><span>Poor</span><span id="rating-label">Select a rating</span><span>Excellent</span></div><input type="hidden" name="rating" required></fieldset><div class="suggestion-field"><div><label for="suggestion">One thing that could be even better?</label><small>Optional · Your ideas are always welcome</small></div><textarea name="suggestion" id="suggestion" maxlength="400" placeholder="Share an idea for next time..."></textarea></div><div class="modal-footer"><span>◉ &nbsp; No names. No judgement. Just progress.</span><button class="button button-primary" type="submit">Send feedback ${icon("arrow")}</button></div></form></section></div>`;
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
  if (!state.currentUser) auth.openGate();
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
    const sessionId = `${course.id}:${new Date().toISOString().slice(0,10)}:student`;
    const receipt = await makeReceipt(state.currentUser.email, sessionId, await ledger.salt());
    if (await ledger.has(receipt)) {
      closeModal();
      toast("Your feedback for this session has already been recorded.");
      return;
    }
    const answers = Object.fromEntries(questions.map(question => [question.key, Number(data.get(question.key))]));
    const review = {
      id: `local-${crypto.randomUUID()}`,
      type: "student",
      courseId: course.id,
      course: course.name,
      courseCode: course.code,
      lecturer: course.lecturer,
      level: course.level,
      date: new Date().toISOString().slice(0,10),
      rating: Number(data.get("rating")),
      answers,
      tags: [],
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
  if (state.syncing) return;
  const queued = state.reviews.filter(review => !review.synced);
  state.syncing = true;
  // Always clear the in-flight flag: leaving it set meant every submission
  // after the first sync run (including any that failed once) was skipped
  // forever, so later reviews never reached the server or the admin reports.
  try {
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
  } finally {
    state.syncing = false;
    if (queued.length) render();
    updateNetworkStatus();
  }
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
  modalRoot.innerHTML = `<div class="modal-backdrop" data-action="close-modal"><section class="evaluation-modal quick-modal glass" role="dialog" aria-modal="true"><button class="modal-close" data-action="close-modal" aria-label="Close dialog">×</button><div class="modal-kicker">QUICK EVALUATE · ${safe(department).toUpperCase()}</div><h2>Jump right into a review.</h2><p class="modal-subtitle">Enter the lecture PIN shared by your lecturer, or choose one of your department courses.</p><form id="quick-form"><label class="form-question">Lecture PIN or QR token<div class="quick-input"><input name="token" autocomplete="off" placeholder="e.g. CU-302-8452" maxlength="24"><button class="button button-primary" type="submit">Find lecture</button></div></label></form><div class="quick-divider"><span>OR CHOOSE A COURSE</span></div>${departmentCourses.map(course=>`<button class="quick-course" data-action="quick-course" data-id="${course.id}"><span><b>${course.code} · ${course.name}</b><small>${course.lecturer}</small></span>${icon("arrow")}</button>`).join("")}</section></div>`;
  modalRoot.querySelector(".modal-backdrop").addEventListener("click", event => { if(event.target===event.currentTarget) closeModal(); });
  modalRoot.querySelector("#quick-form").addEventListener("submit",event=>{event.preventDefault();const token=new FormData(event.currentTarget).get("token").trim();const match=/CU-(\d{3})-\d{4}/i.exec(token);const course=match?courses.find(item=>item.code.endsWith(match[1])):null;if(course){evaluationModal(course);return;}toast(token?"That PIN wasn't recognized. Ask your lecturer for the current lecture code.":"Enter your lecture PIN to continue.","error");});
}

document.addEventListener("click", event => {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const { action, id } = button.dataset;
  if (action === "close-modal" && event.target === button) closeModal();
  else if (action === "evaluate") evaluationModal(courses.find(course => course.id === id));
  else if (action === "rate") {
    const value = Number(button.dataset.value);
    const form = button.closest("form");
    form.querySelector('[name="rating"]').value = value;
    form.querySelectorAll(".rating-star").forEach(star => { const selected=Number(star.dataset.value)<=value;star.classList.toggle("selected",selected);star.setAttribute("aria-checked",String(Number(star.dataset.value)===value)); });
    form.querySelector("#rating-label").textContent = ["","Poor","Fair","Good","Very good","Excellent"][value];
  } else if (action === "quick-launch") quickLaunch();
  else if (action === "scroll-courses") document.querySelector("#my-courses")?.scrollIntoView({ behavior:"smooth" });
  else if (action === "quick-course") evaluationModal(courses.find(course=>course.id===id));
  else if (action === "all-courses") toast("Showing all courses for your current semester.");
  else if (action === "privacy") toast("Evaluations contain no student identity. A one-way receipt prevents duplicates.");
  else if (action === "student-sign-in") auth.openLogin("Student");
  else if (action === "edit-profile") profile.openProfile();
  else if (action === "change-password") profile.openPassword();
  else if (action === "open-auth") auth.openGate();
  else if (action === "sign-out") signOut();
});

document.addEventListener("input", event => {
  if (event.target.classList.contains("survey-range")) {
    const el = event.target;
    const pct = ((el.value - el.min) / (el.max - el.min)) * 100;
    el.style.setProperty("--fill", `${pct}%`);
    return;
  }
});
document.querySelectorAll(".nav-item[data-view], .profile-menu-item[data-view], .mobile-brand").forEach(button=>button.addEventListener("click",()=>{
  if(!state.currentUser){auth.openGate();return;}
  setView(button.dataset.view);
}));
// Profile section: the topbar avatar toggles a menu that now hosts the portal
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

const auth = mountAuth({
  modalRoot,
  notify: toast,
  nativeRole: "Student",
  portals: {
    Student: "./index.html",
    Lecturer: "./backend/public/lecturer.html",
    Admin: "./backend/public/admin-entry.html"
  },
  onAuthenticated: async ({ name, role, email, department, level, avatar }, { mode, demo }) => {
    setUser(name, role, email, department, level, avatar || "");
    if (!demo) await loadCourses();
    setView("student");
    toast(demo ? "Signed in to the local demo workspace." : (mode === "Sign up" ? "Account created — you are signed in." : "Welcome back."));
  }
});

const profile = mountProfile({
  modalRoot,
  notify: toast,
  getUser: () => state.currentUser,
  onSignOut: signOut,
  onUpdated: updated => {
    const user = state.currentUser || {};
    setUser(
      updated.name || user.name,
      user.role,
      updated.email || user.email,
      updated.department !== undefined ? updated.department : user.department,
      updated.level !== undefined ? updated.level : user.level,
      updated.avatar !== undefined ? updated.avatar : (user.avatar || "")
    );
    render();
  }
});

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
  // Push any evaluations queued by an earlier visit (for example a submission
  // dropped while the in-flight flag was stuck) so nothing stays stuck on the
  // device and missing from the faculty reports.
  syncQueuedReviews();
  window.setTimeout(()=>{document.querySelector("#splash").classList.add("splash-away");app.hidden=false;window.setTimeout(()=>document.querySelector("#splash").remove(),500);},450);
  if (!state.currentUser) {
    configureSignedOut();
    render();
    window.setTimeout(auth.openGate, 500);
  } else {
    setUser(state.currentUser.name, state.currentUser.role, state.currentUser.email || "", state.currentUser.department || "", state.currentUser.level || null, state.currentUser.avatar || "");
    setView("student");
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
