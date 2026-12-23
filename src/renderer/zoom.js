/* Zoom remembered per site, like Chrome: zoom a site once and it opens that way next time, in every tab.
 * A site at the default size is not stored. Private windows keep their choices in memory only. */
(function (root) {
  'use strict';

  const MAX_SITES = 500;

  /** The site a zoom level belongs to: web pages only. */
  function siteOf(url) {
    try {
      const u = new URL(String(url));
      return u.protocol === 'https:' || u.protocol === 'http:' ? u.origin : null;
    } catch {
      return null;
    }
  }

  const valid = (z) => typeof z === 'number' && z >= 0.25 && z <= 5;

  function clean(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    for (const [k, v] of Object.entries(raw).slice(-MAX_SITES)) if (siteOf(k) === k && valid(v)) out[k] = v;
    return out;
  }

  const levelFor = (map, url, fallback) => { const s = siteOf(url); return (s && map[s]) || fallback; };

  /** A new map with `url`'s site set to `level` (or forgotten, when it is the default). The oldest go first. */
  function remember(map, url, level, fallback) {
    const site = siteOf(url);
    if (!site || !valid(level)) return map;
    const next = { ...map };
    delete next[site];
    if (Math.abs(level - fallback) > 0.001) next[site] = level;
    const keys = Object.keys(next);
    keys.slice(0, Math.max(0, keys.length - MAX_SITES)).forEach((k) => delete next[k]);
    return next;
  }

  const api = { MAX_SITES, siteOf, clean, levelFor, remember };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AuraZoom = api;
})(typeof window !== 'undefined' ? window : globalThis);
