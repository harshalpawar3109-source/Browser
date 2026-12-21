/* Reader view: the page's article, without the clutter, in a calm column you can size and tint.
 *
 * Safety first. The article text comes from a web page, so it is never put into the browser's own window. It is
 * shown in a separate, throw-away web view with no scripts allowed at all (a Content-Security-Policy with no
 * script source), its own empty session and no access to Harx. Links in it open as ordinary tabs.
 *
 * The pure helpers (settings checks, reading time, the document) load from Node too, so they are unit tested. */
(function (root) {
  'use strict';

  const SIZES = [14, 28]; // px, inclusive
  const FONTS = ['serif', 'sans'];
  const TONES = ['match', 'light', 'sepia', 'dark'];
  const MIN_CHARS = 200; // below this a page is not an article
  const WPM = 200;

  const clampSize = (n) => Math.min(SIZES[1], Math.max(SIZES[0], Math.round(Number(n)) || 19));

  /** Reader settings from anything (a hand-edited file, a test): always a valid trio. */
  function sanitizePrefs(p) {
    p = p && typeof p === 'object' ? p : {};
    return {
      size: clampSize(p.size),
      font: FONTS.includes(p.font) ? p.font : 'serif',
      tone: TONES.includes(p.tone) ? p.tone : 'match',
    };
  }

  /** "match" follows the browser's theme: a dark theme gives a dark page. */
  const effectiveTone = (tone, scheme) => (tone === 'match' || !TONES.includes(tone) ? (scheme === 'dark' ? 'dark' : 'light') : tone);

  function wordCount(text) {
    const t = String(text || '').trim();
    return t ? t.split(/\s+/).length : 0;
  }
  const readingMinutes = (text) => Math.max(1, Math.round(wordCount(text) / WPM));

  /** Did Readability find an article worth a reader view? */
  function isArticle(a) {
    return !!(a && typeof a.content === 'string' && String(a.text || '').trim().length >= MIN_CHARS);
  }

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // What the reader page may do: show text, styles and pictures. Nothing runs, nothing submits, nothing embeds.
  const CSP = "default-src 'none'; img-src https: http: data:; style-src 'unsafe-inline'; form-action 'none'; base-uri https: http:";

  const CSS = `
:root{--size:19px;--bg:#fff;--fg:#1d1d1f;--dim:#6b6b73;--link:#1a56db;--rule:rgba(0,0,0,.12)}
:root[data-tone=sepia]{--bg:#f4ecd8;--fg:#433422;--dim:#7a6a52;--link:#8a4b12;--rule:rgba(67,52,34,.2)}
:root[data-tone=dark]{--bg:#17181c;--fg:#dcdde2;--dim:#9a9ca6;--link:#8ab4ff;--rule:rgba(255,255,255,.14)}
:root[data-font=serif]{--face:Georgia,'Iowan Old Style','Times New Roman',serif}
:root[data-font=sans]{--face:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}
html{background:var(--bg);color:var(--fg)}
body{margin:0;padding:48px 24px 96px;font:var(--size)/1.7 var(--face);-webkit-font-smoothing:antialiased}
article{max-width:680px;margin:0 auto;overflow-wrap:break-word}
h1{font-size:1.9em;line-height:1.2;margin:0 0 .3em}
.byline{color:var(--dim);font-size:.85em;margin:0 0 2em;padding-bottom:1em;border-bottom:1px solid var(--rule)}
a{color:var(--link)}
img,video,svg,figure{max-width:100%;height:auto}
figcaption{color:var(--dim);font-size:.85em}
blockquote{margin:1.2em 0;padding-left:1em;border-left:3px solid var(--rule);color:var(--dim)}
pre,code{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:.88em}
pre{overflow:auto;padding:12px;background:var(--rule);border-radius:8px}
table{border-collapse:collapse;max-width:100%}td,th{border:1px solid var(--rule);padding:4px 8px}
`;

  /** The page shown in the reader view. `a` is Readability's result; its HTML is allowed only because no script can run. */
  function buildDocument(a, pageUrl, prefs, scheme) {
    const p = sanitizePrefs(prefs);
    let base = '';
    try {
      const u = new URL(pageUrl);
      if (u.protocol === 'http:' || u.protocol === 'https:') base = `<base href="${esc(u.href)}" target="_blank">`;
    } catch { /* no base: relative links just won't resolve */ }
    const byline = [a.byline, a.siteName].filter(Boolean).map(esc).join(' · ');
    const dir = a.dir === 'rtl' ? 'rtl' : 'ltr';
    const lang = /^[a-zA-Z-]{2,12}$/.test(a.lang || '') ? a.lang : 'en';
    return `<!doctype html><html lang="${lang}" dir="${dir}" data-tone="${effectiveTone(p.tone, scheme)}" data-font="${p.font}" style="--size:${p.size}px"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${CSP}">${base}<title>${esc(a.title)}</title><style>${CSS}</style></head><body><article><h1>${esc(a.title)}</h1>${byline ? `<p class="byline">${byline}</p>` : ''}${a.content}</article></body></html>`;
  }

  /** Script that restyles an open reader page. Built only from validated values, so nothing from outside gets in. */
  function prefScript(prefs, scheme) {
    const p = sanitizePrefs(prefs);
    return `(function(){var r=document.documentElement;r.setAttribute('data-tone','${effectiveTone(p.tone, scheme)}');r.setAttribute('data-font','${p.font}');r.style.setProperty('--size','${p.size}px');})()`;
  }

  const dataUrl = (html) => `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;

  const api = { SIZES, FONTS, TONES, MIN_CHARS, sanitizePrefs, effectiveTone, wordCount, readingMinutes, isArticle, buildDocument, prefScript, dataUrl, CSP };

  /* -------------------------------------------------------------- the overlay (browser window only) */
  if (typeof document === 'undefined') {
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    return;
  }

  const $ = (s) => document.querySelector(s);
  let ctx = null;
  let state = null; // { tabId, article, view }
  let libSource = null;

  async function loadLib() {
    if (!libSource) {
      const res = await fetch('aura-res://lib/readability.js');
      if (!res.ok) throw new Error('Reader library missing');
      libSource = await res.text();
    }
    return libSource;
  }

  const EXTRACT = (lib) => `(function(){${lib}
  try {
    var r = new Readability(document.cloneNode(true), { charThreshold: 200 }).parse();
    return r ? { title: r.title || document.title || '', byline: r.byline || '', content: r.content || '', text: r.textContent || '', siteName: r.siteName || '', lang: r.lang || document.documentElement.lang || '', dir: r.dir || document.dir || '', url: location.href } : null;
  } catch (e) { return null; }
})()`;

  const isOpen = () => !!state;
  const prefs = () => sanitizePrefs({ size: ctx.settings.readerSize, font: ctx.settings.readerFont, tone: ctx.settings.readerTone });

  function close() {
    if (!state) return;
    const { view } = state;
    state = null;
    if (view) view.remove();
    $('#reader').hidden = true;
    $('#stage').classList.remove('is-reading');
    ctx.onClose && ctx.onClose();
  }

  function paintBar() {
    const p = prefs();
    $('#reader-size').textContent = `${p.size}px`;
    $('#reader-smaller').disabled = p.size <= SIZES[0];
    $('#reader-bigger').disabled = p.size >= SIZES[1];
    for (const f of FONTS) $(`#reader-font-${f}`).setAttribute('aria-pressed', String(p.font === f));
    for (const t of TONES) $(`#reader-tone-${t}`).setAttribute('aria-pressed', String(p.tone === t));
  }

  function restyle() {
    paintBar();
    if (state && state.view) {
      try { state.view.executeJavaScript(prefScript(prefs(), ctx.scheme())).catch(() => {}); } catch { /* not attached yet */ }
    }
  }

  function setPref(key, value) {
    ctx.set(key, value);
    restyle();
  }

  /** Open the reader for the active tab. Says why, in a toast, if the page is not an article. */
  async function open() {
    const tab = ctx.activeTab();
    if (!tab || !tab.view || !tab.ready || !/^https?:/i.test(tab.url || '')) { ctx.toast('Reader view works on web pages'); return false; }
    if (state && state.tabId === tab.id) { close(); return false; }
    close();
    let article = null;
    try {
      article = await tab.view.executeJavaScript(EXTRACT(await loadLib()));
    } catch { article = null; }
    if (ctx.activeTab() !== tab) return false; // they moved on while we were reading the page
    if (!isArticle(article)) { ctx.toast('This page doesn’t look like an article'); return false; }

    const view = document.createElement('webview');
    view.setAttribute('partition', 'harx-reader'); // an empty, forgetful session: no cookies, no logins
    view.setAttribute('allowpopups', '');
    view.setAttribute('data-testid', 'reader-view');
    view.id = 'reader-view';
    view.src = dataUrl(buildDocument(article, tab.url, prefs(), ctx.scheme()));
    $('#reader-body').appendChild(view);
    state = { tabId: tab.id, article, view };
    $('#reader-title').textContent = article.title;
    $('#reader-title').title = article.title;
    $('#reader-site').textContent = article.siteName || ctx.hostOf(tab.url);
    const mins = readingMinutes(article.text);
    $('#reader-time').textContent = `${mins} min read`;
    $('#reader').hidden = false;
    $('#stage').classList.add('is-reading');
    paintBar();
    ctx.onOpen && ctx.onOpen();
    return true;
  }

  function init(c) {
    ctx = c;
    const wire = (id, fn) => $(id).addEventListener('click', fn);
    wire('#reader-back', close);
    wire('#reader-smaller', () => setPref('readerSize', clampSize(prefs().size - 1)));
    wire('#reader-bigger', () => setPref('readerSize', clampSize(prefs().size + 1)));
    for (const f of FONTS) wire(`#reader-font-${f}`, () => setPref('readerFont', f));
    for (const t of TONES) wire(`#reader-tone-${t}`, () => setPref('readerTone', t));
    $('#reader-tone-match').innerHTML = '<span class="rt rt-match"></span>';
    $('#reader-tone-light').innerHTML = '<span class="rt rt-light"></span>';
    $('#reader-tone-sepia').innerHTML = '<span class="rt rt-sepia"></span>';
    $('#reader-tone-dark').innerHTML = '<span class="rt rt-dark"></span>';
    paintBar();
  }

  root.AuraReader = { ...api, init, open, close, isOpen, tabId: () => (state ? state.tabId : null), restyle, paintBar };
})(typeof window !== 'undefined' ? window : globalThis);
