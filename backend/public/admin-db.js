// Local administrator database (frontend-only, localStorage backed).
// Holds the administrator directory and a log of every administrator sign-in
// saved on this device.
const DIRECTORY_KEY = "cu-admin-admins";
const LOGIN_KEY = "cu-admin-logins";
const LOGIN_LIMIT = 200;

// Emails that are always administrators. Their password is still verified by
// the backend on sign-in.
const PRIVILEGED_ADMIN_EMAILS = ["edwardkwameadomamissah@central.edu.gh", "int24010251@central.edu.gh"];

const read = (key, fallback) => {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; }
  catch (error) { return fallback; }
};
const write = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); }
  catch (error) { console.warn("Administrator records could not be saved on this device.", error); }
};
const normalise = email => String(email || "").trim().toLowerCase();
const makeId = email => `adm-${normalise(email).replace(/[^a-z0-9]+/g, "-")}`;

export function listAdmins() { return read(DIRECTORY_KEY, []); }
export function saveAdmins(admins) { write(DIRECTORY_KEY, admins); }
export function loginLog() { return read(LOGIN_KEY, []); }

// True for the always-administrator emails.
export function isPrivilegedAdmin(email) {
  return PRIVILEGED_ADMIN_EMAILS.includes(normalise(email));
}

// Seeds the directory from the bundled account fixtures and the privileged
// emails, without overwriting records that were already created or approved.
export function seedAdmins(fixtures = []) {
  const admins = listAdmins();
  const known = new Set(admins.map(admin => admin.email));
  let changed = false;
  const ensure = (email, name = "", department = "") => {
    const target = normalise(email);
    if (!target || known.has(target)) return;
    admins.push({ id: makeId(target), name: name || target, email: target, department, status: "Approved", createdAt: new Date().toISOString(), lastLoginAt: null });
    known.add(target);
    changed = true;
  };
  fixtures.filter(account => account.role === "Admin").forEach(account => ensure(account.email, account.name, account.department || ""));
  PRIVILEGED_ADMIN_EMAILS.forEach(email => ensure(email));
  // Sign-up and sign-in are open to all, so every record is approved.
  admins.forEach(admin => {
    if (admin.status !== "Approved") { admin.status = "Approved"; changed = true; }
  });
  if (changed) saveAdmins(admins);
  return admins;
}

// Adds an approved administrator — used once valid credentials arrive for an
// account that is not yet in the local directory.
export function approveAdmin({ name, email, department = "" }) {
  const admins = listAdmins();
  const target = normalise(email);
  let record = admins.find(admin => admin.email === target);
  if (record) {
    record.status = "Approved";
    if (name) record.name = name;
  } else {
    record = { id: makeId(target), name: name || target, email: target, department, status: "Approved", createdAt: new Date().toISOString(), lastLoginAt: null };
    admins.push(record);
  }
  saveAdmins(admins);
  return record;
}

export function removeAdmin(email) {
  const target = normalise(email);
  const admins = listAdmins();
  if (isPrivilegedAdmin(target)) return admins;
  const next = admins.filter(admin => admin.email !== target);
  saveAdmins(next);
  return next;
}

// Records a successful administrator sign-in and stamps the directory entry.
export function recordLogin({ name, email, method = "password" }) {
  const target = normalise(email);
  const at = new Date().toISOString();
  const admins = listAdmins();
  const record = admins.find(admin => admin.email === target);
  if (record) {
    record.lastLoginAt = at;
    if (name) record.name = name;
    saveAdmins(admins);
  } else {
    approveAdmin({ name, email });
  }
  const log = read(LOGIN_KEY, []);
  log.unshift({ email: target, name: name || (record ? record.name : target), at, method });
  write(LOGIN_KEY, log.slice(0, LOGIN_LIMIT));
  return log[0];
}

export function clearLoginLog() { write(LOGIN_KEY, []); }
