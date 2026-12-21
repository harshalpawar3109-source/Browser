'use strict';

/* Privacy and security settings, applied to every browsing session.
   Ideas borrowed from Safari (tracker blocking + a privacy report, Global Privacy Control) and Chrome
   (HTTPS-only mode, per-site permission defaults). Stored in userData/privacy-settings.json. */

const fs = require('fs');
const path = require('path');

const DEFAULTS = {
  blockTrackers: true, // block well-known ad and tracking hosts (a small built-in list)
  httpsOnly: false, // upgrade http:// page loads to https://
  globalPrivacyControl: true, // send Sec-GPC: 1, a legal "do not sell or share my data" signal
  doNotTrack: false, // send DNT: 1
  notifications: 'allow', // what sites get when they ask to show notifications: 'allow' | 'block'
  clearOnQuit: false, // wipe history, cookies and cache the next time Harx starts
};

// Hosts whose only job is advertising or cross-site tracking. A request to them (or any subdomain) is dropped.
const TRACKER_HOSTS = [
  'doubleclick.net', 'googlesyndication.com', 'googleadservices.com', 'google-analytics.com', 'adservice.google.com',
  'facebook.net', 'connect.facebook.net', 'graph.facebook.com', 'pixel.facebook.com',
  'scorecardresearch.com', 'quantserve.com', 'adnxs.com', 'rubiconproject.com', 'pubmatic.com', 'openx.net',
  'criteo.com', 'criteo.net', 'taboola.com', 'outbrain.com', 'amazon-adsystem.com', 'adsrvr.org',
  'hotjar.com', 'mixpanel.com', 'segment.io', 'fullstory.com', 'mouseflow.com', 'crazyegg.com',
  'ads.linkedin.com', 'analytics.twitter.com', 'ads-twitter.com', 'analytics.tiktok.com',
  'bat.bing.com', 'clarity.ms', 'moatads.com', 'bluekai.com', 'demdex.net', 'krxd.net', 'casalemedia.com',
  'smartadserver.com', 'adform.net', 'yieldmo.com', 'sharethrough.com', 'tapad.com', 'everesttech.net',
];

const NOTIFICATION_CHOICES = ['allow', 'block'];

let file = null;
let current = { ...DEFAULTS };
let blocked = 0;
let upgraded = 0;

function sanitize(raw) {
  const out = { ...DEFAULTS };
  if (!raw || typeof raw !== 'object') return out;
  for (const key of ['blockTrackers', 'httpsOnly', 'globalPrivacyControl', 'doNotTrack', 'clearOnQuit']) {
    if (typeof raw[key] === 'boolean') out[key] = raw[key];
  }
  if (NOTIFICATION_CHOICES.includes(raw.notifications)) out.notifications = raw.notifications;
  return out;
}

function init(userDataDir) {
  file = path.join(userDataDir, 'privacy-settings.json');
  try { current = sanitize(JSON.parse(fs.readFileSync(file, 'utf8'))); } catch { current = { ...DEFAULTS }; }
}

function get() {
  return { ...current };
}

function set(patch) {
  // Only known keys with the right type get through, whatever the page sends.
  const merged = sanitize({ ...current, ...(patch && typeof patch === 'object' ? patch : {}) });
  current = merged;
  if (file) { try { fs.writeFileSync(file, JSON.stringify(current, null, 2)); } catch { /* read-only folder */ } }
  return get();
}

function report() {
  return { blocked, upgraded };
}

function isTrackerHost(host) {
  const h = String(host || '').toLowerCase();
  return TRACKER_HOSTS.some((t) => h === t || h.endsWith(`.${t}`));
}

// Addresses that only exist on this computer or network never get upgraded (no certificate to check).
function isLocalHost(host) {
  const h = String(host || '').toLowerCase();
  return h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h === '[::1]'
    || /^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h);
}

/** webRequest.onBeforeRequest handler: returns a response for the callback. */
function beforeRequest(details) {
  let url;
  try { url = new URL(details.url); } catch { return {}; }
  if (url.protocol !== 'http:' && url.protocol !== 'https:' && url.protocol !== 'ws:' && url.protocol !== 'wss:') return {};
  // Main pages are never blocked: if you typed it, you get it. Only the things a page pulls in are.
  if (current.blockTrackers && details.resourceType !== 'mainFrame' && isTrackerHost(url.hostname)) {
    blocked += 1;
    return { cancel: true };
  }
  if (current.httpsOnly && url.protocol === 'http:' && details.resourceType === 'mainFrame' && !isLocalHost(url.hostname)) {
    upgraded += 1;
    url.protocol = 'https:';
    return { redirectURL: url.toString() };
  }
  return {};
}

/** Adds the privacy headers to an outgoing request's headers. */
function decorateHeaders(headers) {
  const out = { ...headers };
  if (current.globalPrivacyControl) out['Sec-GPC'] = '1';
  if (current.doNotTrack) out.DNT = '1';
  return out;
}

function allowNotifications() {
  return current.notifications === 'allow';
}

module.exports = { DEFAULTS, TRACKER_HOSTS, init, get, set, report, beforeRequest, decorateHeaders, allowNotifications, isTrackerHost, isLocalHost };
