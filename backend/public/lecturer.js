// Lecturer portal — standalone entry for backend/public/lecturer.html.
// Teaching insights, level filtering and anonymized class reflections.
import { courses, initialReviews, classQuestions } from "../../data.js";
import { ledger, makeReceipt, reviewStore } from "../../storage.js";
import {
  submitEvaluation as sendEvaluation,
  hasBackend,
  getToken,
  clearSession,
  userKey,
  me,
  getCourses
} from "../../api.js";
import { mountAuth, mountProfile, paintAvatar } from "../../auth.js?v=43";

const content = document.querySelector("#view-content");
const modalRoot = document.querySelector("#modal-root");
const toastRegion = document.querySelector("#toast-region");
const app = document.querySelector("#app");
const state = {
  view: "lecturer",
  selectedLevel: 300,
  selectedCourseId: "",
  syncing: false,
  reviews: [],
  currentUser: JSON.parse(localStorage.getItem(userKey()) || "null")
};

const initials = name => name.split(/\s+/).slice(-2).map(part => part[0]).join("").toUpperCase();
const average = values => values.length ? (values.reduce((total, value) => total + value, 0) / values.length).toFixed(1) : "0.0";
const stars = rating => `<span class="stars" aria-label="${rating} out of 5 stars">${"★".repeat(Math.max(0, Math.round(rating)))}<span class="star-empty">${"★".repeat(5 - Math.max(0, Math.round(rating)))}</span></span>`;
const safe = value => String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);

function icon(name) {
  const icons = { arrow: "↗", chevron: "⌄", search: "⌕", filter: "≡", plus: "+", calendar: "▦" };
  return icons[name] || "·";
}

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

function setUser(name, role, email, department = "", avatar = "") {
  state.currentUser = { name, role, email, department, avatar };
  localStorage.setItem(userKey(), JSON.stringify(state.currentUser));
  document.querySelector("#user-name").textContent = name;
  document.querySelector("#user-role").textContent = "Lecturer account";
  applyAvatars(name, avatar);
  const menuName = document.querySelector(".profile-menu-name");
  if (menuName) menuName.textContent = name;
}

// Paints the monogram (or an uploaded photo) onto every avatar in the chrome.
function applyAvatars(name, avatar) {
  [document.querySelector(".profile-chip .avatar"), document.querySelector(".top-avatar"), document.querySelector(".profile-menu-avatar")].forEach(node => {
    if (!node) return;
    node.textContent = initials(name);
    paintAvatar(node, avatar);
  });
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
    // This portal is for lecturers only: never adopt a student/admin session.
    if (profile.role !== "Lecturer") {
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

function setView(view) {
  state.view = view;
  document.querySelectorAll(".nav-item[data-view]").forEach(button => button.classList.toggle("active", button.dataset.view === view));
  document.querySelector("#page-crumb").textContent = ({ lecturer: "Lecturer portal" })[view] || "Workspace";
  document.querySelectorAll(".profile-menu-item[data-view]").forEach(item => item.classList.toggle("active", item.dataset.view === view));
  showSkeleton();
  window.setTimeout(render, 250);
}

function render() {
  content.classList.remove("view-enter");
  void content.offsetWidth;
  content.classList.add("view-enter");
  if (state.view === "lecturer") content.innerHTML = lecturerView();
}

function lecturerView() {
  const levelCourses = courses.filter(course => course.level === state.selectedLevel);
  const relevant = state.reviews.filter(review => review.type === "lecturer" && review.level === state.selectedLevel);
  const levelAvg = average(relevant.map(review => review.rating));
  return `${header("TEACHING INSIGHTS", "A clearer view of your classroom.", "Reflect on the moments that move learning forward.", `<button class="button button-outline" data-action="switch-account">↗ Switch account</button>`)}
    <section class="lecturer-banner"><div class="lecturer-banner-copy"><span class="hero-label"><span class="live-dot"></span> YOUR TEACHING SPACE</span><h2>Every perspective<br>helps us <span class="hero-accent">grow.</span></h2><p>Thoughtful, anonymous feedback gives you a clearer picture of how your students are learning.</p></div></section>
    <section class="section-block lecturer-section"><div class="section-heading"><div><div class="eyebrow">YOUR COURSES</div><h2>Classroom reflections</h2></div><div class="lecturer-controls">${courseSearchMarkup()}<span class="privacy-inline">Anonymous & aggregated</span></div></div>
      <div class="level-tabs">${[100,200,300,400].map(level => `<button class="level-tab ${state.selectedLevel === level ? "selected" : ""}" data-action="level" data-level="${level}">Level ${level}</button>`).join("")}</div>
      <div class="lecturer-summary"><div class="summary-label">LEVEL ${state.selectedLevel} · THIS SEMESTER</div><div><strong>${relevant.length ? levelAvg : "—"}</strong><span>${stars(Number(levelAvg))}</span><small>${relevant.length ? `${relevant.length} anonymized class reviews` : "No class feedback yet"}</small></div><div class="summary-trend">${state.selectedLevel === 300 ? "↑ 0.3" : "Steady"}<small>from last month</small></div></div>
      ${levelCourses.length ? `<div class="lecturer-course-list">${levelCourses.map(course => `<article class="lecturer-course"><div class="lecturer-course-copy"><div class="course-code">${course.code} <span>·</span> ${course.level}</div><h3>${course.name}</h3><p>${course.reviews} responses this semester · ${stars(course.rating)} <b>${course.rating.toFixed(1)}</b></p></div><div class="lecturer-course-actions"><button class="button button-outline small-button" data-action="class-summary" data-id="${course.id}">Weekly summary</button><button class="button button-primary small-button" data-action="class-evaluate" data-id="${course.id}">Evaluate class ${icon("arrow")}</button></div></article>`).join("")}</div>` : `<div class="empty-state">No courses assigned at Level ${state.selectedLevel} yet.</div>`}
    </section><section class="section-block"><div class="section-heading"><div><div class="eyebrow">WEEKLY SNAPSHOT</div><h2>What your students are saying</h2></div><span class="trend-note positive-text">↑ 8% engagement this week</span></div><div class="weekly-card"><div class="weekly-copy"><div><h3>Students are responding to real-world examples</h3><p>Across your classes, practical examples and discussion are helping ideas stick.</p></div></div><div class="weekly-bars">${[40,66,54,78,60,92,72].map((height,index)=>`<span style="height:${height}%"><i>${["M","T","W","T","F","S","S"][index]}</i></span>`).join("")}</div></div></section>`;
}

// Free-text course search so a lecturer can jump straight to a class by typing
// its code or name instead of scrolling a dropdown. Matches span every level so
// the level tab never hides the course being looked for; picking a result
// switches the level tab to that course's level to keep the view consistent.
function courseSearchMarkup() {
  return `<div class="course-search" data-course-search><label class="search-box">${icon("search")}<input id="lecturer-course-search" type="text" placeholder="Search your courses" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="course-search-results" aria-autocomplete="list" aria-label="Search your courses"><button type="button" class="course-search-clear" data-action="course-search-clear" aria-label="Clear course search" hidden>×</button></label><div class="course-search-results" id="course-search-results" role="listbox" aria-label="Matching courses" hidden></div></div>`;
}

function courseMatches(term) {
  const query = term.trim().toLowerCase();
  if (!query) return [];
  return courses
    .filter(course => `${course.code} ${course.name}`.toLowerCase().includes(query))
    .slice(0, 8);
}

function renderCourseResults(term) {
  const input = document.querySelector("#lecturer-course-search");
  const box = document.querySelector("#course-search-results");
  if (!input || !box) return;
  const clearButton = document.querySelector(".course-search-clear");
  if (clearButton) clearButton.hidden = !term;
  if (!term.trim()) { box.hidden = true; box.innerHTML = ""; input.setAttribute("aria-expanded", "false"); return; }
  const matches = courseMatches(term);
  box.innerHTML = matches.length
    ? matches.map(course => `<button type="button" class="course-search-option" role="option" data-action="course-search-pick" data-id="${course.id}"><strong>${safe(course.code)}</strong><span>${safe(course.name)}</span><small>Level ${course.level}</small></button>`).join("")
    : `<p class="course-search-empty">No courses match “${safe(term.trim())}”.</p>`;
  box.hidden = false;
  input.setAttribute("aria-expanded", "true");
}

function closeCourseSearch() {
  const input = document.querySelector("#lecturer-course-search");
  const box = document.querySelector("#course-search-results");
  if (box) { box.hidden = true; box.innerHTML = ""; }
  if (input) input.setAttribute("aria-expanded", "false");
}

function evaluationModal(course) {
  modalRoot.innerHTML = `<div class="modal-backdrop" data-action="close-modal"><section class="evaluation-modal glass" role="dialog" aria-modal="true" aria-labelledby="modal-title"><button class="modal-close" data-action="close-modal" aria-label="Close dialog">×</button><div class="modal-kicker">CLASS FEEDBACK · ANONYMOUS</div><div class="modal-course"><div><strong>${course.code} · ${course.name}</strong><small>${course.lecturer} · Class reflection</small></div></div><h2 id="modal-title">Classroom reflection</h2><p class="modal-subtitle">A few quick taps. Your feedback helps shape what comes next.</p><form id="evaluation-form" data-course="${course.id}"><div class="questions-list">${classQuestions.map((question,index)=>`<div class="question-row"><span class="question-index">${String(index+1).padStart(2,"0")}</span><label for="q-${question.key}">${question.label}</label><select required name="${question.key}" id="q-${question.key}" aria-label="${question.label}"><option value="">Rate</option><option value="1">1 · Not really</option><option value="2">2 · A little</option><option value="3">3 · Somewhat</option><option value="4">4 · Mostly</option><option value="5">5 · Definitely</option></select></div>`).join("")}</div><fieldset class="rating-field"><legend>Overall, how would you rate this class?</legend><div class="star-picker" role="radiogroup" aria-label="Overall rating">${[1,2,3,4,5].map(number=>`<button type="button" class="rating-star" data-action="rate" data-value="${number}" aria-label="${number} star${number===1?"":"s"}" aria-checked="false">★</button>`).join("")}</div><div class="rating-labels"><span>Poor</span><span id="rating-label">Select a rating</span><span>Excellent</span></div><input type="hidden" name="rating" required></fieldset><div class="suggestion-field"><div><label for="suggestion">One thing that could be even better?</label><small>Optional · Your ideas are always welcome</small></div><textarea name="suggestion" id="suggestion" maxlength="400" placeholder="Share an idea for next time..."></textarea></div><div class="modal-footer"><span>◉ &nbsp; No names. No judgement. Just progress.</span><button class="button button-primary" type="submit">Send feedback ${icon("arrow")}</button></div></form></section></div>`;
  modalRoot.querySelector(".modal-backdrop").addEventListener("click", event => { if (event.target === event.currentTarget) closeModal(); });
  modalRoot.querySelector("form").addEventListener("submit", submitEvaluation);
  modalRoot.querySelector("#suggestion").addEventListener("input", updateTextCount);
  document.addEventListener("keydown", escapeModal, { once: true });
}

function classEvaluationModal(course) {
  modalRoot.innerHTML = `<div class="modal-backdrop" data-action="close-modal"><section class="evaluation-modal class-modal glass" role="dialog" aria-modal="true"><button class="modal-close" data-action="close-modal" aria-label="Close dialog">×</button><div class="modal-kicker">ANONYMIZED CLASS SUMMARY</div><div class="modal-course"><div><strong>${course.code} · ${course.name}</strong><small>${course.lecturer} · Level ${course.level}</small></div></div><h2>This week's class pulse.</h2><p class="modal-subtitle">A thoughtful overview of your students' experience, shared without individual responses.</p><div class="class-score"><strong>${course.rating.toFixed(1)}</strong><span>${stars(course.rating)}<small>Based on ${course.reviews} semester responses</small></span><span class="positive-text">↑ 0.3 <small>from last month</small></span></div>${[["Engagement",82],["Topic understanding",76],["Preparedness",70],["Punctuality",91]].map(([label,value])=>`<div class="class-metric"><span>${label}</span><div class="progress-track"><span style="width:${value}%"></span></div><b>${value}%</b></div>`).join("")}<div class="class-comment"><span>“</span><div><p>Students are responding well to real-world examples. A slower pace through the last topic may help.</p><small>ANONYMOUS WEEKLY THEME</small></div></div><button class="button button-primary modal-full-button" data-action="close-modal">Got it ${icon("arrow")}</button></section></div>`;
  modalRoot.querySelector(".modal-backdrop").addEventListener("click", event=>{if(event.target===event.currentTarget)closeModal();});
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
  if (!state.currentUser) {
    app.hidden = true;
    auth.openGate();
  }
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
    const sessionId = `${course.id}:${new Date().toISOString().slice(0,10)}:lecturer`;
    const receipt = await makeReceipt(state.currentUser.email, sessionId, await ledger.salt());
    if (await ledger.has(receipt)) {
      closeModal();
      toast("Your feedback for this session has already been recorded.");
      return;
    }
    const answers = Object.fromEntries(classQuestions.map(question => [question.key, Number(data.get(question.key))]));
    const review = {
      id: `local-${crypto.randomUUID()}`,
      type: "lecturer",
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

document.addEventListener("click", event => {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const { action, id } = button.dataset;
  if (action === "close-modal" && event.target === button) closeModal();
  else if (action === "class-evaluate") evaluationModal(courses.find(course => course.id === id));
  else if (action === "class-summary") classEvaluationModal(courses.find(course => course.id === id));
  else if (action === "rate") {
    const value = Number(button.dataset.value);
    const form = button.closest("form");
    form.querySelector('[name="rating"]').value = value;
    form.querySelectorAll(".rating-star").forEach(star => { const selected=Number(star.dataset.value)<=value;star.classList.toggle("selected",selected);star.setAttribute("aria-checked",String(Number(star.dataset.value)===value)); });
    form.querySelector("#rating-label").textContent = ["","Poor","Fair","Good","Very good","Excellent"][value];
  }
  else if (action === "level") { state.selectedLevel=Number(button.dataset.level);state.selectedCourseId="";render(); }
  else if (action === "course-search-pick") {
    const course = courses.find(item => item.id === id);
    if (course) { state.selectedLevel = course.level; closeCourseSearch(); render(); evaluationModal(course); }
  }
  else if (action === "course-search-clear") {
    const input = document.querySelector("#lecturer-course-search");
    if (input) { input.value = ""; input.focus(); }
    renderCourseResults("");
  }
  else if (action === "switch-account") auth.openLogin("Lecturer");
  else if (action === "edit-profile") profile.openProfile();
  else if (action === "change-password") profile.openPassword();
  else if (action === "sign-out") signOut();
});

document.addEventListener("input", event => {
  if (event.target.id === "lecturer-course-search") renderCourseResults(event.target.value);
});

// Re-opening the box after Escape or an outside click restores the matches.
document.addEventListener("focusin", event => {
  if (event.target.id === "lecturer-course-search" && event.target.value) renderCourseResults(event.target.value);
});

document.addEventListener("keydown", event => {
  if (event.target.id !== "lecturer-course-search") return;
  if (event.key === "Escape") { closeCourseSearch(); event.target.blur(); return; }
  if (event.key === "Enter") {
    const firstMatch = document.querySelector('#course-search-results [data-action="course-search-pick"]');
    if (firstMatch) { event.preventDefault(); firstMatch.click(); }
  }
});

// Clicking anywhere outside the search closes its results popover.
document.addEventListener("click", event => {
  if (!event.target.closest("[data-course-search]")) closeCourseSearch();
});
document.querySelectorAll(".nav-item[data-view], .profile-menu-item[data-view], .mobile-brand").forEach(button=>button.addEventListener("click",()=>{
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
  nativeRole: "Lecturer",
  portals: {
    Student: "../../index.html",
    Lecturer: "./lecturer.html",
    Admin: "./admin-entry.html"
  },
  onAuthenticated: async ({ name, role, email, department, avatar }, { mode, demo }) => {
    setUser(name, role, email, department, avatar || "");
    if (!demo) await loadCourses();
    app.hidden = false;
    setView("lecturer");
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
    setUser(updated.name || user.name, user.role, updated.email || user.email, updated.department !== undefined ? updated.department : user.department, updated.avatar !== undefined ? updated.avatar : (user.avatar || ""));
    render();
  }
});

async function boot() {
  await loadReviews();
  await restoreSession();
  await loadCourses();
  updateNetworkStatus();
  // Push any evaluations queued by an earlier visit (for example a submission
  // dropped while the in-flight flag was stuck) so nothing stays stuck on the
  // device and missing from the faculty reports.
  syncQueuedReviews();
  const user = state.currentUser;
  if (!user || user.role !== "Lecturer") {
    // The lecturer workspace stays hidden until a lecturer signs in.
    app.hidden = true;
    window.setTimeout(auth.openGate, 300);
  } else {
    setUser(user.name, user.role, user.email || "", user.department || "", user.avatar || "");
    app.hidden = false;
    setView("lecturer");
  }
  if ("serviceWorker" in navigator) {
    try {
      const registration = await navigator.serviceWorker.register("../../sw.js");
      registration.addEventListener("updatefound",()=>{const worker=registration.installing;if(!worker)return;worker.addEventListener("statechange",()=>{if(worker.state==="installed"&&navigator.serviceWorker.controller)toast("A fresh version is ready — refresh to update.");});});
      navigator.serviceWorker.addEventListener("message",event=>{if(event.data?.type==="SYNC_EVALUATIONS")syncQueuedReviews();});
    } catch (error) { console.error("Service worker registration failed.", error); }
  }
}
window.addEventListener("online",()=>{updateNetworkStatus();syncQueuedReviews();});
window.addEventListener("offline",updateNetworkStatus);
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")syncQueuedReviews();});
boot();
