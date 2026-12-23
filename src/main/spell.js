'use strict';

/* Spell-check: on/off and which language, applied to every session (profile, private, reader) as it is created.
 * On Windows and Linux Chromium downloads the dictionary for a language once, from Google's servers; macOS uses the
 * system's own checker and picks the language itself. */

const fs = require('fs');
const path = require('path');
const { app, session } = require('electron');

const sessions = new Set();
let file = null;
let prefs = { enabled: true, language: '' }; // '' = the computer's language
const isMac = process.platform === 'darwin';

const available = () => (isMac ? [] : [...session.defaultSession.availableSpellCheckerLanguages].sort());

/** The computer's language as one the checker knows, falling back to US English. */
function systemLanguage() {
  const all = available();
  const locale = app.getLocale();
  return all.find((l) => l === locale) || all.find((l) => l.split('-')[0] === locale.split('-')[0]) || 'en-US';
}

function apply(ses) {
  try {
    ses.setSpellCheckerEnabled(prefs.enabled);
    if (!isMac && prefs.enabled) ses.setSpellCheckerLanguages([prefs.language || systemLanguage()]);
  } catch { /* a language this build does not have */ }
}

function track(ses) {
  sessions.add(ses);
  if (file) apply(ses);
}

function init(userDataDir) {
  file = path.join(userDataDir, 'spellcheck.json');
  try {
    const p = JSON.parse(fs.readFileSync(file, 'utf8'));
    prefs = { enabled: p.enabled !== false, language: available().includes(p.language) ? p.language : '' };
  } catch { /* defaults */ }
  sessions.forEach(apply);
}

const get = () => ({ ...prefs, available: available(), system: isMac });

function set(patch = {}) {
  if (typeof patch.enabled === 'boolean') prefs.enabled = patch.enabled;
  if (patch.language === '' || available().includes(patch.language)) prefs.language = patch.language;
  try { fs.writeFileSync(file, JSON.stringify(prefs)); } catch { /* read-only folder */ }
  sessions.forEach(apply);
  return get();
}

module.exports = { init, track, get, set };
