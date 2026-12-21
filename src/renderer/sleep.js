/* Sleeping tabs ("Memory Saver" in Chrome): a tab you have not looked at for a while gives its page back to the
   system, and loads again the moment you click it. This file holds the rules; app.js does the unmounting.
   A tab never sleeps while it is the one you are on, still loading, playing sound, has something typed into it,
   is the New Tab page, or is on a site you listed as "never sleep". */
(function (root) {
  'use strict';

  const MINUTES = [5, 15, 30, 60, 120]; // choices for "after this long unused"; 0 means off
  const MAX_SITES = 100;

  /** One site per line ("example.com" or a whole address) -> lowercase hostnames, no duplicates, junk ignored. */
  function parseNever(text) {
    const out = [];
    for (const raw of String(text || '').split(/\r?\n/)) {
      const line = raw.trim().toLowerCase();
      if (!line) continue;
      let host = null;
      try {
        host = new URL(/^[a-z][a-z0-9+.-]*:\/\//.test(line) ? line : `https://${line}`).hostname;
      } catch { host = null; }
      if (host && /^[a-z0-9.-]+$/.test(host) && host.includes('.') || host === 'localhost') {
        if (!out.includes(host)) out.push(host);
      }
      if (out.length >= MAX_SITES) break;
    }
    return out;
  }

  /** True when the address is on one of the hosts (or a subdomain of one: "mail.example.com" matches "example.com"). */
  function onList(url, hosts) {
    let host;
    try { host = new URL(url).hostname.toLowerCase(); } catch { return false; }
    return hosts.some((h) => host === h || host.endsWith(`.${h}`));
  }

  /** Why a tab may not sleep, or null when it may. Time is checked separately by idle(). */
  function blocker(tab, { activeId, never = [] }) {
    if (!tab) return 'missing';
    if (tab.id === activeId) return 'active';
    if (tab.sleeping) return 'asleep';
    if (!tab.view) return 'empty';
    if (!/^https?:/i.test(tab.url || '')) return 'internal';
    if (tab.loading) return 'loading';
    if (onList(tab.url, never)) return 'excluded';
    return null;
  }

  /** Has the tab been unused for at least `minutes`? 0 (or anything not a number above 0) means never. */
  function idle(tab, now, minutes) {
    const m = Number(minutes);
    return m > 0 && Number.isFinite(now) && now - (tab.lastActive || 0) >= m * 60000;
  }

  const api = { MINUTES, MAX_SITES, parseNever, onList, blocker, idle };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AuraSleep = api;
})(typeof window !== 'undefined' ? window : globalThis);
