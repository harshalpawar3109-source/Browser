'use strict';

/* Preload for web pages (main frame only). It runs in an isolated world: page scripts cannot see it, call it or
 * reach its IPC. It only notices sign-in forms: "there is a password box here" and "this was just submitted".
 * The main process decides everything else, and takes the site's address from the frame, never from this message. */

const { ipcRenderer } = require('electron');

const visible = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
const passwords = (root) => [...root.querySelectorAll('input[type="password"]')].filter(visible);
const isUserField = (el) => el instanceof HTMLInputElement && ['text', 'email', 'tel', ''].includes(el.getAttribute('type') || '')
  && visible(el);
const looksLikeUser = (el) => isUserField(el) && (el.type === 'email' || /user|e-?mail|login|identifier|customer|account/i.test(
  [el.name, el.id, el.autocomplete, el.placeholder, el.getAttribute('aria-label')].join(' ')));

/** The box before the password box that holds the user name. */
function userFor(pass, root) {
  const inputs = [...root.querySelectorAll('input')];
  const before = inputs.slice(0, inputs.indexOf(pass)).filter((el) => isUserField(el) && el.value);
  return before.reverse().find(looksLikeUser) || before[0] || null;
}

/** Which password to remember: the new one on sign-up and change-password forms. */
function chosenPassword(fields) {
  const filled = fields.filter((f) => f.value);
  const fresh = filled.find((f) => /new-password/i.test(f.autocomplete || ''));
  if (fresh) return fresh;
  if (filled.length >= 2 && filled[filled.length - 1].value === filled[filled.length - 2].value) return filled[filled.length - 1];
  return filled[0] || null;
}

let lastSent = '';
function capture(form) {
  // Only after a real click or key press: a script calling click() or requestSubmit() still fires a "trusted" submit.
  if (navigator.userActivation && !navigator.userActivation.isActive) return;
  const root = form || document;
  const pass = chosenPassword(passwords(root));
  if (pass) {
    const user = userFor(passwords(root)[0], root);
    const msg = { username: user ? user.value.trim() : '', password: pass.value };
    const stamp = JSON.stringify(msg);
    if (stamp === lastSent) return; // click and submit both report the same sign-in
    lastSent = stamp;
    setTimeout(() => { lastSent = ''; }, 2000);
    ipcRenderer.send('vault:submitted', msg);
    return;
  }
  // Two-step sign-in: the user name comes on its own page first.
  const user = [...root.querySelectorAll('input')].find((el) => looksLikeUser(el) && el.value);
  if (user) ipcRenderer.send('vault:username', { username: user.value.trim() });
}

window.addEventListener('submit', (e) => { if (e.isTrusted) capture(e.target); }, true);
window.addEventListener('keydown', (e) => {
  if (e.isTrusted && e.key === 'Enter' && e.target instanceof HTMLInputElement && e.target.type === 'password') capture(e.target.form);
}, true);
// Sign-in buttons that run script instead of submitting a form.
window.addEventListener('click', (e) => {
  const b = e.isTrusted && e.target instanceof Element && e.target.closest('button, input[type="submit"], input[type="button"], [role="button"]');
  if (b && passwords(b.form || document).some((p) => p.value)) capture(b.form);
}, true);

let announced = false;
function announce() {
  if (announced || !passwords(document).some((p) => !/new-password/i.test(p.autocomplete || ''))) return;
  announced = true;
  ipcRenderer.send('vault:form');
}
window.addEventListener('DOMContentLoaded', () => {
  setTimeout(announce, 200);
  setTimeout(announce, 1500); // forms drawn by script
});
window.addEventListener('focusin', announce, true);
