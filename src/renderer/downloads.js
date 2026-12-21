/* The downloads panel (the arrow button in the toolbar): one row per file with progress, speed, pause / resume /
   cancel while it runs, and open / show in folder / remove afterwards. The window only ever sends a download's id to
   the main process, never a file path. */
(function (root) {
  'use strict';

  /** 1536 -> "1.5 KB", 0 -> "0 B". */
  function formatBytes(n) {
    n = Number(n);
    if (!Number.isFinite(n) || n < 0) return '—';
    if (n < 1024) return `${Math.round(n)} B`;
    const units = ['KB', 'MB', 'GB', 'TB'];
    let v = n / 1024;
    let i = 0;
    while (v >= 1000 && i < units.length - 1) { v /= 1024; i++; }
    return `${v >= 100 ? Math.round(v) : v.toFixed(1).replace(/\.0$/, '')} ${units[i]}`;
  }

  function formatEta(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return '';
    if (seconds < 60) return `${Math.max(1, Math.round(seconds))} sec left`;
    if (seconds < 3600) return `${Math.round(seconds / 60)} min left`;
    return `${Math.floor(seconds / 3600)} h ${Math.round((seconds % 3600) / 60)} min left`;
  }

  /** The one line under a file name. `speed` is bytes per second (0 or undefined when unknown). */
  function statusText(d, speed) {
    switch (d.state) {
      case 'progressing': {
        const of = d.total > 0 ? `${formatBytes(d.received)} of ${formatBytes(d.total)}` : `${formatBytes(d.received)} so far`;
        const rate = speed > 0 ? ` · ${formatBytes(speed)}/s` : '';
        const eta = speed > 0 && d.total > d.received ? ` · ${formatEta((d.total - d.received) / speed)}` : '';
        return of + rate + eta;
      }
      case 'paused': return `Paused · ${formatBytes(d.received)}${d.total > 0 ? ` of ${formatBytes(d.total)}` : ''}`;
      case 'interrupted': return d.canResume ? 'Interrupted — you can resume it' : 'Failed';
      case 'completed':
        if (d.missing) return 'File moved or deleted';
        return `${formatBytes(d.total)}${d.risky ? ' · can run code — open with care' : ''}`;
      default: return '';
    }
  }

  /** Which buttons a row shows for each state. */
  function actionsFor(d) {
    if (d.state === 'progressing') return ['pause', 'cancel'];
    if (d.state === 'paused') return ['resume', 'cancel'];
    if (d.state === 'interrupted') return d.canResume ? ['resume', 'retry', 'remove'] : ['retry', 'remove'];
    if (d.state === 'completed') return d.missing ? ['remove'] : ['open', 'show', 'remove'];
    return ['remove'];
  }

  const api = { formatBytes, formatEta, statusText, actionsFor };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }

  /* ------------------------------------------------------------- the panel (browser window only) */
  const $ = (sel) => document.querySelector(sel);
  const LABEL = { pause: 'Pause', resume: 'Resume', cancel: 'Cancel', open: 'Open', show: 'Show in folder', retry: 'Retry', remove: 'Remove from list' };
  const GLYPH = { pause: '⏸', resume: '▶', cancel: '✕', open: '↗', show: '📁', retry: '↻', remove: '✕' };

  let bridge = null;
  let items = []; // newest first
  const samples = new Map(); // id -> { t, bytes, speed }
  let toast = () => {};
  let onStart = () => {};

  function speedOf(d) {
    const now = Date.now();
    const s = samples.get(d.id);
    if (d.state !== 'progressing') { samples.delete(d.id); return 0; }
    if (!s) { samples.set(d.id, { t: now, bytes: d.received, speed: 0 }); return 0; }
    const dt = (now - s.t) / 1000;
    if (dt >= 0.4) {
      const inst = Math.max(0, (d.received - s.bytes) / dt);
      s.speed = s.speed ? s.speed * 0.6 + inst * 0.4 : inst;
      s.t = now;
      s.bytes = d.received;
    }
    return s.speed;
  }

  function el(tag, attrs = {}, kids = []) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'text') n.textContent = v;
      else if (k === 'class') n.className = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : v);
    }
    for (const c of [].concat(kids)) if (c) n.append(c);
    return n;
  }

  async function act(d, what) {
    if (what === 'open' && d.risky && !window.confirm(`“${d.name}” is a type of file that can run code on your computer. Open it anyway?`)) return;
    const ok = await bridge.act(d.id, what, what === 'open' && d.risky ? true : undefined);
    if (!ok && what === 'open') toast('Could not open that file');
    if (what === 'remove') { items = items.filter((x) => x.id !== d.id); samples.delete(d.id); render(); }
  }

  function row(d) {
    const pct = d.total > 0 ? Math.min(100, Math.round((d.received / d.total) * 100)) : null;
    const bar = el('div', { class: `dl-bar${pct === null ? ' indeterminate' : ''}`, 'data-testid': `dl-bar-${d.id}` }, [el('i', { style: `width:${pct === null ? 40 : pct}%` })]);
    const buttons = actionsFor(d).map((what) => el('button', {
      class: 'icon-btn small', title: LABEL[what], 'aria-label': `${LABEL[what]}: ${d.name}`, text: GLYPH[what],
      'data-testid': `dl-${what}-${d.id}`, onclick: () => act(d, what),
    }));
    return el('li', { class: `dl-item state-${d.state}`, 'data-testid': `dl-item-${d.id}`, 'data-state': d.state }, [
      el('div', { class: 'dl-info' }, [
        el('span', { class: 'dl-name', text: d.name, title: d.url, 'data-testid': `dl-name-${d.id}` }),
        el('span', { class: `dl-status${d.risky && d.state === 'completed' ? ' risky' : ''}`, text: statusText(d, speedOf(d)), 'data-testid': `dl-status-${d.id}` }),
        d.state === 'completed' ? null : bar,
      ]),
      el('div', { class: 'dl-actions' }, buttons),
    ]);
  }

  function render() {
    const active = items.filter((d) => d.state === 'progressing' || d.state === 'paused').length;
    const badge = $('#dl-badge');
    badge.hidden = active === 0;
    badge.textContent = String(active);
    $('#btn-downloads').classList.toggle('busy', active > 0);
    $('#dl-list').replaceChildren(...items.map(row));
    $('#dl-empty').hidden = items.length > 0;
  }

  function show(open) {
    const panel = $('#dl-panel');
    panel.hidden = open === undefined ? !panel.hidden : !open;
    $('#btn-downloads').setAttribute('aria-expanded', String(!panel.hidden));
    if (!panel.hidden) {
      render();
      // Files may have been moved or deleted since the list was last read.
      bridge.list().then((fresh) => { if (!panel.hidden && Array.isArray(fresh)) { items = fresh; render(); } }).catch(() => {});
    }
  }

  function onUpdate(d) {
    if (!d || typeof d.id !== 'string') return;
    const i = items.findIndex((x) => x.id === d.id);
    const prev = i < 0 ? null : items[i];
    if (prev) items[i] = d; else items.unshift(d);
    if (!prev && d.state === 'progressing') { onStart(d); show(true); } // a new download: show it
    else render();
    if (prev && prev.state !== 'completed' && d.state === 'completed' && $('#dl-panel').hidden) toast(`Downloaded ${d.name}`);
  }

  async function init(ctx) {
    bridge = ctx.bridge;
    toast = ctx.toast || toast;
    onStart = ctx.onStart || onStart;
    $('#btn-downloads').innerHTML = ctx.icon + $('#btn-downloads').innerHTML;
    $('#btn-downloads').addEventListener('click', (e) => { e.stopPropagation(); show(); });
    $('#dl-folder').addEventListener('click', () => bridge.openFolder());
    $('#dl-clear').addEventListener('click', async () => { await bridge.clear(); items = items.filter((d) => d.state === 'progressing' || d.state === 'paused'); render(); });
    document.addEventListener('mousedown', (e) => {
      const panel = $('#dl-panel');
      if (!panel.hidden && !panel.contains(e.target) && !$('#btn-downloads').contains(e.target)) show(false);
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#dl-panel').hidden) show(false); }, true);
    bridge.onUpdate(onUpdate);
    bridge.onRemoved((id) => { items = items.filter((d) => d.id !== id); render(); });
    try { items = await bridge.list(); } catch { items = []; }
    render();
  }

  root.AuraDownloads = { ...api, init, show, items: () => items.map((d) => ({ ...d })) };
})(typeof window !== 'undefined' ? window : globalThis);
