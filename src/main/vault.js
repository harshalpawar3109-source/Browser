'use strict';

/* The password vault: the only place saved passwords exist, and only encrypted on disk.
 *
 *   file      passwords.vault = { v, kdf:{salt,N,r,p}, iv, tag, data }
 *   key       scrypt(master password, salt)          the master password itself is never stored
 *   cipher    AES-256-GCM; the header (v, kdf) is authenticated, so weakening it is detected
 *
 * While unlocked, the key and the entries are held in this process's memory; locking forgets both. A forgotten
 * master password cannot be recovered: the only way forward is to erase the vault.
 *
 * No Electron in here, so it runs under plain Node for unit tests. */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const VERSION = 1;
const KDF = { N: 2 ** 15, r: 8, p: 1 };
const MIN_MASTER = 8;
const MAX_MASTER = 256;
const MAX_ENTRIES = 2000;
const MAX_USER = 200;
const MAX_PASSWORD = 500;
const FREE_TRIES = 5; // wrong master passwords before we start making the caller wait

/** Exact web origin a password belongs to. https anywhere; plain http only on this computer. Else null. */
function originOf(url) {
  try {
    const u = new URL(String(url));
    if (u.protocol === 'https:') return u.origin;
    if (u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1' || u.hostname === '[::1]')) return u.origin;
    return null;
  } catch {
    return null;
  }
}

/** What a person types in "Website": "example.com/login" -> "https://example.com". */
function siteFrom(text) {
  const t = String(text || '').trim();
  if (!t || /\s/.test(t)) return null;
  return originOf(/^[a-z][a-z0-9+.-]*:\/\//i.test(t) ? t : `https://${t}`);
}

/** 20 characters, at least one of each kind, no look-alikes (0/O, 1/l/I). */
function generate(length = 20) {
  const n = Math.min(64, Math.max(12, Math.floor(Number(length)) || 20));
  const sets = ['abcdefghijkmnopqrstuvwxyz', 'ABCDEFGHJKLMNPQRSTUVWXYZ', '23456789', '!@#$%^&*-_=+?'];
  const all = sets.join('');
  const out = sets.map((s) => s[crypto.randomInt(s.length)]);
  while (out.length < n) out.push(all[crypto.randomInt(all.length)]);
  for (let i = out.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [out[i], out[j]] = [out[j], out[i]]; }
  return out.join('');
}

const fail = (error, code) => ({ ok: false, error, code });
const badMaster = (m) => typeof m !== 'string' || m.length < MIN_MASTER || m.length > MAX_MASTER;
const derive = (master, kdf) => new Promise((resolve, reject) => {
  crypto.scrypt(master.normalize('NFKC'), Buffer.from(kdf.salt, 'base64'), 32, { N: kdf.N, r: kdf.r, p: kdf.p, maxmem: 256 * 1024 * 1024 },
    (err, key) => (err ? reject(err) : resolve(key)));
});
const aad = (v, kdf) => Buffer.from(JSON.stringify([v, kdf.salt, kdf.N, kdf.r, kdf.p]));

function createVault(dir, { now = Date.now } = {}) {
  const file = path.join(dir, 'passwords.vault');
  let key = null;
  let kdf = null;
  let entries = null;
  let failures = 0;
  let waitUntil = 0;

  const exists = () => fs.existsSync(file);
  const unlocked = () => !!key;

  function write() {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(aad(VERSION, kdf));
    const data = Buffer.concat([cipher.update(JSON.stringify(entries), 'utf8'), cipher.final()]);
    const body = JSON.stringify({ v: VERSION, kdf, iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: data.toString('base64') });
    fs.writeFileSync(`${file}.tmp`, body, { mode: 0o600 });
    fs.renameSync(`${file}.tmp`, file); // never leaves a half-written vault behind
  }

  function readHeader() {
    const j = JSON.parse(fs.readFileSync(file, 'utf8'));
    const k = j && j.kdf;
    // Refuse absurd costs: a tampered file must not be able to hang the browser or weaken the key.
    if (j.v !== VERSION || !k || typeof k.salt !== 'string' || !(k.N >= 2 ** 14 && k.N <= 2 ** 20) || k.r !== 8 || !(k.p >= 1 && k.p <= 4)) throw new Error('bad header');
    return j;
  }

  /** Decrypts with `master`; throws on a wrong password or a damaged file. */
  async function open(master) {
    const j = readHeader();
    const k = await derive(master, j.kdf);
    const d = crypto.createDecipheriv('aes-256-gcm', k, Buffer.from(j.iv, 'base64'), { authTagLength: 16 });
    d.setAAD(aad(j.v, j.kdf));
    d.setAuthTag(Buffer.from(j.tag, 'base64'));
    const list = JSON.parse(Buffer.concat([d.update(Buffer.from(j.data, 'base64')), d.final()]).toString('utf8'));
    return { key: k, kdf: j.kdf, entries: Array.isArray(list) ? list : [] };
  }

  async function setMaster(master) {
    kdf = { salt: crypto.randomBytes(16).toString('base64'), ...KDF };
    key = await derive(master, kdf);
    write();
  }

  async function create(master) {
    if (exists()) return fail('A password vault already exists.', 'EXISTS');
    if (badMaster(master)) return fail(`The master password needs at least ${MIN_MASTER} characters.`, 'WEAK');
    entries = [];
    await setMaster(master);
    failures = 0;
    return { ok: true };
  }

  async function unlock(master) {
    if (!exists()) return fail('There is no vault yet.', 'NO_VAULT');
    const wait = waitUntil - now();
    if (wait > 0) return fail(`Too many wrong tries. Wait ${Math.ceil(wait / 1000)} s.`, 'WAIT');
    try {
      const opened = await open(String(master || ''));
      ({ key, kdf, entries } = opened);
      failures = 0;
      return { ok: true };
    } catch {
      failures += 1;
      if (failures >= FREE_TRIES) waitUntil = now() + Math.min(60000, 1000 * 2 ** (failures - FREE_TRIES));
      return fail('Wrong master password (or the vault file is damaged).', 'WRONG');
    }
  }

  function lock() {
    if (key) key.fill(0);
    key = null;
    entries = null;
  }

  async function changeMaster(current, next) {
    if (!unlocked()) return fail('Unlock first.', 'LOCKED');
    if (badMaster(next)) return fail(`The new master password needs at least ${MIN_MASTER} characters.`, 'WEAK');
    const check = await unlock(current);
    if (!check.ok) return check;
    await setMaster(next);
    return { ok: true };
  }

  /** Erase everything (the way out of a forgotten master password). */
  function destroy() {
    lock();
    fs.rmSync(file, { force: true });
    failures = 0;
    waitUntil = 0;
    return { ok: true };
  }

  const summary = (e) => ({ id: e.id, origin: e.origin, username: e.username, updated: e.updated });
  const list = () => (unlocked() ? entries.map(summary).sort((a, b) => a.origin.localeCompare(b.origin) || a.username.localeCompare(b.username)) : []);
  const matches = (origin) => list().filter((e) => e.origin === origin);
  const get = (id) => (unlocked() ? entries.find((e) => e.id === id) || null : null);
  const find = (origin, username) => (unlocked() ? entries.find((e) => e.origin === origin && e.username === username) || null : null);

  /** Add, or update the entry `id` (or the one for the same site and user name). */
  function save({ id, origin, username = '', password } = {}) {
    if (!unlocked()) return fail('Unlock first.', 'LOCKED');
    const site = originOf(origin);
    if (!site) return fail('That is not a website Harx can keep a password for (it needs https).', 'BAD_SITE');
    if (typeof username !== 'string' || username.length > MAX_USER) return fail('The user name is too long.', 'BAD_USER');
    const current = id ? get(id) : find(site, username);
    if (id && !current) return fail('That entry no longer exists.', 'GONE');
    const pass = password === undefined || password === '' ? current && current.password : password;
    if (typeof pass !== 'string' || !pass || pass.length > MAX_PASSWORD) return fail('Enter a password (up to 500 characters).', 'BAD_PASSWORD');
    const clash = find(site, username);
    if (clash && current && clash !== current) return fail('There is already an entry for that site and user name.', 'DUPLICATE');
    if (current) Object.assign(current, { origin: site, username, password: pass, updated: now() });
    else {
      if (entries.length >= MAX_ENTRIES) return fail('The vault is full.', 'FULL');
      entries.push({ id: crypto.randomUUID(), origin: site, username, password: pass, updated: now() });
    }
    write();
    return { ok: true };
  }

  function remove(id) {
    const e = get(id);
    if (!e) return false;
    entries.splice(entries.indexOf(e), 1);
    write();
    return true;
  }

  return { file, exists, unlocked, create, unlock, lock, changeMaster, destroy, list, matches, get, find, save, remove };
}

module.exports = { createVault, originOf, siteFrom, generate, MIN_MASTER };
