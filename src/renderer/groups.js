/* Tab groups: the rules, kept apart from the page so they can be unit tested.
 * A group is { id, name, color, collapsed }. A tab belongs to at most one, through tab.groupId.
 * The tabs of a group always sit next to each other in the strip. */
(function (root) {
  'use strict';

  const COLORS = ['#6db4ff', '#ff7a9c', '#a98bff', '#3ef0b0', '#ffb347', '#5ad1e6', '#f472b6', '#9be15d'];
  const MAX_GROUPS = 20;
  const MAX_NAME = 24;

  /** A name people can read: no control characters, single spaces, at most 24 characters. */
  function cleanName(s) {
    return String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME).trim();
  }

  function sanitizeGroup(g) {
    if (!g || typeof g !== 'object' || typeof g.id !== 'string' || !/^g[a-z0-9]{1,16}$/.test(g.id)) return null;
    return { id: g.id, name: cleanName(g.name), color: COLORS.includes(g.color) ? g.color : COLORS[0], collapsed: g.collapsed === true };
  }

  /** Groups from saved data: valid ones only, no repeated ids, at most MAX_GROUPS. */
  function sanitizeGroups(raw) {
    const out = [];
    for (const g of Array.isArray(raw) ? raw : []) {
      const c = sanitizeGroup(g);
      if (c && !out.some((x) => x.id === c.id) && out.length < MAX_GROUPS) out.push(c);
    }
    return out;
  }

  /** The next colour: the first not yet used, else they start again. */
  function nextColor(groups) {
    const used = new Set(groups.map((g) => g.color));
    return COLORS.find((c) => !used.has(c)) || COLORS[groups.length % COLORS.length];
  }

  /** Same tabs, reordered so each group's tabs follow its first member. Anything else keeps its place. */
  function contiguous(tabs) {
    const out = [];
    const done = new Set();
    for (const t of tabs) {
      if (t.groupId == null) { out.push(t); continue; }
      if (done.has(t.groupId)) continue;
      done.add(t.groupId);
      for (const m of tabs) if (m.groupId === t.groupId) out.push(m);
    }
    return out;
  }

  /** Is the tab hidden by a collapsed group? The tab you are looking at always stays visible. */
  function hiddenByGroup(tab, groups, activeId) {
    if (tab.groupId == null || tab.id === activeId) return false;
    const g = groups.find((x) => x.id === tab.groupId);
    return !!(g && g.collapsed);
  }

  const api = { COLORS, MAX_GROUPS, MAX_NAME, cleanName, sanitizeGroup, sanitizeGroups, nextColor, contiguous, hiddenByGroup };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AuraGroups = api;
})(typeof window !== 'undefined' ? window : globalThis);
