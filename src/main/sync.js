'use strict';

/* Sync through a folder the person chooses (OneDrive, Google Drive, Dropbox, a USB stick): one encrypted file that
 * each computer merges with. No Harx server and no account. This file is the pure part: merging, checking and the
 * encrypted file format, so it runs under plain Node for unit tests.
 *
 * Merging is three-way: `base` is what this computer had after its last sync. An item this computer has not changed
 * since then takes the folder's value (including "deleted"); an item it did change wins. */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const FILE_NAME = 'harx-sync.hxs';
const MIN_PASSPHRASE = 8;
const MAX_ITEMS = 5000;
const KDF = { N: 2 ** 15, r: 8, p: 1 };

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

/** Only addresses that are safe to click: no javascript: and the like. */
function cleanList(list) {
  const out = [];
  const seen = new Set();
  for (const x of Array.isArray(list) ? list.slice(0, MAX_ITEMS) : []) {
    if (!isObj(x) || typeof x.url !== 'string' || x.url.length > 4000 || !/^(https?|file):/i.test(x.url) || seen.has(x.url)) continue;
    seen.add(x.url);
    out.push({ ...x, title: typeof x.title === 'string' ? x.title.slice(0, 300) : x.url });
  }
  return out;
}
function cleanMap(map) {
  const out = {};
  if (!isObj(map)) return out;
  for (const [k, v] of Object.entries(map).slice(0, MAX_ITEMS)) {
    if (k !== '__proto__' && ['string', 'number', 'boolean'].includes(typeof v)) out[k] = v;
  }
  return out;
}
const clean = (d) => ({
  bookmarks: cleanList(d && d.bookmarks),
  quickLinks: cleanList(d && d.quickLinks),
  settings: cleanMap(d && d.settings),
  zooms: cleanMap(d && d.zooms),
});

const pick = (base, local, remote) => (same(local, remote) ? local : same(local, base) ? remote : local);

function mergeMap(base, local, remote) {
  const out = {};
  for (const k of new Set([...Object.keys(local), ...Object.keys(remote)])) {
    const v = pick(has(base, k) ? base[k] : undefined, has(local, k) ? local[k] : undefined, has(remote, k) ? remote[k] : undefined);
    if (v !== undefined) out[k] = v;
  }
  return out;
}

function mergeList(base, local, remote) {
  const by = (list) => Object.fromEntries(list.map((x) => [x.url, x]));
  const merged = mergeMap(by(base), by(local), by(remote));
  // This computer's order first, then what the other one added.
  const order = [...local, ...remote.filter((r) => !local.some((l) => l.url === r.url))];
  return order.filter((x) => has(merged, x.url)).map((x) => merged[x.url]);
}

/** remote === null: there is no file yet, so nothing can have been deleted elsewhere. */
function merge(base, local, remote) {
  const l = clean(local);
  if (!remote) return l;
  const r = clean(remote);
  const first = !base; // joining an existing folder: lists are combined, and the folder's settings win
  const b = clean(base);
  return {
    bookmarks: mergeList(b.bookmarks, l.bookmarks, r.bookmarks),
    quickLinks: mergeList(b.quickLinks, l.quickLinks, r.quickLinks),
    settings: first ? { ...l.settings, ...r.settings } : mergeMap(b.settings, l.settings, r.settings),
    zooms: first ? { ...l.zooms, ...r.zooms } : mergeMap(b.zooms, l.zooms, r.zooms),
  };
}

const derive = (passphrase, salt) => new Promise((resolve, reject) => {
  crypto.scrypt(passphrase.normalize('NFKC'), salt, 32, { ...KDF, maxmem: 256 * 1024 * 1024 }, (e, key) => (e ? reject(e) : resolve(key)));
});

async function writeFile(folder, passphrase, data) {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', await derive(passphrase, salt), iv);
  c.setAAD(Buffer.from('harx-sync-1'));
  const body = Buffer.concat([c.update(JSON.stringify(data), 'utf8'), c.final()]);
  const file = path.join(folder, FILE_NAME);
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ v: 1, salt: salt.toString('base64'), iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), data: body.toString('base64') }), { mode: 0o600 });
  fs.renameSync(tmp, file);
}

/** null when there is no file yet. Throws on a wrong passphrase or a damaged file, which must then be left alone. */
async function readFile(folder, passphrase) {
  let text;
  try { text = fs.readFileSync(path.join(folder, FILE_NAME), 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  const j = JSON.parse(text);
  if (j.v !== 1) throw new Error('unknown format');
  const d = crypto.createDecipheriv('aes-256-gcm', await derive(passphrase, Buffer.from(j.salt, 'base64')), Buffer.from(j.iv, 'base64'), { authTagLength: 16 });
  d.setAAD(Buffer.from('harx-sync-1'));
  d.setAuthTag(Buffer.from(j.tag, 'base64'));
  return JSON.parse(Buffer.concat([d.update(Buffer.from(j.data, 'base64')), d.final()]).toString('utf8'));
}

module.exports = { FILE_NAME, MIN_PASSPHRASE, clean, merge, same, readFile, writeFile };
