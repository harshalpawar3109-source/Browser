'use strict';

/* Per-site permissions, the way Chrome's "Site settings" works: each website (by origin) can be allowed or blocked
   for notifications, location, camera and microphone. No rule means "ask me". Stored in userData/site-permissions.json. */

const fs = require('fs');
const path = require('path');

const KINDS = ['notifications', 'location', 'camera', 'microphone'];
const VALUES = ['allow', 'block'];
const MAX_SITES = 500;

let file = null;
let rules = Object.create(null); // origin -> { kind: 'allow' | 'block' }

/** "https://Example.com:443/path" -> "https://example.com"; anything that is not a web origin -> null. */
function originOf(url) {
  try {
    const u = new URL(String(url));
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u.origin;
  } catch {
    return null;
  }
}

function clean(raw) {
  const out = Object.create(null);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [key, val] of Object.entries(raw)) {
    const origin = originOf(key);
    if (!origin || origin !== key || !val || typeof val !== 'object') continue;
    const entry = {};
    for (const kind of KINDS) if (VALUES.includes(val[kind])) entry[kind] = val[kind];
    if (Object.keys(entry).length) out[origin] = entry;
    if (Object.keys(out).length >= MAX_SITES) break;
  }
  return out;
}

function save() {
  if (!file) return;
  try { fs.writeFileSync(file, JSON.stringify(rules, null, 2)); } catch { /* read-only folder */ }
}

function init(userDataDir) {
  file = path.join(userDataDir, 'site-permissions.json');
  try { rules = clean(JSON.parse(fs.readFileSync(file, 'utf8'))); } catch { rules = Object.create(null); }
}

/** 'allow' | 'block' | null (null = ask). */
function get(url, kind) {
  const origin = originOf(url);
  return (origin && rules[origin] && rules[origin][kind]) || null;
}

/** value 'allow' | 'block' saves a rule; 'ask' (or anything else) removes it. Returns false if the request is invalid. */
function set(url, kind, value) {
  const origin = originOf(url);
  if (!origin || !KINDS.includes(kind)) return false;
  if (VALUES.includes(value)) {
    if (!rules[origin] && Object.keys(rules).length >= MAX_SITES) return false;
    rules[origin] = { ...(rules[origin] || {}), [kind]: value };
  } else if (rules[origin]) {
    delete rules[origin][kind];
    if (!Object.keys(rules[origin]).length) delete rules[origin];
  }
  save();
  return true;
}

function list() {
  return Object.keys(rules).sort().map((origin) => ({ origin, ...rules[origin] }));
}

function remove(url) {
  const origin = originOf(url);
  if (!origin || !rules[origin]) return false;
  delete rules[origin];
  save();
  return true;
}

function clear() {
  rules = Object.create(null);
  save();
}

/** Which of our kinds an Electron permission request is about, or null when it is not one we manage. */
function kindsFor(permission, details = {}) {
  if (permission === 'notifications') return ['notifications'];
  if (permission === 'geolocation') return ['location'];
  if (permission === 'media') {
    const types = Array.isArray(details.mediaTypes) ? details.mediaTypes : [];
    const kinds = [];
    if (types.includes('video')) kinds.push('camera');
    if (types.includes('audio')) kinds.push('microphone');
    return kinds.length ? kinds : null;
  }
  return null;
}

module.exports = { KINDS, VALUES, MAX_SITES, init, originOf, get, set, list, remove, clear, kindsFor };
