// Shared authentication modal for the student, lecturer and faculty portals.
// Renders the role gate (choose your portal) and the sign-in / sign-up form,
// then hands a verified profile back to the host portal via `onAuthenticated`.
import { hasBackend, register, login, setSession, clearSession, requestPasswordReset, updateProfile, changePassword } from "./api.js";

const ICONS = { arrow: "↗" };
const icon = name => ICONS[name] || "·";

// Line icons for the grouped profile list (styled to match the mobile mock).
const svg = (cls, paths) => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
const ROW_ICON = {
  profile: svg("profile-row-icon", '<circle cx="12" cy="8" r="3.6"/><path d="M4.8 19.5c1.1-3.4 3.9-5.3 7.2-5.3s6.1 1.9 7.2 5.3"/>'),
  lock: svg("profile-row-icon", '<rect x="4.8" y="10.6" width="14.4" height="9" rx="2.4"/><path d="M8 10.6V7.9a4 4 0 0 1 8 0v2.7"/>'),
  info: svg("profile-row-icon", '<circle cx="12" cy="12" r="8.6"/><path d="M12 11v5.4"/><circle cx="12" cy="7.7" r="0.9" fill="currentColor" stroke="none"/>'),
  help: svg("profile-row-icon", '<circle cx="12" cy="12" r="8.6"/><path d="M9.7 9.5a2.5 2.5 0 1 1 3.7 2.2c-.7.45-1.4.95-1.4 1.9"/><circle cx="12" cy="16.6" r="0.9" fill="currentColor" stroke="none"/>'),
  signout: svg("profile-row-icon", '<path d="M14 4.8H7.4A2.4 2.4 0 0 0 5 7.2v9.6a2.4 2.4 0 0 0 2.4 2.4H14"/><path d="M17 12H9.4"/><path d="m13.8 8.8 3.2 3.2-3.2 3.2"/>'),
  chevron: svg("profile-row-chevron", '<path d="m9 5.5 6.5 6.5L9 18.5"/>'),
  back: svg("profile-back-icon", '<path d="m14.5 5.5-6.5 6.5 6.5 6.5"/>')
};
const escapeHtml = value => String(value == null ? "" : value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
// Resolved from this module's own URL so the logo loads from the shared
// Images folder no matter which portal page opened the gate.
const LOGO_SRC = new URL("./Images/PROJECT-LOGO.png", import.meta.url).href;

const ROLE_ORDER = ["Student", "Lecturer"];
const ROLE_COPY = {
  Student: { who: "I'm a student", blurb: "Sign in or create a student account" },
  Lecturer: { who: "I'm a lecturer", blurb: "Sign in or create a lecturer account" }
};

const deriveName = email => {
  const prefix = String(email || "").split("@")[0] || "";
  const name = prefix.split(/[._-]/).filter(Boolean).map(part => part.charAt(0).toUpperCase() + part.slice(1)).join(" ").trim();
  return name || "Central University User";
};

function startButtonProgress(button) {
  if (!button) return { finish: async () => {}, cancel() {} };
  button.disabled = true;
  button.classList.add("is-loading");
  button.innerHTML = '<span class="button-progress-fill"></span><span class="button-progress-text">0%</span>';
  const fill = button.querySelector(".button-progress-fill");
  const label = button.querySelector(".button-progress-text");
  let value = 0;
  const timer = window.setInterval(() => {
    // No progress events from the API, so ease toward 90% and hold there until the request resolves.
    value = Math.min(90, value + Math.max(0.8, (90 - value) * 0.09));
    const shown = Math.round(value);
    fill.style.width = `${shown}%`;
    label.textContent = `${shown}%`;
  }, 90);
  const stop = () => window.clearInterval(timer);
  return {
    async finish() {
      stop();
      fill.style.width = "100%";
      label.textContent = "100%";
      await new Promise(resolve => window.setTimeout(resolve, 240));
    },
    cancel() { stop(); }
  };
}

async function pulseConfirm(button, mode) {
  if (!button) return;
  button.classList.remove("is-loading");
  button.classList.add("success-pulse");
  button.textContent = mode === "Sign up" ? "✓ Account created" : "✓ Signed in";
  await new Promise(resolve => window.setTimeout(resolve, 700));
}

/**
 * @param {object} options
 * @param {HTMLElement} options.modalRoot   container the gate/form renders into
 * @param {(message:string, kind?:string)=>void} options.notify  toast helper
 * @param {"Student"|"Lecturer"} options.nativeRole  role this portal serves
 * @param {Record<string,string>} options.portals  role → portal URL (for other portals)
 * @param {(profile:object, meta:object)=>void} options.onAuthenticated
 */
export function mountAuth({ modalRoot, notify, nativeRole, portals = {}, onAuthenticated }) {
  const urlFor = role => portals[role] || "./";
  const closeModal = () => { modalRoot.innerHTML = ""; };

  function openGate() {
    modalRoot.innerHTML = `<div class="modal-backdrop auth-gate"><section class="evaluation-modal login-modal glass" role="dialog" aria-modal="true"><img class="gate-logo" src="${LOGO_SRC}" alt="Central University"><div class="modal-kicker">CENTRAL UNIVERSITY · LECTURE EVALUATION</div><h2>Welcome to your workspace.</h2><p class="modal-subtitle">Choose how you will use the system.</p><div class="role-choice-grid">${ROLE_ORDER.map(role => `<button type="button" class="role-choice" data-role="${role}"><strong>${ROLE_COPY[role].who}</strong><small>${ROLE_COPY[role].blurb}</small><b>Open ${role.toLowerCase()} portal ${icon("arrow")}</b></button>`).join("")}</div></section></div>`;
    modalRoot.querySelectorAll(".role-choice").forEach(button => button.addEventListener("click", () => {
      if (button.dataset.role === nativeRole) openLogin(nativeRole, "Sign in");
      else window.location.href = urlFor(button.dataset.role);
    }));
  }

  function openLogin(role, mode = "Sign in") {
    // Department and year of study are asked in both modes: the student portal
    // filters the course list by them, so a returning student states them on
    // sign-in as well, not only when creating the account.
    const departmentFields = role === "Student"
      ? `<label>School<select name="school" required><option value="School of Engineering and Technology">School of Engineering and Technology</option></select></label>
         <label>Department<select name="department" required><option value="">Select department</option><option value="Information Technology">Information Technology</option><option value="Computer Science">Computer Science</option><option value="Civil Engineering">Civil Engineering</option></select></label>
         <label>Level<select name="level" required><option value="">Select level</option><option value="100">Level 100</option><option value="200">Level 200</option><option value="300">Level 300</option><option value="400">Level 400</option></select></label>`
      : "";
    // The name field is shown for both modes so a visitor can enter their name
    // when signing in; it is only mandatory when creating an account.
    const nameField = `<label>Full name<input type="text" name="fullName" ${mode === "Sign up" ? "required" : ""} placeholder="Enter your full name"></label>`;
    const tabs = `<div class="auth-tabs"><button type="button" class="${mode === "Sign in" ? "selected" : ""}" data-mode="Sign in">Sign in</button><button type="button" class="${mode === "Sign up" ? "selected" : ""}" data-mode="Sign up">Sign up</button></div>`;
    // Sign-in starts with the role, so it must be capitalised ("Student account").
    const heading = mode === "Sign up" ? `Create ${role.toLowerCase()} account` : `${role} account`;
    // Students must use a Central University address; lecturers may sign in or
    // sign up with any email address, including their school one.
    const schoolEmailOnly = role === "Student";
    const subtitle = schoolEmailOnly
      ? "Use your school email and select your department and level."
      : "Sign in or create an account with any email address.";
    const hint = hasBackend()
      ? (schoolEmailOnly ? "Use your Central University email and password." : "Use your email address and password.")
      : "Demo account · Any email and an 8+ character password works.";
    const emailLabel = schoolEmailOnly ? "University email" : "Email address";
    const emailPlaceholder = schoolEmailOnly ? `${role.toLowerCase()}@central.edu.gh` : "you@example.com";
    const forgotLink = mode === "Sign in" ? `<button type="button" class="auth-link" data-forgot>Forgot password?</button>` : "";
    modalRoot.innerHTML = `<div class="modal-backdrop"><section class="evaluation-modal login-modal glass" role="dialog" aria-modal="true"><button class="modal-close" data-close aria-label="Close dialog">×</button><div class="modal-kicker">CENTRAL UNIVERSITY · ${role.toUpperCase()} ACCESS</div><h2>${heading}</h2>${tabs}<p class="modal-subtitle">${subtitle}</p><form id="login-form" class="login-form">${nameField}<label>${emailLabel}<input type="email" name="email" required placeholder="${emailPlaceholder}"></label>${departmentFields}<label>Password<span class="password-field"><input type="password" name="password" required minlength="8" placeholder="Enter your password (8+ characters)"><button type="button" class="password-toggle" data-toggle aria-label="Show password" aria-pressed="false">Show</button></span></label><button class="button button-primary modal-full-button" type="submit">${mode} ${icon("arrow")}</button>${forgotLink}<small>${hint}</small></form></section></div>`;

    modalRoot.querySelector(".modal-backdrop").addEventListener("click", event => { if (event.target === event.currentTarget) closeModal(); });
    modalRoot.querySelectorAll("[data-close]").forEach(el => el.addEventListener("click", closeModal));
    modalRoot.querySelectorAll("[data-mode]").forEach(tab => tab.addEventListener("click", () => openLogin(role, tab.dataset.mode)));
    const forgot = modalRoot.querySelector("[data-forgot]");
    if (forgot) forgot.addEventListener("click", () => openReset(role));
    const toggle = modalRoot.querySelector("[data-toggle]");
    if (toggle) toggle.addEventListener("click", () => {
      const input = toggle.closest(".password-field").querySelector("input");
      const reveal = input.type === "password";
      input.type = reveal ? "text" : "password";
      toggle.textContent = reveal ? "Hide" : "Show";
      toggle.setAttribute("aria-pressed", String(reveal));
      toggle.setAttribute("aria-label", reveal ? "Hide password" : "Show password");
      input.focus();
    });

    modalRoot.querySelector("#login-form").addEventListener("submit", async event => {
      event.preventDefault();
      const form = event.currentTarget;
      const submitButton = form.querySelector('button[type="submit"]');
      const data = new FormData(form);
      const email = String(data.get("email") || "").trim();
      const password = String(data.get("password") || "");
      const isSignUp = mode === "Sign up";
      if (role === "Student" && !/@central\.edu\.gh$/i.test(email)) { notify("Please use your Central University email address.", "error"); return; }
      if (role === "Student" && !/[a-z]/i.test(email.split("@")[0] || "")) { notify("Please use the student email address issued by Central University.", "error"); return; }
      if (isSignUp && role === "Student" && !data.get("department")) { notify("Please select your department.", "error"); return; }
      if (role === "Student" && !data.get("level")) { notify("Please select your level.", "error"); return; }
      const department = role === "Student" ? data.get("department") : "";
      const level = role === "Student" && data.get("level") ? Number(data.get("level")) : undefined;
      const name = String(data.get("fullName") || deriveName(email)).trim();

      if (!hasBackend()) {
        // Local-only demo mode: no server to authenticate against.
        await pulseConfirm(submitButton, mode);
        closeModal();
        await onAuthenticated({ name, role, email, department, level, avatar: "" }, { mode, demo: true });
        return;
      }

      const progress = startButtonProgress(submitButton);
      try {
        if (mode === "Sign up") await register({ email, password, name, role, department, level, school: data.get("school") || undefined });
        const session = await login(email, password);
        setSession(session);
        const signedInRole = session.role || role;
        if (signedInRole !== role) {
          // Account belongs to another portal: send the visitor to the right one.
          progress.cancel();
          clearSession();
          notify(`That account is registered as a ${signedInRole.toLowerCase()}. Opening the ${signedInRole.toLowerCase()} portal.`, "error");
          window.location.href = urlFor(signedInRole);
          return;
        }
        await progress.finish();
        await pulseConfirm(submitButton, mode);
        closeModal();
        await onAuthenticated({ name: session.name || name, role: signedInRole, email: session.email || email, department, level: level || session.level, avatar: session.avatar || "" }, { mode, demo: false });
      } catch (error) {
        progress.cancel();
        console.error("Authentication failed.", error);
        notify(error && error.message ? error.message : "Sign-in failed. Please try again.", "error");
        if (submitButton) { submitButton.disabled = false; submitButton.classList.remove("is-loading", "success-pulse"); submitButton.innerHTML = `${mode} ${icon("arrow")}`; }
      }
    });
  }

  function openReset(role) {
    modalRoot.innerHTML = `<div class="modal-backdrop"><section class="evaluation-modal login-modal glass" role="dialog" aria-modal="true"><button class="modal-close" data-close aria-label="Close dialog">×</button><div class="modal-kicker">CENTRAL UNIVERSITY · ${role.toUpperCase()} ACCESS</div><h2>Reset your password</h2><p class="modal-subtitle">${role === "Student" ? "Enter your Central University email and" : "Enter your email address and"} we'll send a secure link to choose a new password.</p><form id="reset-form" class="login-form"><label>${role === "Student" ? "University email" : "Email address"}<input type="email" name="email" required placeholder="${role === "Student" ? role.toLowerCase() + "@central.edu.gh" : "you@example.com"}"></label><button class="button button-primary modal-full-button" type="submit">Send reset link ${icon("arrow")}</button><small>You'll receive an email if an account exists for that address.</small></form><button type="button" class="auth-link" data-back>← Back to sign in</button></section></div>`;

    modalRoot.querySelector(".modal-backdrop").addEventListener("click", event => { if (event.target === event.currentTarget) closeModal(); });
    modalRoot.querySelectorAll("[data-close]").forEach(el => el.addEventListener("click", closeModal));
    modalRoot.querySelector("[data-back]").addEventListener("click", () => openLogin(role, "Sign in"));

    modalRoot.querySelector("#reset-form").addEventListener("submit", async event => {
      event.preventDefault();
      const form = event.currentTarget;
      const submitButton = form.querySelector('button[type="submit"]');
      const email = String(new FormData(form).get("email") || "").trim();
      if (role === "Student" && !/@central\.edu\.gh$/i.test(email)) { notify("Please use your Central University email address.", "error"); return; }

      if (!hasBackend()) {
        // Local-only demo mode has no server to issue a reset link against.
        notify("Resetting a password needs the server. Start the backend and try again.", "error");
        return;
      }

      const progress = startButtonProgress(submitButton);
      try {
        await requestPasswordReset(email);
        await progress.finish();
        showResetSent(role, email);
      } catch (error) {
        progress.cancel();
        console.error("Password reset request failed.", error);
        notify(error && error.message ? error.message : "Could not send the reset link. Please try again.", "error");
        if (submitButton) { submitButton.disabled = false; submitButton.classList.remove("is-loading"); submitButton.innerHTML = `Send reset link ${icon("arrow")}`; }
      }
    });
  }

  function showResetSent(role, email) {
    const card = modalRoot.querySelector(".login-modal");
    if (!card) { closeModal(); return; }
    card.innerHTML = `<button class="modal-close" data-close aria-label="Close dialog">×</button><div class="modal-kicker">CENTRAL UNIVERSITY · ${role.toUpperCase()} ACCESS</div><h2>Check your inbox</h2><p class="modal-subtitle">If an account exists for <strong>${escapeHtml(email)}</strong>, we've sent a link to choose a new password. The link expires after a short while, so open it soon.</p><button type="button" class="button button-primary modal-full-button" data-back>← Back to sign in</button>`;
    card.querySelectorAll("[data-close]").forEach(el => el.addEventListener("click", closeModal));
    card.querySelector("[data-back]").addEventListener("click", () => openLogin(role, "Sign in"));
  }

  return { openGate, openLogin };
}

const DEPARTMENTS = ["Information Technology", "Computer Science", "Civil Engineering"];
const LEVELS = [100, 200, 300, 400];

// Monogram shown when no photo is set.
const initials = name => String(name || "").trim().split(/\s+/).slice(-2).map(part => part.charAt(0)).join("").toUpperCase() || "–";

/**
 * Paints a user's avatar onto an element. With a photo the image covers the
 * circle and the monogram text is hidden; without one the stylesheet's gradient
 * monogram shows through.
 */
export function paintAvatar(el, avatar) {
  if (!el) return;
  if (avatar) {
    el.style.backgroundImage = `url("${avatar}")`;
    el.classList.add("avatar-photo");
  } else {
    el.style.backgroundImage = "";
    el.classList.remove("avatar-photo");
  }
}

/**
 * Downscales and centre-crops a chosen image to a square JPEG data URL so the
 * avatar stays small enough to live on the profile document.
 */
function resizeImage(file, size = 256) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("The image could not be read."));
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error("That file is not a supported image."));
      image.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const context = canvas.getContext("2d");
        const side = Math.min(image.width, image.height);
        context.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, size, size);
        resolve(canvas.toDataURL("image/jpeg", 0.85));
      };
      image.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Profile editor and change-password modals, shared by every portal.
 * The signed-in account is supplied by `getUser`; `onUpdated` receives the
 * saved profile so the host portal can refresh its chrome.
 *
 * @param {object} options
 * @param {HTMLElement} options.modalRoot  container the modals render into
 * @param {(message:string, kind?:string)=>void} options.notify  toast helper
 * @param {()=>object|null} options.getUser  the current signed-in profile
 * @param {(profile:object)=>void} options.onUpdated
 * @param {()=>void} [options.onSignOut]  signs the user out from the host portal
 */
export function mountProfile({ modalRoot, notify, getUser, onUpdated, onSignOut }) {
  const closeModal = () => { modalRoot.innerHTML = ""; };

  function wireShell() {
    const backdrop = modalRoot.querySelector(".modal-backdrop");
    if (backdrop) backdrop.addEventListener("click", event => { if (event.target === event.currentTarget) closeModal(); });
    modalRoot.querySelectorAll("[data-close]").forEach(el => el.addEventListener("click", closeModal));
    modalRoot.querySelectorAll("[data-toggle]").forEach(toggle => toggle.addEventListener("click", () => {
      const input = toggle.closest(".password-field").querySelector("input");
      const reveal = input.type === "password";
      input.type = reveal ? "text" : "password";
      toggle.textContent = reveal ? "Hide" : "Show";
      toggle.setAttribute("aria-pressed", String(reveal));
      toggle.setAttribute("aria-label", reveal ? "Hide password" : "Show password");
      input.focus();
    }));
  }

  // White "sheet" that hosts the profile page and its sub-screens.
  const sheetShell = ({ title, subtitle = "", back = false, body = "" }) => `<div class="modal-backdrop"><section class="profile-sheet glass" role="dialog" aria-modal="true"><button class="modal-close" data-close aria-label="Close dialog">×</button><header class="profile-sheet-head">${back ? `<button type="button" class="profile-back" data-back aria-label="Back to profile">${ROW_ICON.back}</button>` : ""}<h2>${title}</h2></header>${subtitle ? `<p class="profile-subtitle">${subtitle}</p>` : ""}${body}</section></div>`;

  function openProfile() {
    const user = getUser() || {};
    const name = user.name || "Central University User";
    const row = (action, iconKey, label, value = "") => `<button type="button" class="profile-row" data-profile-${action}>${ROW_ICON[iconKey]}<span class="profile-row-label">${label}</span>${value ? `<span class="profile-row-value">${value}</span>` : ""}${ROW_ICON.chevron}</button>`;
    modalRoot.innerHTML = sheetShell({
      title: "Profile",
      body: `<div class="profile-identity"><span class="avatar profile-identity-avatar"></span><span class="profile-identity-text"><strong>${escapeHtml(name)}</strong><small>${escapeHtml(user.email || "Not signed in")}</small></span></div>
        <div class="profile-group"><div class="profile-group-label">Account</div><div class="profile-list">${row("edit", "profile", "Manage profile")}${row("password", "lock", "Password &amp; security")}</div></div>
        <div class="profile-group"><div class="profile-group-label">Support</div><div class="profile-list">${row("about", "info", "About us")}${row("help", "help", "Help centre")}</div></div>
        <button type="button" class="profile-row profile-signout-row" data-profile-signout>${ROW_ICON.signout}<span class="profile-row-label">Sign out</span>${ROW_ICON.chevron}</button>`
    });
    wireShell();

    const identityAvatar = modalRoot.querySelector(".profile-identity-avatar");
    identityAvatar.textContent = initials(name);
    paintAvatar(identityAvatar, user.avatar || "");

    const on = (selector, handler) => modalRoot.querySelector(selector)?.addEventListener("click", handler);
    on("[data-profile-edit]", openEditProfile);
    on("[data-profile-password]", openPassword);
    on("[data-profile-about]", openAbout);
    on("[data-profile-help]", openHelp);
    on("[data-profile-signout]", () => {
      if (typeof onSignOut === "function") { onSignOut(); return; }
      notify("Sign out is not available here.", "error");
    });
  }

  function openAbout() {
    openInfo("About us", `<p class="profile-info">Central University's lecture evaluation platform lets students share honest, anonymous feedback on their lectures, and gives lecturers and faculty a clear picture of teaching quality.</p><p class="profile-info">Evaluations are collected each semester through the baseline survey and per-lecture reviews. Individual responses are never linked to a student's identity.</p>`);
  }

  function openHelp() {
    openInfo("Help centre", `<dl class="profile-faq"><dt>How do I submit an evaluation?</dt><dd>Open the student portal, choose a course and complete the short questionnaire.</dd><dt>Are my answers anonymous?</dt><dd>Yes. Your identity is never shown alongside your feedback.</dd><dt>How do I change my password?</dt><dd>Open Profile, choose Password &amp; security and enter your current password.</dd><dt>Who do I contact for help?</dt><dd>Reach out to your faculty office or course representative.</dd></dl>`);
  }

  function openInfo(title, body) {
    modalRoot.innerHTML = sheetShell({ title, back: true, body });
    wireShell();
    modalRoot.querySelector("[data-back]")?.addEventListener("click", openProfile);
  }

  function openEditProfile() {
    const user = getUser() || {};
    const role = user.role || "Student";
    const departmentFields = role === "Student"
      ? `<label>Department<select name="department" required>${DEPARTMENTS.map(value => `<option value="${value}" ${user.department === value ? "selected" : ""}>${value}</option>`).join("")}</select></label>
         <label>Level<select name="level" required>${LEVELS.map(value => `<option value="${value}" ${Number(user.level) === value ? "selected" : ""}>Level ${value}</option>`).join("")}</select></label>`
      : "";
    const avatarEditor = `<div class="avatar-editor"><span class="avatar avatar-editor-preview" id="avatar-preview"></span><div class="avatar-editor-actions"><button type="button" class="button button-outline small-button" data-avatar-upload>Upload photo</button><button type="button" class="auth-link" data-avatar-remove>Remove photo</button><input type="file" accept="image/*" data-avatar-input hidden></div></div>`;
    // The chosen photo is held locally and only persisted when the form is saved.
    let pendingAvatar = user.avatar || "";
    modalRoot.innerHTML = sheetShell({
      title: "Manage profile",
      subtitle: "Keep your details up to date. Your sign-in email cannot be changed here.",
      back: true,
      body: `<form id="profile-form" class="login-form">${avatarEditor}<label>Full name<input type="text" name="fullName" required value="${escapeHtml(user.name || "")}" placeholder="Enter your full name"></label><label>Sign-in email<input type="email" value="${escapeHtml(user.email || "")}" disabled></label>${departmentFields}<button class="button button-primary modal-full-button" type="submit">Save changes ${icon("arrow")}</button><small>Your name${role === "Student" ? " and department" : ""} appear across the workspace.</small></form>`
    });
    wireShell();

    const preview = modalRoot.querySelector("#avatar-preview");
    const nameInput = modalRoot.querySelector('[name="fullName"]');
    const fileInput = modalRoot.querySelector("[data-avatar-input]");
    const removeButton = modalRoot.querySelector("[data-avatar-remove]");
    const refreshPreview = () => {
      preview.textContent = initials(nameInput.value || user.name || "");
      paintAvatar(preview, pendingAvatar);
      removeButton.hidden = !pendingAvatar;
    };
    refreshPreview();
    nameInput.addEventListener("input", refreshPreview);
    modalRoot.querySelector("[data-avatar-upload]").addEventListener("click", () => fileInput.click());
    fileInput.addEventListener("change", async () => {
      const file = fileInput.files && fileInput.files[0];
      fileInput.value = "";
      if (!file) return;
      if (!/^image\//.test(file.type)) { notify("Choose an image file (PNG, JPEG, WebP or GIF).", "error"); return; }
      try {
        pendingAvatar = await resizeImage(file);
        refreshPreview();
      } catch (error) {
        notify(error && error.message ? error.message : "That image could not be used.", "error");
      }
    });
    removeButton.addEventListener("click", () => { pendingAvatar = ""; refreshPreview(); });

    modalRoot.querySelector("#profile-form").addEventListener("submit", async event => {
      event.preventDefault();
      const form = event.currentTarget;
      const data = new FormData(form);
      const name = String(data.get("fullName") || "").trim();
      if (!name) { notify("Please enter your full name.", "error"); return; }
      const payload = { name };
      if (role === "Student") {
        payload.department = String(data.get("department") || "");
        payload.level = Number(data.get("level"));
      }
      if (pendingAvatar !== (user.avatar || "")) payload.avatar = pendingAvatar;

      if (!hasBackend()) {
        onUpdated({ ...user, ...payload });
        closeModal();
        notify("Profile updated on this device.");
        return;
      }

      const submitButton = form.querySelector('button[type="submit"]');
      if (submitButton) submitButton.disabled = true;
      try {
        const result = await updateProfile(payload);
        onUpdated({ ...user, ...payload, ...(result || {}) });
        closeModal();
        notify("Your profile has been updated.");
      } catch (error) {
        if (submitButton) submitButton.disabled = false;
        notify(error && error.message ? error.message : "Could not update your profile.", "error");
      }
    });

    modalRoot.querySelector("[data-back]")?.addEventListener("click", openProfile);
  }

  function openPassword() {
    const field = (name, label, placeholder) => `<label>${label}<span class="password-field"><input type="password" name="${name}" required minlength="8" autocomplete="${name === "currentPassword" ? "current-password" : "new-password"}" placeholder="${placeholder}"><button type="button" class="password-toggle" data-toggle aria-label="Show password" aria-pressed="false">Show</button></span></label>`;
    modalRoot.innerHTML = sheetShell({
      title: "Change password",
      subtitle: "Choose a new password of at least 8 characters.",
      back: true,
      body: `<form id="password-form" class="login-form">${field("currentPassword", "Current password", "Enter your current password")}${field("newPassword", "New password", "At least 8 characters")}${field("confirmPassword", "Confirm new password", "Re-enter the new password")}<button class="button button-primary modal-full-button" type="submit">Update password ${icon("arrow")}</button><small>You'll stay signed in on this device.</small></form>`
    });
    wireShell();
    modalRoot.querySelector("[data-back]")?.addEventListener("click", openProfile);

    modalRoot.querySelector("#password-form").addEventListener("submit", async event => {
      event.preventDefault();
      const form = event.currentTarget;
      const data = new FormData(form);
      const currentPassword = String(data.get("currentPassword") || "");
      const newPassword = String(data.get("newPassword") || "");
      const confirmPassword = String(data.get("confirmPassword") || "");
      if (newPassword.length < 8) { notify("Your new password must be at least 8 characters.", "error"); return; }
      if (newPassword !== confirmPassword) { notify("The new passwords do not match.", "error"); return; }

      if (!hasBackend()) {
        notify("Changing a password needs the server. Start the backend and try again.", "error");
        return;
      }

      const submitButton = form.querySelector('button[type="submit"]');
      if (submitButton) submitButton.disabled = true;
      try {
        await changePassword(currentPassword, newPassword);
        closeModal();
        notify("Your password has been changed.");
      } catch (error) {
        if (submitButton) submitButton.disabled = false;
        notify(error && error.message ? error.message : "Could not change your password.", "error");
      }
    });
  }

  return { openProfile, openPassword };
}
