/* Harx profiles & accounts.
 * A profile is a separate browser identity: its own cookie jar (so its own Google / Microsoft / any
 * mail login), bookmarks, history, theme and dashboard. Profiles live only on this computer.
 * Several profiles can be open at once, one per window.
 */
(function () {
  'use strict';

  const GLOBAL = 'aura-global:';
  const COLORS = ['#6db4ff', '#ff7a9c', '#a98bff', '#3ef0b0', '#ffb347', '#5ad1e6', '#f472b6', '#9be15d'];

  // Sign-in and mail entry points. `hint` builds a URL that pre-fills the address where supported.
  const PROVIDERS = {
    google: {
      name: 'Google', mark: 'G', tint: '#4c8bf5',
      domains: ['gmail.com', 'googlemail.com'],
      mail: 'https://mail.google.com/mail/',
      signIn: (email) => `https://accounts.google.com/AccountChooser?continue=${encodeURIComponent('https://mail.google.com/mail/')}${email ? `&Email=${encodeURIComponent(email)}` : ''}`,
    },
    microsoft: {
      name: 'Microsoft', mark: 'M', tint: '#3aa0f3',
      domains: ['outlook.com', 'hotmail.com', 'live.com', 'msn.com', 'outlook.in', 'hotmail.co.uk'],
      mail: 'https://outlook.live.com/mail/',
      // Personal Microsoft accounts use outlook.live.com; work & school (Microsoft 365) use outlook.office.com.
      signIn: (email) => (email && !isConsumer('microsoft', email) ? 'https://outlook.office.com/mail/' : 'https://outlook.live.com/mail/'),
    },
    apple: {
      name: 'Apple iCloud', mark: 'A', tint: '#a1a1aa',
      domains: ['icloud.com', 'me.com', 'mac.com'],
      mail: 'https://www.icloud.com/mail/',
      signIn: () => 'https://www.icloud.com/mail/',
    },
    yahoo: {
      name: 'Yahoo', mark: 'Y', tint: '#8b5cf6',
      domains: ['yahoo.com', 'ymail.com', 'yahoo.co.in', 'yahoo.co.uk', 'rocketmail.com'],
      mail: 'https://mail.yahoo.com/',
      signIn: () => 'https://login.yahoo.com/?.done=https%3A%2F%2Fmail.yahoo.com%2F',
    },
    proton: {
      name: 'Proton', mark: 'P', tint: '#7c6cf2',
      domains: ['proton.me', 'protonmail.com', 'pm.me'],
      mail: 'https://mail.proton.me/',
      signIn: () => 'https://account.proton.me/login',
    },
    zoho: {
      name: 'Zoho', mark: 'Z', tint: '#e8b02e',
      domains: ['zoho.com', 'zohomail.com', 'zohomail.in'],
      mail: 'https://mail.zoho.com/',
      signIn: () => 'https://accounts.zoho.com/signin?servicename=VirtualOffice',
    },
    other: {
      name: 'Other email', mark: '@', tint: '#94a3b8',
      domains: [],
      mail: null,
      signIn: () => null,
    },
  };

  function isConsumer(provider, email) {
    const domain = String(email).split('@')[1] || '';
    return PROVIDERS[provider].domains.includes(domain.toLowerCase());
  }

  /** Best guess of the provider from an address: gmail.com → Google, outlook.com → Microsoft … */
  function detectProvider(email) {
    const domain = (String(email).split('@')[1] || '').toLowerCase();
    for (const [id, p] of Object.entries(PROVIDERS)) if (p.domains.includes(domain)) return id;
    return null;
  }

  const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(e).trim());

  const readGlobal = (k, d) => { try { const v = localStorage.getItem(GLOBAL + k); return v === null ? d : JSON.parse(v); } catch { return d; } };
  const writeGlobal = (k, v) => localStorage.setItem(GLOBAL + k, JSON.stringify(v));

  function list() {
    const saved = readGlobal('profiles', null);
    if (Array.isArray(saved) && saved.some((p) => p.id === 'default')) return saved;
    // First run: the original single profile becomes "default", keeping all existing data.
    let name = '';
    try { name = (JSON.parse(localStorage.getItem('aura:settings') || '{}').name) || ''; } catch { /* ignore */ }
    const initial = [{ id: 'default', name: name || 'You', email: '', provider: null, color: COLORS[0] }];
    writeGlobal('profiles', initial);
    return initial;
  }

  const prefixFor = (id) => (id === 'default' ? 'aura:' : `aura:p:${id}:`);
  const partitionFor = (id) => (id === 'default' ? 'persist:aura' : `persist:aura-${id}`);

  // Which profile is this window? ?profile=… (new windows) → last used → default.
  const params = new URLSearchParams(location.search);
  const requested = params.get('profile');
  // A private window (?private=<id>, set by the browser) has no profile: its own empty session, and nothing is saved.
  const privateId = /^[a-f0-9]{12}$/.test(params.get('private') || '') ? params.get('private') : null;
  const isPrivate = !!privateId;
  const all = list();
  const currentId = isPrivate ? 'private' : all.some((p) => p.id === requested) ? requested
    : all.some((p) => p.id === readGlobal('last', 'default')) ? readGlobal('last', 'default') : 'default';
  if (!isPrivate) writeGlobal('last', currentId);

  function newId() {
    const bytes = crypto.getRandomValues(new Uint8Array(6));
    return Array.from(bytes, (b) => (b % 36).toString(36)).join('') + Date.now().toString(36).slice(-4);
  }

  function create({ name, email, provider, theme }) {
    const profiles = list();
    const p = {
      id: newId(),
      name: (name || '').trim() || (email ? email.split('@')[0] : 'New profile'),
      email: (email || '').trim(),
      provider: provider || detectProvider(email) || 'other',
      color: COLORS[profiles.length % COLORS.length],
    };
    profiles.push(p);
    writeGlobal('profiles', profiles);
    // Seed the new profile: greeting name, current theme, and its mail first in quick links.
    const prefix = prefixFor(p.id);
    localStorage.setItem(`${prefix}settings`, JSON.stringify({ name: p.name, theme: theme || 'frost' }));
    const mail = PROVIDERS[p.provider] && PROVIDERS[p.provider].mail;
    if (mail) {
      localStorage.setItem(`${prefix}quicklinks`, JSON.stringify([
        { title: `${PROVIDERS[p.provider].name} Mail`, url: mail },
        { title: 'GitHub', url: 'https://github.com' },
        { title: 'YouTube', url: 'https://www.youtube.com' },
      ]));
    }
    return p;
  }

  function update(id, patch) {
    const profiles = list().map((p) => (p.id === id ? { ...p, ...patch } : p));
    writeGlobal('profiles', profiles);
  }

  /** Remove a profile and everything stored for it on this computer. Never the default or the open one. */
  function remove(id) {
    if (id === 'default' || id === currentId) return false;
    writeGlobal('profiles', list().filter((p) => p.id !== id));
    const prefix = prefixFor(id);
    Object.keys(localStorage).filter((k) => k.startsWith(prefix)).forEach((k) => localStorage.removeItem(k));
    return true;
  }

  const PRIVATE_PROFILE = { id: 'private', name: 'Private', email: '', provider: null, color: '#8b8fa3' };
  const current = () => (isPrivate ? PRIVATE_PROFILE : list().find((p) => p.id === currentId) || list()[0]);

  function avatar(p, size = 28) {
    const el = document.createElement('span');
    el.className = 'avatar';
    el.style.cssText = `--av:${p.color};width:${size}px;height:${size}px;font-size:${Math.round(size * 0.42)}px`;
    el.textContent = (p.name || p.email || '?').trim().charAt(0).toUpperCase();
    if (p.provider && p.provider !== 'other' && PROVIDERS[p.provider]) {
      const badge = document.createElement('i');
      badge.className = 'avatar-badge';
      badge.style.setProperty('--tint', PROVIDERS[p.provider].tint);
      badge.textContent = PROVIDERS[p.provider].mark;
      el.append(badge);
    }
    return el;
  }

  window.AuraProfiles = {
    PROVIDERS,
    currentId,
    current,
    list,
    create,
    update,
    remove,
    detectProvider,
    validEmail,
    avatar,
    isPrivate,
    storePrefix: prefixFor(currentId),
    partition: isPrivate ? `harx-private-${privateId}` : partitionFor(currentId),
    partitionFor,
  };
})();
