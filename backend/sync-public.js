"use strict";

/**
 * Mirrors the PWA source at the repository root into this project's Firebase
 * Hosting `public` directory.
 *
 * Runs automatically before every deploy and `emulators:start` (see the hosting
 * `predeploy` hook in firebase.json), so the hosted shell never drifts from the
 * app.js / styles.css / etc. checked in at the repository root.
 *
 *   node sync-public.js
 */

const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const PUBLIC = path.join(__dirname, "public");

const FILES = [
  "index.html",
  "app.js",
  "api.js",
  "data.js",
  "storage.js",
  "styles.css",
  "sw.js",
  "manifest.webmanifest"
];

const DIRS = ["icons", "Images"];

function copy(relative) {
  const to = path.join(PUBLIC, relative);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(path.join(ROOT, relative), to);
}

fs.mkdirSync(PUBLIC, { recursive: true });
FILES.forEach(copy);

let copied = FILES.length;
for (const dir of DIRS) {
  for (const name of fs.readdirSync(path.join(ROOT, dir))) {
    if (fs.statSync(path.join(ROOT, dir, name)).isFile()) {
      copy(path.join(dir, name));
      copied += 1;
    }
  }
}

console.log(`Hosting public synced: ${copied} files from ${ROOT}`);
