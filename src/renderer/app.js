/* Harx browser — renderer (the browser chrome). */
(function () {
  'use strict';

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));
  const Icons = window.AuraIcons;
  const Themes = window.AuraThemes;
  const Effects = window.AuraEffects;
  const Dashboard = window.AuraDashboard;
  const Profiles = window.AuraProfiles;
  const Style = window.AuraStyle;
  const Sound = window.AuraSound;
  const Assistant = window.AuraAssistant;
  const Voice = window.AuraVoice;
  const Palette = window.AuraPalette;
  const Autofill = window.AuraAutofill;
  const Home = window.AuraHome;
  const SettingsPage = window.AuraSettingsPage;
  const Sleep = window.AuraSleep;
  const Downloads = window.AuraDownloads;
  const Reader = window.AuraReader;
  const Groups = window.AuraGroups;
  const Translate = window.AuraTranslate;
  const Passwords = window.AuraPasswords;
  const Zoom = window.AuraZoom;
  const Sync = window.AuraSync;
  const SYNCED_STORE = ['settings', 'bookmarks', 'quicklinks', 'zooms'];

  // When the chrome is opened outside Electron (e.g. a plain browser preview) keep it working.
  const bridge = window.aura || {
    platform: 'web',
    minimize() {}, toggleMaximize() {}, close() {}, toggleFullscreen() {}, openExternal() {},
    clearBrowsingData: async () => true, sync: null, spell: null, translate: null, vault: null, newWindow: null, privacy: null, sites: null, downloads: null, openDefaultApps() {},
    onWindowState() {}, onOpenTab() {}, onCommand() {},
  };

  const NEWTAB = 'aura://newtab';
  const ENGINES = {
    duckduckgo: { name: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=%s' },
    google: { name: 'Google', url: 'https://www.google.com/search?q=%s' },
    bing: { name: 'Bing', url: 'https://www.bing.com/search?q=%s' },
    brave: { name: 'Brave Search', url: 'https://search.brave.com/search?q=%s' },
    startpage: { name: 'Startpage', url: 'https://www.startpage.com/do/search?q=%s' },
  };
  const ZOOM_STEPS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];

  /* ------------------------------------------------------------ persistence */
  // A private window never writes to disk: it reads your look (theme, quick links) once, then keeps everything in memory.
  const memory = new Map();
  const SEEDED = ['settings', 'quicklinks'];
  const store = {
    get(key, fallback) {
      try {
        if (Profiles.isPrivate) {
          if (memory.has(key)) return JSON.parse(memory.get(key));
          if (!SEEDED.includes(key)) return fallback;
          const raw = localStorage.getItem(`aura:${key}`);
          return raw === null ? fallback : JSON.parse(raw);
        }
        const raw = localStorage.getItem(`${Profiles.storePrefix}${key}`);
        return raw === null ? fallback : JSON.parse(raw);
      } catch {
        return fallback;
      }
    },
    set(key, value) {
      if (Profiles.isPrivate) { memory.set(key, JSON.stringify(value)); return; }
      try { localStorage.setItem(`${Profiles.storePrefix}${key}`, JSON.stringify(value)); } catch { /* quota */ }
      if (SYNCED_STORE.includes(key)) window.AuraSync.touch();
    },
  };

  const DEFAULT_SETTINGS = {
    theme: 'frost',
    auto: 'off',
    effects: true,
    intensity: 1,
    overPages: false,
    engine: 'duckduckgo',
    bookmarksBar: true,
    dashboard: true,
    city: '',
    name: '',
    startup: 'restore', // 'restore' | 'newtab' | 'pages'
    startupPages: '',
    defaultZoom: 1,
    suggestHistory: true,
    sleepTabs: true, // put tabs you have not used for a while to sleep
    sleepAfter: 30, // minutes
    sleepNever: '', // sites that never sleep, one per line
    translateTo: window.AuraTranslate.normLang(navigator.language) || 'en', // Translate page: the language pages are turned into
    translateOffer: true, // offer (never auto-run) a translation for pages in another language
    readerSize: 19, // Reader view: text size in px (14-28)
    readerFont: 'serif', // 'serif' | 'sans'
    readerTone: 'match', // 'match' | 'light' | 'sepia' | 'dark'
    ...window.AuraStyle.DEFAULTS,
  };
  const DEFAULT_LINKS = [
    { title: 'GitHub', url: 'https://github.com' },
    { title: 'YouTube', url: 'https://www.youtube.com' },
    { title: 'Gmail', url: 'https://mail.google.com' },
    { title: 'LinkedIn', url: 'https://www.linkedin.com' },
    { title: 'Claude', url: 'https://claude.ai' },
    { title: 'Postman', url: 'https://web.postman.co' },
    { title: 'Stack Overflow', url: 'https://stackoverflow.com' },
  ];

  const settings = Object.assign({}, DEFAULT_SETTINGS, store.get('settings', {}));
  let bookmarks = store.get('bookmarks', []);
  let history = store.get('history', []);
  let quickLinks = store.get('quicklinks', DEFAULT_LINKS);
  let zooms = Zoom.clean(store.get('zooms', {}));
  const defaultZoom = () => (Number(settings.defaultZoom) > 0 ? Number(settings.defaultZoom) : 1);
  const applyZoom = (tab) => {
    tab.zoom = Zoom.levelFor(zooms, tab.url, defaultZoom());
    if (tab.view && tab.ready) tab.view.setZoomFactor(tab.zoom);
  };

  const saveSettings = () => store.set('settings', settings);
  const saveBookmarks = () => store.set('bookmarks', bookmarks);
  const saveLinks = () => store.set('quicklinks', quickLinks);
  let historyTimer = null;
  const saveHistory = () => {
    clearTimeout(historyTimer);
    historyTimer = setTimeout(() => store.set('history', history.slice(0, 300)), 400);
  };

  /* ------------------------------------------------------------ helpers */
  function toUrl(input) {
    const s = String(input || '').trim();
    if (!s) return null;
    if (/^aura:\/\/newtab\/?$/i.test(s)) return NEWTAB;
    if (/^(https?|file|data|about):/i.test(s)) return s;
    if (/^localhost(:\d+)?([/?#].*)?$/i.test(s) || /^(\d{1,3}\.){3}\d{1,3}(:\d+)?([/?#].*)?$/.test(s)) return `http://${s}`;
    if (!/\s/.test(s) && /^[^\s/?#]+\.[a-z][a-z0-9-]{1,}(:\d+)?([/?#].*)?$/i.test(s)) return `https://${s}`;
    return searchUrl(s);
  }

  function searchUrl(query) {
    const engine = ENGINES[settings.engine] || ENGINES.duckduckgo;
    return engine.url.replace('%s', encodeURIComponent(String(query).trim()));
  }

  function hostOf(url) {
    try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
  }

  function letterFor(title, url) {
    const src = (title && title.trim()) || hostOf(url) || '?';
    return src.charAt(0).toUpperCase();
  }

  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') node.className = v;
      else if (k === 'html') node.innerHTML = v;
      else if (k === 'text') node.textContent = v;
      else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v === true ? '' : v);
    }
    for (const c of [].concat(children)) if (c) node.append(c);
    return node;
  }

  let toastTimer = null;
  const tab0 = () => activeTab();

  /** Private window: a badge, a darker look, and the profile button becomes the private mark. */
  function makePrivate() {
    document.body.classList.add('private');
    document.title = 'Harx — Private';
    $('#private-badge').hidden = false;
  }

  function toast(message) {
    const t = $('#toast');
    t.textContent = message;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 1800);
  }

  /* ------------------------------------------------------------ static icons */
  function paintIcons() {
    $('#btn-new-tab').innerHTML = Icons.plus;
    $('#btn-reader').innerHTML = Icons.reader;
    $('#btn-translate').innerHTML = Icons.translate;
    $('#btn-split').innerHTML = Icons.split;
    $('#btn-back').innerHTML = Icons.back;
    $('#btn-forward').innerHTML = Icons.forward;
    $('#btn-reload').innerHTML = Icons.reload;
    $('#btn-home').innerHTML = Icons.home;
    $('#btn-settings').innerHTML = Icons.settings;
    $('#nt-customize').innerHTML = `${Icons.pencil}<span>Customize</span>`;
    $('#win-min').innerHTML = Icons.minimize;
    $('#win-max').innerHTML = Icons.maximize;
    $('#win-close').innerHTML = Icons.close;
    $('#drawer-close').innerHTML = Icons.close;
    $('#nt-search-icon').innerHTML = Icons.search;
    $('#err-icon').innerHTML = Icons.alert;
    $('#find-prev').innerHTML = Icons.chevronUp;
    $('#find-next').innerHTML = Icons.chevronDown;
    $('#find-close').innerHTML = Icons.close;
  }

  /* ------------------------------------------------------------ tabs */
  let tabs = [];
  let activeId = null;
  let nextId = 1;
  const closedTabs = [];
  const activeTab = () => tabs.find((t) => t.id === activeId) || null;

  function createTab(url = NEWTAB, { activate = true, index } = {}) {
    const tab = {
      id: nextId++,
      url,
      title: url === NEWTAB ? 'New Tab' : hostOf(url) || url,
      favicon: null,
      loading: false,
      view: null,
      ready: false,
      error: null,
      lastActive: Date.now(),
      groupId: null,
      sleeping: false,
      zoom: Zoom.levelFor(zooms, url, defaultZoom()),
    };
    if (typeof index === 'number') tabs.splice(index, 0, tab);
    else tabs.push(tab);
    if (url !== NEWTAB) mountView(tab, url);
    if (activate) activateTab(tab.id);
    else renderTabs();
    saveSession();
    return tab;
  }

  function mountView(tab, url) {
    const wv = document.createElement('webview');
    wv.setAttribute('partition', Profiles.partition); // each profile has its own cookies & logins
    wv.setAttribute('allowpopups', '');
    wv.setAttribute('data-testid', `webview-${tab.id}`);
    wv.dataset.tabId = String(tab.id);
    wv.className = tab.id === activeId ? '' : 'hidden';
    wv.src = url;
    wireView(tab, wv);
    Autofill.attach(tab, wv);
    $('#views').appendChild(wv);
    tab.view = wv;
    tab.ready = false;
    applyViewVisibility();
  }

  function unmountView(tab) {
    if (!tab.view) return;
    tab.view.remove();
    tab.view = null;
    tab.ready = false;
  }

  function wireView(tab, wv) {
    const isActive = () => tab.id === activeId;
    wv.addEventListener('dom-ready', () => {
      tab.ready = true;
      applyZoom(tab);
      if (isActive()) updateChrome();
    });
    wv.addEventListener('did-start-loading', () => {
      tab.loading = true;
      tab.error = null;
      renderTabs();
      if (isActive()) updateChrome();
    });
    wv.addEventListener('did-stop-loading', () => {
      tab.loading = false;
      renderTabs();
      if (isActive()) updateChrome();
      Translate.probe(tab);
    });
    const onNavigate = (e) => {
      if (e.isMainFrame === false) return;
      tab.url = e.url;
      recordHistory(tab);
      saveSession();
      renderTabs();
      if (isActive()) updateChrome();
    };
    wv.addEventListener('did-navigate', (e) => { if (Reader.tabId() === tab.id) Reader.close(); Translate.reset(tab); Passwords.navigated(tab); tab.committed = true; tab.favicon = null; Dashboard.recordVisit(e.url); onNavigate(e); applyZoom(tab); if (isActive()) updateChrome(); });
    wv.addEventListener('did-navigate-in-page', onNavigate);
    wv.addEventListener('page-title-updated', (e) => {
      tab.title = e.title || hostOf(tab.url);
      const h = history.find((x) => x.url === tab.url);
      if (h) { h.title = tab.title; saveHistory(); }
      renderTabs();
    });
    wv.addEventListener('page-favicon-updated', (e) => {
      tab.favicon = (e.favicons || [])[0] || null;
      renderTabs();
    });
    wv.addEventListener('did-fail-load', (e) => {
      if (!e.isMainFrame || e.errorCode === -3) return; // -3 = aborted (user navigated away)
      tab.error = { code: e.errorCode, description: e.errorDescription, url: e.validatedURL };
      tab.loading = false;
      renderTabs();
      if (isActive()) updateChrome();
    });
    wv.addEventListener('found-in-page', (e) => {
      if (!isActive()) return;
      const r = e.result || {};
      if (typeof r.matches === 'number') $('#find-count').textContent = `${r.activeMatchOrdinal || 0}/${r.matches}`;
    });
    wv.addEventListener('enter-html-full-screen', () => document.body.classList.add('page-fullscreen'));
    wv.addEventListener('leave-html-full-screen', () => document.body.classList.remove('page-fullscreen'));
  }

  function activateTab(id) {
    const tab = tabs.find((t) => t.id === id);
    if (!tab) return;
    const before = activeTab();
    if (before) before.lastActive = Date.now();
    tab.lastActive = Date.now();
    if (Reader.isOpen() && Reader.tabId() !== id) Reader.close(); // the reader belongs to one page
    if (Groups.hiddenByGroup(tab, groups, activeId)) groupById(tab.groupId).collapsed = false; // going to a folded tab opens its group
    activeId = id;
    if (tab.sleeping) wakeTab(tab);
    applyViewVisibility();
    closeFind();
    Autofill.hide();
    renderTabs();
    updateChrome();
    saveSession();
    if (Home.editing()) Home.renderPane(); // its "open a new tab to see changes" note depends on the tab
    // Leave focus in the assistant when it opened the tab, so the next typed command isn't lost.
    const inAssistant = () => !!(document.activeElement && document.activeElement.closest('#ai-panel'));
    if (tab.url === NEWTAB) requestAnimationFrame(() => { if (!inAssistant()) $('#address').focus(); });
    else if (tab.view && !inAssistant()) tab.view.focus();
  }

  function closeTab(id) {
    const idx = tabs.findIndex((t) => t.id === id);
    if (idx < 0) return;
    const [tab] = tabs.splice(idx, 1);
    if (Reader.tabId() === tab.id) Reader.close();
    if (paneOf(tab.id)) split = null;
    pruneGroups();
    if (tab.url !== NEWTAB) closedTabs.push({ url: tab.url, index: idx });
    if (closedTabs.length > 25) closedTabs.shift();
    unmountView(tab);
    if (!tabs.length) {
      createTab(NEWTAB);
      return;
    }
    if (id === activeId) activateTab(tabs[Math.min(idx, tabs.length - 1)].id);
    else renderTabs();
    saveSession();
  }

  /* ------------------------------------------------------------ tab groups */
  // A group has a name and a colour and keeps its tabs side by side. Click its chip to fold it away; the tab you are
  // looking at always stays visible. Groups are saved with the session. All rules live in groups.js.
  let groups = [];
  let groupSeq = 0;
  const groupById = (id) => (id == null ? null : groups.find((g) => g.id === id) || null);
  const newGroupId = () => `g${Date.now().toString(36)}${(groupSeq++).toString(36)}`;
  const pruneGroups = () => { groups = groups.filter((g) => tabs.some((t) => t.groupId === g.id)); };
  function regroup() { tabs.splice(0, tabs.length, ...Groups.contiguous(tabs)); }
  function groupsChanged() {
    pruneGroups();
    regroup();
    renderTabs();
    updateChrome();
    saveSession();
  }

  /** Put a tab in a new group (the tab keeps its place). Returns the group, or null when there are too many. */
  function groupTab(tabId, name = '') {
    const tab = tabs.find((t) => t.id === tabId);
    if (!tab) return null;
    if (tab.groupId == null && groups.length >= Groups.MAX_GROUPS) { toast(`You can have up to ${Groups.MAX_GROUPS} groups`); return null; }
    const g = { id: newGroupId(), name: Groups.cleanName(name), color: Groups.nextColor(groups), collapsed: false };
    groups.push(g);
    tab.groupId = g.id;
    groupsChanged();
    return g;
  }

  function addToGroup(tabId, groupId) {
    const tab = tabs.find((t) => t.id === tabId);
    if (!tab || !groupById(groupId)) return false;
    tab.groupId = groupId;
    groupsChanged();
    return true;
  }

  /** Take a tab out of its group; it lands just after the group's remaining tabs. */
  function removeFromGroup(tabId) {
    const tab = tabs.find((t) => t.id === tabId);
    if (!tab || tab.groupId == null) return false;
    const gid = tab.groupId;
    tab.groupId = null;
    const members = tabs.filter((t) => t.groupId === gid);
    if (members.length) {
      tabs.splice(tabs.indexOf(tab), 1);
      tabs.splice(tabs.indexOf(members[members.length - 1]) + 1, 0, tab);
    }
    groupsChanged();
    return true;
  }

  function setGroup(id, patch) {
    const g = groupById(id);
    if (!g || !patch) return false;
    if ('name' in patch) g.name = Groups.cleanName(patch.name);
    if (Groups.COLORS.includes(patch.color)) g.color = patch.color;
    if ('collapsed' in patch) g.collapsed = patch.collapsed === true;
    renderTabs();
    saveSession();
    return true;
  }
  const toggleGroup = (id) => { const g = groupById(id); return g ? setGroup(id, { collapsed: !g.collapsed }) : false; };

  function ungroup(id) {
    tabs.forEach((t) => { if (t.groupId === id) t.groupId = null; });
    groupsChanged();
  }

  function closeGroup(id) {
    tabs.filter((t) => t.groupId === id).map((t) => t.id).forEach((tid) => closeTab(tid));
  }

  /* A small right-click menu, used by tabs and group chips. */
  function closeMenu() { const m = $('#ctx-menu'); if (m) m.remove(); }
  function showMenu(x, y, items) {
    closeMenu();
    const menu = el('div', { id: 'ctx-menu', class: 'ctx-menu', role: 'menu', 'data-testid': 'ctx-menu' });
    items.forEach((it) => {
      if (it.sep) { menu.append(el('div', { class: 'ctx-sep', role: 'separator' })); return; }
      if (it.input) {
        const input = el('input', { class: 'ctx-input', type: 'text', maxlength: String(Groups.MAX_NAME), placeholder: it.input.placeholder || '', 'aria-label': it.input.label || 'Name', 'data-testid': it.testid || 'ctx-input' });
        input.value = it.input.value || '';
        input.addEventListener('input', () => it.input.onInput(input.value));
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); closeMenu(); } });
        menu.append(input);
        return;
      }
      if (it.swatches) {
        const row = el('div', { class: 'ctx-swatches', role: 'group', 'aria-label': 'Colour' });
        it.swatches.colors.forEach((c, i) => row.append(el('button', {
          class: 'ctx-swatch', style: `--c:${c}`, title: c, 'aria-label': `Colour ${i + 1}`, 'aria-pressed': String(c === it.swatches.current),
          'data-testid': `group-color-${i}`,
          onclick: () => { it.swatches.onPick(c); row.querySelectorAll('.ctx-swatch').forEach((b, j) => b.setAttribute('aria-pressed', String(it.swatches.colors[j] === c))); },
        })));
        menu.append(row);
        return;
      }
      menu.append(el('button', { class: `ctx-item${it.danger ? ' danger' : ''}`, role: 'menuitem', 'data-testid': it.testid || 'ctx-item', text: it.label, onclick: () => { closeMenu(); it.run(); } }));
    });
    document.body.append(menu);
    const r = menu.getBoundingClientRect();
    menu.style.left = `${Math.max(4, Math.min(x, window.innerWidth - r.width - 4))}px`;
    menu.style.top = `${Math.max(4, Math.min(y, window.innerHeight - r.height - 4))}px`;
    const first = menu.querySelector('input, button');
    if (first) first.focus();
  }

  function openGroupMenu(groupId, x, y) {
    const g = groupById(groupId);
    if (!g) return;
    showMenu(x, y, [
      { input: { value: g.name, placeholder: 'Name this group', label: 'Group name', onInput: (v) => setGroup(groupId, { name: v }) }, testid: 'group-name-input' },
      { swatches: { colors: Groups.COLORS, current: g.color, onPick: (c) => setGroup(groupId, { color: c }) } },
      { sep: true },
      { label: 'Ungroup', run: () => ungroup(groupId), testid: 'group-ungroup' },
      { label: 'Close group', run: () => closeGroup(groupId), danger: true, testid: 'group-close' },
    ]);
  }

  function openTabMenu(tab, x, y) {
    const items = [{ label: 'Add to new group', testid: 'menu-new-group', run: () => {
      const g = groupTab(tab.id);
      const chip = g && chipNodes.get(g.id);
      if (chip) { const r = chip.getBoundingClientRect(); openGroupMenu(g.id, r.left, r.bottom + 4); } // straight to naming it
    } }];
    groups.filter((g) => g.id !== tab.groupId).forEach((g) => items.push({ label: `Add to ${g.name || 'unnamed group'}`, testid: 'menu-add-group', run: () => addToGroup(tab.id, g.id) }));
    if (tab.groupId != null) items.push({ label: 'Remove from group', testid: 'menu-remove-group', run: () => removeFromGroup(tab.id) });
    items.push({ sep: true }, { label: 'Close tab', danger: true, testid: 'menu-close-tab', run: () => closeTab(tab.id) });
    showMenu(x, y, items);
  }

  function wireGroups() {
    document.addEventListener('mousedown', (e) => { if (!e.target.closest('#ctx-menu')) closeMenu(); }, true);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); });
    window.addEventListener('blur', closeMenu); // a click into a page moves focus out of the window
  }

  /* ------------------------------------------------------------ split view */
  // Two tabs side by side. `split` is the pair; it shows while either of them is the active tab and sits quietly in
  // the background when some other tab is active. Closing either tab ends it. It is not kept across restarts.
  let split = null; // { a, b, ratio } tab ids; ratio is the left pane's share, 0.2 to 0.8
  const SPLIT_MIN = 0.2;
  const SPLIT_MAX = 0.8;
  const clampRatio = (r) => Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, Number.isFinite(r) ? r : 0.5));
  const splitShowing = () => !!split && (split.a === activeId || split.b === activeId);
  const paneOf = (id) => (!split ? null : split.a === id ? 'a' : split.b === id ? 'b' : null);

  /** Which views are on screen: the active tab, plus its split partner when it has one. */
  function applyViewVisibility() {
    const showing = splitShowing();
    for (const t of tabs) {
      if (!t.view) continue;
      const pane = showing ? paneOf(t.id) : null;
      t.view.classList.toggle('hidden', t.id !== activeId && !pane);
      t.view.classList.toggle('pane-a', pane === 'a');
      t.view.classList.toggle('pane-b', pane === 'b');
    }
    const views = $('#views');
    views.classList.toggle('split', showing);
    if (showing) $('#stage').style.setProperty('--split', `${(split.ratio * 100).toFixed(2)}%`);
    $('#split-divider').hidden = !showing;
    $('#split-ind').hidden = !showing;
    $('#stage').dataset.activePane = showing ? paneOf(activeId) : '';
    if (showing) {
      const d = $('#split-divider');
      d.setAttribute('aria-valuenow', String(Math.round(split.ratio * 100)));
    }
  }

  /** Start a split between the active tab (left) and `otherId`, or a fresh New Tab when none is given. */
  function enterSplit(otherId) {
    const here = activeTab();
    if (!here) return null;
    if (splitShowing() && otherId == null) { exitSplit(); return null; } // the button toggles
    let other = otherId != null ? tabs.find((t) => t.id === otherId) : null;
    if (other && other.id === here.id) other = null;
    if (!other) other = createTab(NEWTAB, { activate: false, index: tabs.indexOf(here) + 1 });
    if (other.sleeping) wakeTab(other);
    split = { a: here.id, b: other.id, ratio: 0.5 };
    applyViewVisibility();
    renderTabs();
    updateChrome();
    // The new pane is the one they will want to type into.
    if (other.url === NEWTAB) activateTab(other.id);
    return { a: split.a, b: split.b };
  }

  function exitSplit() {
    if (!split) return;
    split = null;
    applyViewVisibility();
    renderTabs();
    updateChrome();
  }

  function setSplitRatio(r) {
    if (!split) return;
    split.ratio = clampRatio(r);
    applyViewVisibility();
  }

  /** Clicking into the other pane makes it the active tab, so the address bar and shortcuts follow. */
  function activatePaneFor(tabId) {
    if (splitShowing() && paneOf(tabId) && tabId !== activeId) activateTab(tabId);
  }

  function wireSplit() {
    const divider = $('#split-divider');
    $('#btn-split').addEventListener('click', () => enterSplit());
    let dragging = false;
    const move = (e) => {
      if (!dragging || !split) return;
      const box = $('#stage').getBoundingClientRect();
      setSplitRatio((e.clientX - box.left) / box.width);
    };
    divider.addEventListener('pointerdown', (e) => {
      dragging = true;
      divider.setPointerCapture(e.pointerId);
      document.body.classList.add('split-dragging');
      e.preventDefault();
    });
    divider.addEventListener('pointermove', move);
    const stop = () => { dragging = false; document.body.classList.remove('split-dragging'); };
    divider.addEventListener('pointerup', stop);
    divider.addEventListener('pointercancel', stop);
    divider.addEventListener('dblclick', () => setSplitRatio(0.5));
    divider.addEventListener('keydown', (e) => {
      if (!split) return;
      if (e.key === 'ArrowLeft') { setSplitRatio(split.ratio - 0.02); e.preventDefault(); }
      else if (e.key === 'ArrowRight') { setSplitRatio(split.ratio + 0.02); e.preventDefault(); }
      else if (e.key === 'Home') { setSplitRatio(SPLIT_MIN); e.preventDefault(); }
      else if (e.key === 'End') { setSplitRatio(SPLIT_MAX); e.preventDefault(); }
    });
    // The New Tab page can be one of the two panes.
    $('#newtab').addEventListener('mousedown', () => {
      if (!splitShowing()) return;
      const pane = $('#stage').dataset.newtabPane;
      const id = pane && split[pane];
      if (id != null) activatePaneFor(id);
    });
  }

  /* ------------------------------------------------------------ sleeping tabs */
  const sleepStats = { slept: 0 };
  let sweeping = false;

  function wakeTab(tab) {
    tab.sleeping = false;
    tab.error = null;
    mountView(tab, tab.url); // loads the page again; scroll position and typed text are not kept
  }

  /** Sleep one tab unless something says it should stay awake. Returns null when it slept, otherwise why not. */
  async function trySleep(tab) {
    if (paneOf(tab.id)) return 'split'; // half of a split view is in use even when you are looking elsewhere
    const why = Sleep.blocker(tab, { activeId, never: Sleep.parseNever(settings.sleepNever) });
    if (why) return why;
    const wv = tab.view;
    try {
      if (wv.isCurrentlyAudible && wv.isCurrentlyAudible()) return 'audio';
      // Text typed into a box would be lost, so a page with any stays awake (like Chrome does).
      const typed = await wv.executeJavaScript(`[...document.querySelectorAll('input, textarea, [contenteditable=""], [contenteditable="true"]')].some((e) => {
        const t = (e.type || '').toLowerCase();
        if (['hidden', 'checkbox', 'radio', 'submit', 'button', 'reset', 'range', 'color', 'file', 'image', 'search'].includes(t)) return false;
        return String(e.value !== undefined ? e.value : e.textContent).trim().length > 0;
      })`);
      if (typed) return 'typing';
    } catch {
      return 'unreachable'; // a page that does not answer is left alone
    }
    // Things may have changed while we asked the page.
    if (Sleep.blocker(tab, { activeId, never: Sleep.parseNever(settings.sleepNever) })) return 'changed';
    unmountView(tab);
    tab.sleeping = true;
    tab.loading = false;
    sleepStats.slept += 1;
    renderTabs();
    return null;
  }

  /** Every minute or so: sleep tabs that have been unused for long enough. `now` is a parameter so tests can move the clock. */
  async function sweepSleep(now = Date.now()) {
    if (!settings.sleepTabs || sweeping) return 0;
    sweeping = true;
    let count = 0;
    try {
      for (const tab of tabs.slice()) {
        if (!Sleep.idle(tab, now, settings.sleepAfter)) continue;
        if ((await trySleep(tab)) === null) count += 1;
      }
    } finally { sweeping = false; }
    return count;
  }

  /** "Put other tabs to sleep" right now, whatever their age. Says how many slept and how many stayed awake. */
  async function sleepOthers() {
    let slept = 0;
    let kept = 0;
    for (const tab of tabs.slice()) {
      if (tab.id === activeId || tab.sleeping || tab.url === NEWTAB) continue;
      if ((await trySleep(tab)) === null) slept += 1; else kept += 1;
    }
    return { slept, kept };
  }

  async function sleepOthersWithToast() {
    const { slept, kept } = await sleepOthers();
    toast(slept ? `${slept} tab${slept === 1 ? '' : 's'} put to sleep${kept ? ` · ${kept} kept awake (loading, playing sound or has typing)` : ''}` : kept ? 'Those tabs are busy, so they stay awake' : 'No other tabs to sleep');
  }

  function reopenClosedTab() {
    const last = closedTabs.pop();
    if (last) createTab(last.url, { index: Math.min(last.index, tabs.length) });
  }

  function cycleTab(dir) {
    if (tabs.length < 2) return;
    const idx = tabs.findIndex((t) => t.id === activeId);
    activateTab(tabs[(idx + dir + tabs.length) % tabs.length].id);
  }

  function navigate(input, tab = activeTab()) {
    const url = toUrl(input);
    if (!url || !tab) return;
    hideSuggestions();
    tab.sleeping = false;
    if (url === NEWTAB) {
      unmountView(tab);
      Object.assign(tab, { url: NEWTAB, title: 'New Tab', favicon: null, loading: false, error: null });
    } else if (!tab.view) {
      Object.assign(tab, { url, title: hostOf(url) || url, error: null });
      mountView(tab, url);
      tab.view.classList.toggle('hidden', tab.id !== activeId);
    } else {
      tab.url = url;
      tab.error = null;
      if (tab.ready) tab.view.loadURL(url).catch(() => {});
      else tab.view.src = url;
    }
    renderTabs();
    if (tab.id === activeId) {
      updateChrome();
      if (tab.view) tab.view.focus();
    }
    saveSession();
  }

  let sessionTimer = null;
  function saveSession() {
    clearTimeout(sessionTimer);
    sessionTimer = setTimeout(() => {
      const active = tabs.findIndex((t) => t.id === activeId);
      store.set('session', { urls: tabs.map((t) => t.url), active, groups, tabGroups: tabs.map((t) => t.groupId || null) });
    }, 300);
  }

  function recordHistory(tab) {
    if (!/^https?:/i.test(tab.url)) return;
    history = history.filter((h) => h.url !== tab.url);
    history.unshift({ url: tab.url, title: tab.title, ts: Date.now() });
    if (history.length > 300) history.length = 300;
    saveHistory();
  }

  /* ------------------------------------------------------------ tab strip render */
  // Keyed, in-place updates: tab nodes survive re-renders, so a click that starts on a tab
  // (mousedown activates, click closes) always lands on the same element.
  let dragId = null;
  const tabNodes = new Map();

  function favKey(tab) {
    if (tab.loading) return 'spin';
    if (tab.url === NEWTAB) return `glyph:${currentTheme ? currentTheme.glyph : ''}`;
    if (tab.favicon) return `img:${tab.favicon}`;
    return `letter:${letterFor(tab.title, tab.url)}`;
  }

  function buildFavicon(tab) {
    if (tab.loading) return el('span', { class: 'tab-favicon spinner' });
    if (tab.url === NEWTAB) return el('span', { class: 'tab-favicon glyph', text: currentTheme ? currentTheme.glyph : '✦' });
    if (tab.favicon) {
      const img = el('img', { src: tab.favicon, alt: '' });
      img.addEventListener('error', () => { tab.favicon = null; renderTabs(); }, { once: true });
      return el('span', { class: 'tab-favicon' }, img);
    }
    return el('span', { class: 'tab-favicon letter', text: letterFor(tab.title, tab.url) });
  }

  function buildTabNode(tab) {
    const close = el('button', {
      class: 'tab-close',
      html: Icons.close,
      'aria-label': 'Close tab',
      onmousedown: (e) => e.stopPropagation(), // don't activate a tab we're about to close
      onclick: (e) => { e.stopPropagation(); closeTab(tab.id); },
    });
    return el('div', {
      class: 'tab',
      role: 'tab',
      draggable: 'true',
      'data-tab-id': tab.id,
      onmousedown: (e) => { if (e.button === 0) activateTab(tab.id); },
      oncontextmenu: (e) => { e.preventDefault(); openTabMenu(tab, e.clientX, e.clientY); },
      onauxclick: (e) => { if (e.button === 1) closeTab(tab.id); },
      ondragstart: (e) => { dragId = tab.id; e.currentTarget.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; },
      ondragend: (e) => { dragId = null; e.currentTarget.classList.remove('dragging'); $$('.tab').forEach((t) => t.classList.remove('drop-before')); },
      ondragover: (e) => {
        if (dragId === null) return;
        e.preventDefault();
        $$('.tab').forEach((t) => t.classList.remove('drop-before'));
        e.currentTarget.classList.add('drop-before');
      },
      ondrop: (e) => {
        e.preventDefault();
        if (dragId === null || dragId === tab.id) return;
        const from = tabs.findIndex((t) => t.id === dragId);
        const [moved] = tabs.splice(from, 1);
        tabs.splice(tabs.findIndex((t) => t.id === tab.id), 0, moved);
        moved.groupId = tab.groupId == null ? null : tab.groupId; // dropped onto a grouped tab joins that group
        groupsChanged();
      },
    }, [el('span', { class: 'tab-favicon' }), el('span', { class: 'tab-title' }), close]);
  }

  const chipNodes = new Map();
  function buildChip(g) {
    const chip = el('button', {
      class: 'tab-group-chip',
      'data-group-id': g.id,
      onclick: () => toggleGroup(g.id),
      oncontextmenu: (e) => { e.preventDefault(); openGroupMenu(g.id, e.clientX, e.clientY); },
      ondblclick: (e) => { const r = e.currentTarget.getBoundingClientRect(); openGroupMenu(g.id, r.left, r.bottom + 4); },
    }, [el('span', { class: 'gc-dot' }), el('span', { class: 'gc-name' }), el('span', { class: 'gc-count' })]);
    return chip;
  }

  function paintChip(chip, g, count, n) {
    chip.style.setProperty('--g', g.color);
    chip.dataset.testid = `group-chip-${n}`;
    chip.dataset.collapsed = String(g.collapsed);
    chip.classList.toggle('named', !!g.name);
    chip.setAttribute('aria-expanded', String(!g.collapsed));
    chip.title = `${g.name || 'Group'} (${count}) — click to ${g.collapsed ? 'open' : 'fold'}, right-click to rename or recolour`;
    chip.querySelector('.gc-name').textContent = g.name;
    chip.querySelector('.gc-count').textContent = String(count);
  }

  function renderTabs() {
    const strip = $('#tabs');
    const live = new Set();
    const order = [];
    const liveChips = new Set();
    tabs.forEach((tab, i) => {
      let node = tabNodes.get(tab.id);
      if (!node) {
        node = buildTabNode(tab);
        tabNodes.set(tab.id, node);
      }
      const active = tab.id === activeId;
      node.classList.toggle('active', active);
      node.setAttribute('aria-selected', String(active));
      node.classList.toggle('sleeping', !!tab.sleeping);
      node.classList.toggle('in-split', !!paneOf(tab.id));
      node.dataset.pane = paneOf(tab.id) || '';
      node.title = tab.sleeping ? `${tab.title} — sleeping to save memory` : tab.title;
      node.dataset.testid = `tab-${i}`;
      node.querySelector('.tab-close').dataset.testid = `tab-close-${i}`;
      const title = node.querySelector('.tab-title');
      if (title.textContent !== tab.title) title.textContent = tab.title;
      const key = favKey(tab);
      if (node.dataset.fav !== key) {
        node.dataset.fav = key;
        node.querySelector('.tab-favicon').replaceWith(buildFavicon(tab));
      }
      const g = groupById(tab.groupId);
      node.classList.toggle('grouped', !!g);
      if (g) node.style.setProperty('--g', g.color); else node.style.removeProperty('--g');
      node.hidden = Groups.hiddenByGroup(tab, groups, activeId);
      if (g && !liveChips.has(g.id)) { // the chip leads its group
        let chip = chipNodes.get(g.id);
        if (!chip) { chip = buildChip(g); chipNodes.set(g.id, chip); }
        paintChip(chip, g, tabs.filter((t) => t.groupId === g.id).length, groups.indexOf(g));
        liveChips.add(g.id);
        order.push(chip);
      }
      order.push(node);
      live.add(tab.id);
    });
    order.forEach((n, i) => { if (strip.children[i] !== n) strip.insertBefore(n, strip.children[i] || null); });
    for (const [id, chip] of chipNodes) {
      if (liveChips.has(id)) continue;
      chip.remove();
      chipNodes.delete(id);
    }
    for (const [id, node] of tabNodes) {
      if (live.has(id)) continue;
      node.remove();
      tabNodes.delete(id);
    }
    fitTabs();
  }

  function fitTabs() {
    const strip = $('#tabs');
    if (document.body.classList.contains('layout-vertical')) { strip.classList.remove('tabs-narrow'); return; }
    const available = $('#tabbar').clientWidth - 220;
    const shown = tabs.filter((t) => !Groups.hiddenByGroup(t, groups, activeId)).length + groups.length;
    strip.classList.toggle('tabs-narrow', shown > 0 && available / shown < 92);
  }

  /* ------------------------------------------------------------ chrome state */
  function updateChrome() {
    const tab = activeTab();
    if (!tab) return;
    const isNew = tab.url === NEWTAB;
    const sNew = splitShowing() ? ['a', 'b'].filter((p) => { const t = tabs.find((x) => x.id === split[p]); return t && t.url === NEWTAB; }) : [];
    const newPane = sNew.length ? (isNew ? paneOf(activeId) : sNew[0]) : '';
    $('#stage').classList.toggle('is-newtab', isNew || sNew.length > 0);
    $('#stage').dataset.newtabPane = newPane;
    $('#btn-split').setAttribute('aria-pressed', String(splitShowing()));

    const address = $('#address');
    if (document.activeElement !== address) address.value = isNew ? '' : tab.url;

    const icon = $('#omni-icon');
    icon.classList.remove('secure');
    if (isNew) icon.innerHTML = Icons.search;
    else if (/^https:/i.test(tab.url)) { icon.innerHTML = Icons.lock; icon.classList.add('secure'); icon.title = 'Connection is secure'; }
    else if (/^http:/i.test(tab.url)) { icon.innerHTML = Icons.unlock; icon.title = 'Connection is not secure'; }
    else { icon.innerHTML = Icons.globe; icon.title = ''; }
    icon.dataset.state = isNew ? 'newtab' : /^https:/i.test(tab.url) ? 'secure' : /^http:/i.test(tab.url) ? 'insecure' : 'other';

    const ready = tab.view && tab.ready;
    $('#btn-back').disabled = !(ready && tab.view.canGoBack());
    $('#btn-forward').disabled = !(ready && tab.view.canGoForward());
    $('#btn-reload').innerHTML = tab.loading ? Icons.stop : Icons.reload;
    $('#btn-reload').title = tab.loading ? 'Stop' : 'Reload (Ctrl+R)';
    $('#btn-reload').disabled = isNew;

    const marked = !isNew && bookmarks.some((b) => b.url === tab.url);
    const bm = $('#btn-bookmark');
    bm.innerHTML = marked ? Icons.starFilled : Icons.star;
    bm.classList.toggle('on', marked);
    bm.disabled = isNew;
    bm.setAttribute('aria-pressed', String(marked));

    const rd = $('#btn-reader');
    rd.disabled = !/^https?:/i.test(tab.url || '');
    rd.setAttribute('aria-pressed', String(Reader.tabId() === tab.id));
    const tr = $('#btn-translate');
    tr.disabled = !/^https?:/i.test(tab.url || '');
    tr.setAttribute('aria-pressed', String(!!(tab.tr && tab.tr.translated)));
    Translate.paint();
    Passwords.paintBar();

    const badge = $('#zoom-badge');
    badge.hidden = tab.zoom === 1 || isNew;
    badge.textContent = `${Math.round(tab.zoom * 100)}%`;

    const progress = $('#progress');
    if (tab.loading) { progress.classList.remove('done'); progress.classList.add('loading'); }
    else if (progress.classList.contains('loading')) { progress.classList.remove('loading'); progress.classList.add('done'); }

    const err = $('#error-page');
    if (tab.error && !isNew) {
      err.hidden = false;
      $('#err-url').textContent = tab.error.url || tab.url;
      $('#err-detail').textContent = `${tab.error.description || 'Unknown error'} (${tab.error.code})`;
    } else err.hidden = true;

    document.title = isNew ? 'Harx' : `${tab.title} — Harx`;
  }

  /* ------------------------------------------------------------ omnibox + suggestions */
  let suggestionItems = [];
  let suggestionIndex = -1;

  function buildSuggestions(query) {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const engine = ENGINES[settings.engine] || ENGINES.duckduckgo;
    const target = toUrl(query);
    const isSearch = target && target.startsWith(engine.url.split('%s')[0]);
    const first = isSearch
      ? { kind: 'search', title: query.trim(), url: target, label: `${engine.name} search` }
      : { kind: 'go', title: query.trim(), url: target, label: 'Open' };
    const seen = new Set([first.url]);
    const pool = [
      ...bookmarks.map((b) => ({ ...b, kind: 'bookmark' })),
      ...(settings.suggestHistory ? history : []).map((h) => ({ ...h, kind: 'history' })),
    ];
    const matches = [];
    for (const item of pool) {
      if (seen.has(item.url)) continue;
      if ((item.title || '').toLowerCase().includes(q) || item.url.toLowerCase().includes(q)) {
        matches.push({ kind: item.kind, title: item.title || hostOf(item.url), url: item.url, label: item.url });
        seen.add(item.url);
      }
      if (matches.length >= 5) break;
    }
    return [first, ...matches];
  }

  function renderSuggestions() {
    const list = $('#suggestions');
    if (!suggestionItems.length) { hideSuggestions(); return; }
    const iconFor = { search: Icons.search, go: Icons.globe, bookmark: Icons.star, history: Icons.history };
    list.replaceChildren(
      ...suggestionItems.map((s, i) => el('li', {
        class: i === suggestionIndex ? 'active' : '',
        role: 'option',
        'data-testid': `suggestion-${i}`,
        'data-kind': s.kind,
        onmousedown: (e) => { e.preventDefault(); navigate(s.url); $('#address').blur(); },
      }, [
        el('span', { html: iconFor[s.kind] }),
        el('span', { class: 's-title', text: s.title }),
        el('span', { class: 's-url', text: s.label }),
      ])),
    );
    list.hidden = false;
  }

  function hideSuggestions() {
    $('#suggestions').hidden = true;
    suggestionItems = [];
    suggestionIndex = -1;
  }

  function wireOmnibox() {
    const address = $('#address');
    address.addEventListener('focus', () => {
      const tab = activeTab();
      if (tab && tab.url !== NEWTAB) address.value = tab.url;
      requestAnimationFrame(() => address.select());
    });
    address.addEventListener('blur', () => setTimeout(() => { hideSuggestions(); updateChrome(); }, 120));
    address.addEventListener('input', () => {
      suggestionItems = buildSuggestions(address.value);
      suggestionIndex = -1;
      renderSuggestions();
    });
    address.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (!suggestionItems.length) return;
        e.preventDefault();
        const n = suggestionItems.length;
        // -1 means "what I typed"; cycle -1 → 0 … n-1 → -1.
        if (e.key === 'ArrowDown') suggestionIndex = suggestionIndex + 1 >= n ? -1 : suggestionIndex + 1;
        else suggestionIndex = suggestionIndex - 1 < -1 ? n - 1 : suggestionIndex - 1;
        renderSuggestions();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const chosen = suggestionItems[suggestionIndex];
        navigate(chosen ? chosen.url : address.value);
        address.blur();
      } else if (e.key === 'Escape') {
        hideSuggestions();
        updateChrome();
        address.blur();
      }
    });
  }

  /* ------------------------------------------------------------ bookmarks */
  function toggleBookmark() {
    const tab = activeTab();
    if (!tab || tab.url === NEWTAB) return;
    const i = bookmarks.findIndex((b) => b.url === tab.url);
    if (i >= 0) {
      bookmarks.splice(i, 1);
      toast('Bookmark removed');
    } else {
      bookmarks.push({ title: tab.title || hostOf(tab.url), url: tab.url, favicon: tab.favicon });
      toast('Bookmarked');
    }
    saveBookmarks();
    renderBookmarks();
    updateChrome();
  }

  // For the assistant: add (never remove) a bookmark for the active page.
  function addBookmark() {
    const tab = activeTab();
    if (!tab || tab.url === NEWTAB) return false;
    if (!bookmarks.some((b) => b.url === tab.url)) toggleBookmark();
    return true;
  }

  function renderBookmarks() {
    const bar = $('#bookmarks-bar');
    // The bar only appears once there is something on it.
    bar.hidden = !settings.bookmarksBar || !bookmarks.length;
    if (!bookmarks.length) {
      bar.replaceChildren();
      return;
    }
    bar.replaceChildren(
      ...bookmarks.map((b, i) => el('button', {
        class: 'bm',
        title: `${b.title}\n${b.url}\nRight-click to remove`,
        'data-testid': `bookmark-${i}`,
        onclick: (e) => (e.ctrlKey || e.metaKey ? createTab(b.url, { activate: false }) : navigate(b.url)),
        onauxclick: (e) => { if (e.button === 1) createTab(b.url, { activate: false }); },
        oncontextmenu: (e) => {
          e.preventDefault();
          bookmarks.splice(i, 1);
          saveBookmarks();
          renderBookmarks();
          updateChrome();
          toast('Bookmark removed');
        },
      }, [
        b.favicon ? el('img', { src: b.favicon, alt: '' }) : el('span', { class: 'bm-letter', text: letterFor(b.title, b.url) }),
        el('span', { text: b.title }),
      ])),
    );
  }

  /* ------------------------------------------------------------ new tab page */
  function renderQuickLinks() {
    const wrap = $('#nt-links');
    const tiles = quickLinks.map((l, i) => el('a', {
      class: 'nt-link',
      href: '#',
      'data-testid': `quicklink-${i}`,
      title: l.url,
      onclick: (e) => { e.preventDefault(); navigate(l.url); },
    }, [
      el('span', { class: 'nt-link-icon', text: letterFor(l.title, l.url) }),
      el('span', { class: 'nt-link-label', text: l.title }),
      el('button', {
        class: 'nt-link-remove',
        html: Icons.close,
        'aria-label': `Remove ${l.title}`,
        onclick: (e) => {
          e.preventDefault();
          e.stopPropagation();
          quickLinks.splice(i, 1);
          saveLinks();
          renderQuickLinks();
        },
      }),
    ]));

    const add = el('a', {
      class: 'nt-link add',
      href: '#',
      'data-testid': 'quicklink-add',
      onclick: (e) => {
        e.preventDefault();
        const input = el('input', {
          type: 'text',
          placeholder: 'Paste a URL and press Enter',
          'data-testid': 'quicklink-input',
          class: 'nt-link-input',
        });
        Object.assign(input.style, {
          gridColumn: '1 / -1', height: '40px', padding: '0 14px', borderRadius: '999px',
          border: '1px solid var(--border)', background: 'var(--glass-hi)', outline: 'none', userSelect: 'text',
        });
        input.addEventListener('keydown', (ev) => {
          if (ev.key === 'Escape') renderQuickLinks();
          if (ev.key !== 'Enter') return;
          const url = toUrl(input.value);
          if (url && /^https?:/i.test(url)) {
            const host = hostOf(url);
            quickLinks.push({ title: host.charAt(0).toUpperCase() + host.slice(1).split('.')[0], url });
            saveLinks();
          }
          renderQuickLinks();
        });
        input.addEventListener('blur', () => setTimeout(renderQuickLinks, 150));
        wrap.append(input);
        input.focus();
      },
    }, [el('span', { class: 'nt-link-icon', html: Icons.plus }), el('span', { class: 'nt-link-label', text: 'Add' })]);

    wrap.replaceChildren(...tiles, add);
  }

  function tickClock() {
    const now = new Date();
    const parts = new Intl.DateTimeFormat([], { hour: 'numeric', minute: '2-digit' }).formatToParts(now);
    const time = parts.filter((p) => p.type === 'hour' || p.type === 'minute' || p.type === 'literal')
      .map((p) => p.value).join('').replace(/\s+$/, '').trim();
    $('#nt-clock').textContent = time;
    const h = now.getHours();
    const part = h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : h < 22 ? 'Good evening' : 'Good night';
    const date = now.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });
    $('#nt-greeting').textContent = `${part}${settings.name ? `, ${settings.name}` : ''} · ${date}`;
  }

  function wireNewTab() {
    $('#nt-customize').addEventListener('click', () => (drawerOpen() && Home.editing() ? closeDrawer() : customizeHome()));
    $('#nt-search').addEventListener('submit', (e) => {
      e.preventDefault();
      const q = $('#nt-query').value;
      if (!q.trim()) return;
      $('#nt-query').value = '';
      navigate(q);
    });
  }

  /* ------------------------------------------------------------ themes */
  let currentTheme = null;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  function effectiveThemeId() {
    if (settings.auto === 'season') return Themes.seasonalTheme();
    if (settings.auto === 'daytime') return Themes.daytimeTheme();
    if (settings.auto === 'weather') {
      const w = Dashboard.weather();
      return w && typeof w.code === 'number' ? Themes.weatherTheme(w.code, w.isDay) : settings.theme;
    }
    return settings.theme;
  }

  function applyTheme(id, { origin = null } = {}) {
    const theme = Themes.byId[id] || Themes.byId.frost;
    const run = () => {
      const root = document.documentElement;
      for (const [k, v] of Object.entries(Themes.cssVars(theme))) root.style.setProperty(k, v);
      root.dataset.theme = theme.id;
      root.dataset.scheme = theme.scheme;
      root.style.colorScheme = theme.scheme;
      applyWallpaper(theme.id);
      Style.afterTheme(theme);
      Sound.set(theme.effect.type, { enabled: settings.sound, volume: settings.volume });
      currentTheme = theme;
      Effects.set(theme.effect.type, { enabled: settings.effects, intensity: settings.intensity });
      $('#theme-glyph').textContent = theme.glyph;
      $('#nt-mood').textContent = theme.mood;
      $$('.theme-card').forEach((c) => c.classList.toggle('active', c.dataset.theme === theme.id));
      $$('.nt-theme-chip').forEach((c) => c.classList.toggle('active', c.dataset.theme === theme.id));
      renderTabs();
    };

    if (origin && document.startViewTransition && !reducedMotion.matches && currentTheme && currentTheme.id !== theme.id) {
      const root = document.documentElement;
      const { x, y } = origin;
      const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
      root.style.setProperty('--reveal-x', `${x}px`);
      root.style.setProperty('--reveal-y', `${y}px`);
      root.style.setProperty('--reveal-r', `${r}px`);
      document.startViewTransition(run);
    } else run();
  }

  function chooseTheme(id, origin) {
    settings.theme = id;
    if (settings.auto !== 'off') {
      settings.auto = 'off';
      $('#set-auto').value = 'off';
      toast(`${Themes.byId[id].name} — automatic theme turned off`);
    } else toast(`${Themes.byId[id].name} theme`);
    saveSettings();
    applyTheme(id, { origin });
  }

  function cardVars(theme) {
    const v = Themes.cssVars(theme);
    return [
      `--c-bg:${v['--bg']}`, `--c-glass-hi:${v['--glass-hi']}`, `--c-border:${v['--border']}`, `--c-field:${v['--field']}`,
      `--c-accent:${v['--accent']}`, `--c-glow:${v['--glow']}`, `--c-text:${v['--text']}`, `--c-dim:${v['--dim']}`,
      `--c-radius:${v['--radius']}`, `--c-font-display:${v['--font-display']}`, `--c-display-style:${v['--display-style']}`,
      `--c-display-weight:${v['--display-weight']}`,
    ].join(';');
  }

  function renderThemeGallery() {
    $('#theme-grid').replaceChildren(
      ...Themes.list.map((t) => el('button', {
        class: 'theme-card',
        'data-theme': t.id,
        'data-testid': `theme-card-${t.id}`,
        style: cardVars(t),
        'aria-label': `${t.name} theme`,
        onclick: (e) => chooseTheme(t.id, { x: e.clientX, y: e.clientY }),
      }, [
        el('span', { class: 'tc-preview' }, [
          el('span', { class: 'tc-chrome' }, [el('i'), el('i'), el('b'), el('em')]),
          el('span', { class: 'tc-clock', text: 'Aa' }),
          el('span', { class: 'tc-glyph', text: t.glyph }),
        ]),
        el('span', { class: 'tc-meta' }, [
          el('span', { class: 'tc-name', text: t.name }),
          el('span', { class: 'tc-mood', text: t.mood }),
        ]),
        el('span', { class: 'tc-check', text: '✓' }),
      ])),
    );

    $('#nt-themes').replaceChildren(
      ...Themes.list.map((t) => el('button', {
        class: 'nt-theme-chip',
        'data-theme': t.id,
        'data-testid': `nt-theme-${t.id}`,
        title: t.name,
        'aria-label': `${t.name} theme`,
        style: `--chip-bg:${t.bg};--chip-accent:${t.accent}`,
        text: t.glyph,
        onclick: (e) => chooseTheme(t.id, { x: e.clientX, y: e.clientY }),
      })),
    );
  }

  /* ------------------------------------------------------------ drawer + settings */
  /* Wallpapers are per theme: a photo you pick sits behind that theme's glass and effects. */
  function applyWallpaper(themeId) {
    const data = store.get(`wall:${themeId}`, null);
    const backdrop = $('#backdrop');
    backdrop.style.backgroundImage = data ? `linear-gradient(rgba(0,0,0,0.12), rgba(0,0,0,0.28)), url("${data}")` : '';
    backdrop.style.backgroundSize = data ? 'cover' : '';
    backdrop.style.backgroundPosition = data ? 'center' : '';
    document.body.classList.toggle('has-wallpaper', !!data);
  }

  function loadWallpaper(file) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        const scale = Math.min(1, 2560 / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * scale);
        c.height = Math.round(img.height * scale);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        resolve(c.toDataURL('image/jpeg', 0.84));
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Not an image')); };
      img.src = url;
    });
  }

  function openSettings(focusId) {
    openDrawer('settings');
    if (focusId) setTimeout(() => { const f = document.getElementById(focusId); if (f) f.focus(); }, 300);
  }

  function openDrawer(pane = 'themes') {
    $('#drawer').classList.add('open');
    $('#drawer').setAttribute('aria-hidden', 'false');
    // The Home pane edits the new tab live, so the page stays undimmed and usable beside it.
    $('#scrim').hidden = pane === 'home';
    $$('.drawer-head .seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.pane === pane);
      b.setAttribute('aria-selected', String(b.dataset.pane === pane));
    });
    $$('.drawer-pane').forEach((p) => { p.hidden = p.dataset.pane !== pane; });
    if (pane === 'accounts') renderAccounts(); // profiles and autofill choices may have changed since
    Home.setEditing(pane === 'home');
  }
  function closeDrawer() {
    $('#drawer').classList.remove('open');
    $('#drawer').setAttribute('aria-hidden', 'true');
    $('#scrim').hidden = true;
    Home.setEditing(false);
  }
  const customizeHome = () => openDrawer('home');
  const drawerOpen = () => $('#drawer').classList.contains('open');

  function applyFxPlacement() {
    document.body.classList.toggle('fx-over', settings.effects && settings.overPages);
  }

  /* One place that applies a setting from the full settings page: save it, then do whatever it changes. */
  function applySetting(key, value) {
    if (!(key in DEFAULT_SETTINGS)) return;
    settings[key] = value;
    saveSettings();
    switch (key) {
      case 'name': tickClock(); break;
      case 'auto':
        applyTheme(effectiveThemeId());
        toast(value === 'off' ? 'Automatic theme off' : `Now following ${{ season: 'the seasons', daytime: 'the time of day', weather: 'the weather outside' }[value]}`);
        break;
      case 'city': Dashboard.render(); Dashboard.refreshWeather(true); break;
      case 'effects':
      case 'intensity': Effects.set(currentTheme.effect.type, { enabled: settings.effects, intensity: settings.intensity }); applyFxPlacement(); break;
      case 'overPages': applyFxPlacement(); break;
      case 'bookmarksBar': renderBookmarks(); break;
      case 'dashboard': Dashboard.render(); Home.renderPane(); break;
      case 'readerSize':
      case 'readerFont':
      case 'readerTone': Reader.restyle(); break;
      case 'translateTo': Translate.paint(); break;
      case 'engine': $('#nt-engine').textContent = (ENGINES[settings.engine] || ENGINES.duckduckgo).name; break;
      default: break;
    }
    syncDrawerSettings();
  }

  function resetSettings() {
    const keep = ['theme', 'home', ...Object.keys(window.AuraStyle.DEFAULTS)]; // look-and-feel choices made in their own panes stay
    Object.keys(DEFAULT_SETTINGS).filter((k) => !keep.includes(k)).forEach((k) => {
      const d = DEFAULT_SETTINGS[k];
      settings[k] = d && typeof d === 'object' ? JSON.parse(JSON.stringify(d)) : d;
    });
    saveSettings();
    refreshAll();
  }

  function refreshAll() {
    applyTheme(effectiveThemeId());
    applyFxPlacement();
    renderBookmarks();
    Dashboard.render();
    tickClock();
    syncDrawerSettings();
  }

  /* ------------------------------------------------------------ sync */
  const SYNCED_SETTINGS = ['theme', 'auto', 'effects', 'intensity', 'overPages', 'engine', 'bookmarksBar', 'dashboard', 'name', 'city',
    'startup', 'startupPages', 'defaultZoom', 'suggestHistory', 'sleepTabs', 'sleepAfter', 'sleepNever', 'translateTo', 'translateOffer',
    'readerSize', 'readerFont', 'readerTone'];
  const syncCollect = () => JSON.parse(JSON.stringify({
    bookmarks,
    quickLinks,
    settings: Object.fromEntries(SYNCED_SETTINGS.map((k) => [k, settings[k]])),
    zooms,
  }));
  function syncApply(data) {
    const now = syncCollect();
    const differs = (k) => JSON.stringify(now[k]) !== JSON.stringify(data[k]);
    if (differs('bookmarks')) { bookmarks = data.bookmarks; saveBookmarks(); renderBookmarks(); updateChrome(); }
    if (differs('quickLinks')) { quickLinks = data.quickLinks; saveLinks(); renderQuickLinks(); }
    if (differs('zooms')) { zooms = Zoom.clean(data.zooms); store.set('zooms', zooms); tabs.forEach(applyZoom); updateChrome(); }
    let changed = false;
    SYNCED_SETTINGS.forEach((k) => {
      const v = data.settings[k];
      if (v === undefined || v === settings[k] || typeof v !== typeof DEFAULT_SETTINGS[k]) return;
      if (k === 'theme' && !window.AuraThemes.byId[v]) return;
      settings[k] = v;
      changed = true;
    });
    if (changed) { saveSettings(); refreshAll(); }
  }

  /** Clear browsing data for this profile: any of history, cookies (signs you out) and cache. */
  async function clearData(what) {
    if (what.includes('history')) { history = []; store.set('history', []); zooms = {}; store.set('zooms', zooms); }
    if (what.includes('cookies') || what.includes('cache')) await bridge.clearBrowsingData(Profiles.partition, what.filter((w) => w !== 'history'));
  }

  let syncDrawerSettings = () => {};
  const openSettingsPage = (section) => SettingsPage.open(section);

  function wireSettings() {
    const engineSel = $('#set-engine');
    engineSel.replaceChildren(...Object.entries(ENGINES).map(([k, v]) => el('option', { value: k, text: v.name })));

    const sync = () => {
      $('#set-name').value = settings.name;
      $('#set-auto').value = settings.auto;
      engineSel.value = settings.engine;
      $('#set-effects').checked = settings.effects;
      $('#set-intensity').value = String(settings.intensity);
      $('#set-intensity').disabled = !settings.effects;
      $('#intensity-val').textContent = `${Math.round(settings.intensity * 100)}%`;
      $('#set-overpages').checked = settings.overPages;
      $('#set-bookmarks').checked = settings.bookmarksBar;
      $('#set-dashboard').checked = settings.dashboard;
      $('#set-city').value = settings.city;
      $('#nt-engine').textContent = (ENGINES[settings.engine] || ENGINES.duckduckgo).name;
    };
    sync();
    syncDrawerSettings = sync;

    $('#set-name').addEventListener('input', (e) => { settings.name = e.target.value.trim(); saveSettings(); tickClock(); });
    $('#set-auto').addEventListener('change', (e) => {
      settings.auto = e.target.value;
      saveSettings();
      applyTheme(effectiveThemeId());
      const label = { season: 'the seasons', daytime: 'the time of day', weather: 'the weather outside' }[settings.auto];
      toast(settings.auto === 'off' ? 'Automatic theme off' : `Now following ${label}`);
      if (settings.auto === 'weather' && !settings.city) openSettings('set-city');
    });
    engineSel.addEventListener('change', (e) => { settings.engine = e.target.value; saveSettings(); sync(); });
    $('#set-effects').addEventListener('change', (e) => {
      settings.effects = e.target.checked;
      saveSettings();
      sync();
      Effects.set(currentTheme.effect.type, { enabled: settings.effects, intensity: settings.intensity });
      applyFxPlacement();
    });
    $('#set-intensity').addEventListener('input', (e) => {
      settings.intensity = Number(e.target.value);
      saveSettings();
      sync();
      Effects.set(currentTheme.effect.type, { enabled: settings.effects, intensity: settings.intensity });
    });
    $('#set-overpages').addEventListener('change', (e) => { settings.overPages = e.target.checked; saveSettings(); applyFxPlacement(); });
    $('#set-bookmarks').addEventListener('change', (e) => { settings.bookmarksBar = e.target.checked; saveSettings(); renderBookmarks(); });
    $('#set-dashboard').addEventListener('change', (e) => { settings.dashboard = e.target.checked; saveSettings(); Dashboard.render(); Home.renderPane(); });
    $('#set-city').addEventListener('change', (e) => {
      settings.city = e.target.value.trim();
      saveSettings();
      Dashboard.render();
      Dashboard.refreshWeather(true);
    });
    $('#set-wallpaper').addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!file) return;
      try {
        store.set(`wall:${currentTheme.id}`, await loadWallpaper(file));
        applyWallpaper(currentTheme.id);
        toast(`Wallpaper set for ${currentTheme.name}`);
      } catch (err) {
        toast(err.message || 'Could not use that image');
      }
    });
    $('#set-wallpaper-clear').addEventListener('click', () => {
      localStorage.removeItem(`${Profiles.storePrefix}wall:${currentTheme.id}`);
      applyWallpaper(currentTheme.id);
      toast('Wallpaper removed');
    });
    $('#set-clear').addEventListener('click', async () => {
      history = [];
      store.set('history', []);
      await bridge.clearBrowsingData(Profiles.partition);
      toast('History, cookies and cache cleared');
    });

    $('#set-all').addEventListener('click', () => { closeDrawer(); openSettingsPage(); });
    $$('.drawer-head .seg-btn').forEach((b) => b.addEventListener('click', () => openDrawer(b.dataset.pane)));
    $('#drawer-close').addEventListener('click', closeDrawer);
    $('#scrim').addEventListener('click', closeDrawer);
  }

  /* ------------------------------------------------------------ downloads taking over a tab */
  // Typing a file's address in a new tab starts a download and leaves nothing to show: close that empty tab, like Chrome.
  function downloadStarted(d) {
    const tab = tabs.find((t) => {
      try { return t.view && d.sourceId && t.view.getWebContentsId() === d.sourceId; } catch { return false; }
    });
    if (!tab || tab.committed || tab.url === NEWTAB) return; // a page that was showing stays; only an empty one goes
    closeTab(tab.id);
    closedTabs.pop(); // an empty tab is not worth "reopen closed tab"
  }

  /* ------------------------------------------------------------ site permission prompts */
  // A website asked for notifications, location, camera or microphone and has no saved Allow/Block yet.
  const PERM_WORDS = { notifications: 'show notifications', location: 'know your location', camera: 'use your camera', microphone: 'use your microphone' };
  const permQueue = [];
  let permCurrent = null;
  function showNextPermission() {
    const bar = $('#perm-bar');
    permCurrent = permQueue.shift() || null;
    bar.hidden = !permCurrent;
    if (!permCurrent) return;
    const what = permCurrent.kinds.map((k) => PERM_WORDS[k] || k).join(' and ');
    $('#perm-text').textContent = `${hostOf(permCurrent.origin) || permCurrent.origin} wants to ${what}`;
    bar.dataset.origin = permCurrent.origin;
  }
  function answerPermission(decision) {
    if (!permCurrent) return;
    bridge.sites.answer(permCurrent.id, decision);
    showNextPermission();
  }
  function wirePermissions() {
    if (!bridge.sites) return;
    bridge.sites.onAsk((q) => {
      if (!q || typeof q.id !== 'number' || !Array.isArray(q.kinds) || typeof q.origin !== 'string') return;
      permQueue.push(q);
      if (!permCurrent) showNextPermission();
    });
    $('#perm-allow').addEventListener('click', () => answerPermission('allow'));
    $('#perm-block').addEventListener('click', () => answerPermission('block'));
    $('#perm-dismiss').addEventListener('click', () => answerPermission('dismiss'));
  }

  /* ------------------------------------------------------------ find + zoom */
  function openFind() {
    const tab = activeTab();
    if (!tab || !tab.view) return;
    $('#findbar').hidden = false;
    $('#find-input').focus();
    $('#find-input').select();
  }
  function closeFind() {
    const bar = $('#findbar');
    if (bar.hidden) return;
    bar.hidden = true;
    const tab = activeTab();
    if (tab && tab.view && tab.ready) tab.view.stopFindInPage('clearSelection');
    $('#find-count').textContent = '0/0';
  }
  function findStep(forward, fresh = false) {
    const tab = activeTab();
    const text = $('#find-input').value;
    if (!tab || !tab.view || !tab.ready) return;
    if (!text) { tab.view.stopFindInPage('clearSelection'); $('#find-count').textContent = '0/0'; return; }
    tab.view.findInPage(text, { forward, findNext: !fresh });
  }
  function findText(text) {
    openFind();
    $('#find-input').value = text;
    findStep(true, true);
  }
  function wireFind() {
    $('#find-input').addEventListener('input', () => findStep(true, true));
    $('#find-input').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); findStep(!e.shiftKey); }
      if (e.key === 'Escape') closeFind();
    });
    $('#find-next').addEventListener('click', () => findStep(true));
    $('#find-prev').addEventListener('click', () => findStep(false));
    $('#find-close').addEventListener('click', closeFind);
  }

  function zoom(dir) {
    const tab = activeTab();
    if (!tab || !tab.view || !tab.ready) return;
    if (dir === 0) tab.zoom = defaultZoom();
    else {
      const i = ZOOM_STEPS.findIndex((z) => z >= tab.zoom - 0.001);
      tab.zoom = ZOOM_STEPS[Math.max(0, Math.min(ZOOM_STEPS.length - 1, i + dir))];
    }
    tab.view.setZoomFactor(tab.zoom);
    zooms = Zoom.remember(zooms, tab.url, tab.zoom, defaultZoom());
    store.set('zooms', zooms);
    // Other tabs showing the same site follow along.
    const site = Zoom.siteOf(tab.url);
    if (site) tabs.forEach((t) => { if (t !== tab && Zoom.siteOf(t.url) === site) { t.zoom = tab.zoom; if (t.view && t.ready) t.view.setZoomFactor(t.zoom); } });
    updateChrome();
  }

  /* ------------------------------------------------------------ commands + keys */
  function runCommand(cmd) {
    const tab = activeTab();
    switch (cmd) {
      case 'new-tab': createTab(NEWTAB); break;
      case 'close-tab': if (tab) closeTab(tab.id); break;
      case 'reopen-tab': reopenClosedTab(); break;
      case 'focus-address': $('#address').focus(); break;
      case 'reload':
        if (tab && tab.view && tab.ready) { tab.error = null; tab.view.reload(); }
        break;
      case 'stop': if (tab && tab.view && tab.ready) tab.view.stop(); break;
      case 'back': if (tab && tab.view && tab.ready && tab.view.canGoBack()) tab.view.goBack(); break;
      case 'forward': if (tab && tab.view && tab.ready && tab.view.canGoForward()) tab.view.goForward(); break;
      case 'find': openFind(); break;
      case 'bookmark': toggleBookmark(); break;
      case 'next-tab': cycleTab(1); break;
      case 'prev-tab': cycleTab(-1); break;
      case 'passwords': Passwords.isOpen() ? Passwords.close() : Passwords.open(); break;
      case 'settings': SettingsPage.isOpen() ? SettingsPage.close() : openSettingsPage(); break;
      case 'themes': drawerOpen() ? closeDrawer() : openDrawer('themes'); break;
      case 'customize-home': customizeHome(); break;
      case 'palette': closeDrawer(); Palette.toggle(); break;
      case 'zen': Style.toggleZen(); break;
      case 'assistant': Assistant.toggle(); break;
      case 'talk': Voice.talk(); break;
      case 'zoom-in': zoom(1); break;
      case 'zoom-out': zoom(-1); break;
      case 'zoom-reset': zoom(0); break;
      case 'fullscreen': bridge.toggleFullscreen(); break;
      case 'reader': Reader.open(); break;
      case 'private-window': if (bridge.newPrivateWindow) bridge.newPrivateWindow(); break;
      case 'split': enterSplit(); break;
      case 'escape':
        if (Palette.isOpen()) Palette.close();
        else if (Reader.isOpen()) Reader.close();
        else if (drawerOpen()) closeDrawer();
        else if (!$('#findbar').hidden) closeFind();
        else if (tab && tab.loading && tab.view && tab.ready) tab.view.stop();
        break;
      default: {
        const m = /^tab-(\d)$/.exec(cmd);
        if (m) {
          const n = Number(m[1]);
          const target = n === 9 ? tabs[tabs.length - 1] : tabs[n - 1];
          if (target) activateTab(target.id);
        }
      }
    }
  }

  function keyToCommand(e) {
    const ctrl = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if (ctrl && e.shiftKey && !e.altKey && k === 'n') return 'private-window';
    if (ctrl && e.shiftKey && !e.altKey && k === 'l') return 'passwords';
    if (ctrl && e.altKey && !e.shiftKey && e.code === 'KeyR') return 'reader';
    if (ctrl && e.altKey && !e.shiftKey && e.code === 'KeyS') return 'split';
    if (ctrl && e.shiftKey && k === 't') return 'reopen-tab';
    if (ctrl && e.shiftKey && k === 'k') return 'themes';
    if (ctrl && !e.shiftKey && k === ',') return 'settings';
    if (ctrl && e.shiftKey && k === 'z') return 'zen';
    if (ctrl && !e.shiftKey && k === 'k') return 'palette';
    if (ctrl && !e.shiftKey && k === 'j') return 'assistant';
    if (ctrl && e.shiftKey && e.key === ' ') return 'talk';
    if (ctrl && e.key === 'Tab') return e.shiftKey ? 'prev-tab' : 'next-tab';
    if (ctrl && !e.shiftKey && !e.altKey) {
      if (k === 't') return 'new-tab';
      if (k === 'w') return 'close-tab';
      if (k === 'l') return 'focus-address';
      if (k === 'r') return 'reload';
      if (k === 'f') return 'find';
      if (k === 'd') return 'bookmark';
      if (k === '=' || k === '+') return 'zoom-in';
      if (k === '-') return 'zoom-out';
      if (k === '0') return 'zoom-reset';
      if (/^[1-9]$/.test(k)) return `tab-${k}`;
    }
    if (e.altKey && e.key === 'ArrowLeft') return 'back';
    if (e.altKey && e.key === 'ArrowRight') return 'forward';
    if (e.key === 'F5') return 'reload';
    if (e.key === 'F11') return 'fullscreen';
    if (e.key === 'Escape') return 'escape';
    return null;
  }

  function wireKeys() {
    document.addEventListener('keydown', (e) => {
      const cmd = keyToCommand(e);
      if (!cmd) return;
      // Let text fields keep their own Escape handling.
      if (cmd === 'escape' && (e.target.id === 'address' || e.target.id === 'find-input')) return;
      e.preventDefault();
      runCommand(cmd);
    });
    bridge.onCommand(runCommand);
    bridge.onOpenTab((url) => createTab(url));
    // Split view: the pane that gets the keyboard focus becomes the active tab.
    bridge.onViewFocus((wcId) => {
      const t = tabs.find((x) => { try { return x.view && x.ready && x.view.getWebContentsId() === wcId; } catch { return false; } });
      if (t) activatePaneFor(t.id);
    });
  }

  /* ------------------------------------------------------------ toolbar + window */
  function wireToolbar() {
    $('#btn-new-tab').addEventListener('click', () => createTab(NEWTAB));
    $('#btn-back').addEventListener('click', () => runCommand('back'));
    $('#btn-forward').addEventListener('click', () => runCommand('forward'));
    $('#btn-reload').addEventListener('click', () => {
      const tab = activeTab();
      runCommand(tab && tab.loading ? 'stop' : 'reload');
    });
    $('#btn-home').addEventListener('click', () => navigate(NEWTAB));
    $('#btn-bookmark').addEventListener('click', toggleBookmark);
    $('#btn-reader').addEventListener('click', () => Reader.open());
    $('#btn-translate').addEventListener('click', () => { const t = activeTab(); if (t && !(t.tr && t.tr.state === 'working')) Translate.run(t, settings.translateTo); });
    $('#btn-themes').addEventListener('click', () => runCommand('themes'));
    $('#btn-settings').addEventListener('click', () => (drawerOpen() ? closeDrawer() : openDrawer('settings')));
    $('#err-retry').addEventListener('click', () => {
      const tab = activeTab();
      if (!tab || !tab.view) return;
      tab.error = null;
      updateChrome();
      tab.view.loadURL(tab.url).catch(() => {});
    });

    $('#win-min').addEventListener('click', () => bridge.minimize());
    $('#win-max').addEventListener('click', () => bridge.toggleMaximize());
    $('#win-close').addEventListener('click', () => bridge.close());
    bridge.onWindowState(({ maximized }) => {
      $('#win-max').innerHTML = maximized ? Icons.restore : Icons.maximize;
      $('#win-max').setAttribute('aria-label', maximized ? 'Restore' : 'Maximise');
    });
    new ResizeObserver(fitTabs).observe($('#tabbar'));
  }

  /* ------------------------------------------------------------ boot */
  /** Reopen the last session. A window opened for a link (e.g. a new account's sign-in page) starts on that link. */
  function restoreSession(initial) {
    const session = store.get('session', null);
    const urls = session && Array.isArray(session.urls) ? session.urls.filter((u) => typeof u === 'string') : [];
    const startup = ['restore', 'newtab', 'pages'].includes(settings.startup) ? settings.startup : 'restore';
    const pages = startup === 'pages'
      ? String(settings.startupPages || '').split('\n').map((l) => l.trim()).filter(Boolean).map((l) => ({ l, u: toUrl(l) })).filter(({ l, u }) => u && /^https?:/i.test(u) && u !== searchUrl(l)).map(({ u }) => u).slice(0, 12)
      : [];
    if (startup === 'restore' && urls.some((u) => u !== NEWTAB)) {
      urls.forEach((u) => createTab(u, { activate: false }));
      const idx = Math.max(0, Math.min(tabs.length - 1, session.active | 0));
      const target = tabs[idx];
      groups = Groups.sanitizeGroups(session.groups);
      const saved = Array.isArray(session.tabGroups) ? session.tabGroups : [];
      tabs.forEach((t, i) => { t.groupId = groupById(saved[i]) ? saved[i] : null; });
      pruneGroups();
      regroup();
      activateTab(target.id);
      if (initial) createTab(initial);
    } else if (pages.length) {
      pages.forEach((u, i) => createTab(u, { activate: i === 0 }));
      if (initial) createTab(initial);
    } else createTab(initial || NEWTAB);
  }

  /* ------------------------------------------------------------ accounts & profiles */
  function renderProfileButton() {
    const btn = $('#btn-profile');
    const me = Profiles.current();
    btn.replaceChildren(Profiles.avatar(me, 26));
    btn.title = me.email ? `${me.name} — ${me.email}` : `${me.name} (profile)`;
    btn.onclick = () => (drawerOpen() ? closeDrawer() : openDrawer('accounts'));
    document.title = 'Harx';
  }

  function switchProfileHere(id) {
    location.href = `index.html?profile=${encodeURIComponent(id)}`;
  }

  function openProfileWindow(id, url) {
    if (bridge.newWindow) bridge.newWindow(id, url || undefined);
    else switchProfileHere(id);
  }

  let addingProvider = null;
  function renderAccounts() {
    const pane = $('#pane-accounts');
    const me = Profiles.current();
    const P = Profiles.PROVIDERS;

    const nameInput = el('input', { type: 'text', value: me.name, maxlength: '32', 'data-testid': 'profile-name', 'aria-label': 'Profile name' });
    nameInput.addEventListener('change', () => {
      Profiles.update(me.id, { name: nameInput.value.trim() || me.name });
      if (me.id === 'default' || !settings.name) { settings.name = nameInput.value.trim(); saveSettings(); tickClock(); }
      renderProfileButton();
      renderAccounts();
    });
    const hero = el('div', { class: 'acct-hero' }, [
      Profiles.avatar(me, 52),
      el('div', { class: 'acct-hero-text' }, [
        nameInput,
        el('span', { class: 'acct-email', text: me.email || 'No account linked to this profile yet' }),
        el('span', { class: 'acct-note', text: 'This window · its logins, bookmarks and theme are its own' }),
      ]),
    ]);

    const rows = Profiles.list().filter((p) => p.id !== me.id).map((p) => el('li', { 'data-testid': `profile-row-${p.id}` }, [
      Profiles.avatar(p, 32),
      el('div', { class: 'acct-row-text' }, [el('b', { text: p.name }), el('span', { text: p.email || (P[p.provider] ? P[p.provider].name : 'Profile') })]),
      el('button', { class: 'chip-btn', text: 'Open', title: 'Open in a new window', 'data-testid': `profile-open-${p.id}`, onclick: () => openProfileWindow(p.id) }),
      el('button', { class: 'chip-btn ghost', text: 'Switch', title: 'Switch this window to this profile', onclick: () => switchProfileHere(p.id) }),
      p.id === 'default' ? null : el('button', {
        class: 'chip-btn danger', text: '×', title: 'Remove this profile and its data from this computer', 'aria-label': `Remove ${p.name}`,
        onclick: async (e) => {
          const b = e.currentTarget;
          if (b.dataset.confirm !== '1') { b.dataset.confirm = '1'; b.textContent = 'Remove?'; return; }
          if (Profiles.remove(p.id)) {
            await bridge.clearBrowsingData(Profiles.partitionFor(p.id));
            toast(`${p.name} removed from this computer`);
            renderAccounts();
          }
        },
      }),
    ]));

    const tiles = el('div', { class: 'provider-grid', 'data-testid': 'provider-grid' }, Object.entries(P).map(([id, p]) => el('button', {
      class: `provider-tile${addingProvider === id ? ' active' : ''}`,
      style: `--tint:${p.tint}`,
      'data-testid': `provider-${id}`,
      onclick: () => { addingProvider = addingProvider === id ? null : id; renderAccounts(); },
    }, [el('span', { class: 'provider-mark', text: p.mark }), el('span', { text: p.name })])));

    let form = null;
    if (addingProvider) {
      const prov = P[addingProvider];
      const email = el('input', { type: 'email', placeholder: addingProvider === 'other' ? 'you@yourdomain.com' : `you@${prov.domains[0]}`, 'data-testid': 'account-email', 'aria-label': 'Email address' });
      const name = el('input', { type: 'text', placeholder: 'Name for this profile (optional)', maxlength: '32', 'data-testid': 'account-name', 'aria-label': 'Profile name' });
      const webmail = addingProvider === 'other' ? el('input', { type: 'url', placeholder: 'Webmail address, e.g. mail.yourdomain.com (optional)', 'data-testid': 'account-webmail', 'aria-label': 'Webmail address' }) : null;
      const separate = el('input', { type: 'checkbox', class: 'switch', checked: true, 'data-testid': 'account-separate', id: 'account-separate' });
      const msg = el('p', { class: 'acct-msg', 'data-testid': 'account-msg', role: 'alert' });
      email.addEventListener('input', () => {
        const guess = Profiles.detectProvider(email.value);
        msg.textContent = guess && guess !== addingProvider ? `That looks like a ${P[guess].name} address.` : '';
      });
      const submit = () => {
        const address = email.value.trim();
        if (!Profiles.validEmail(address)) { msg.textContent = 'Enter a valid email address, like name@example.com'; email.focus(); return; }
        let signIn = prov.signIn(address);
        if (webmail && webmail.value.trim()) signIn = toUrl(webmail.value.trim());
        if (separate.checked) {
          const p = Profiles.create({ name: name.value, email: address, provider: addingProvider, theme: currentTheme.id });
          addingProvider = null;
          renderAccounts();
          openProfileWindow(p.id, signIn);
          toast(`${p.name} added — sign in in the new window`);
        } else {
          if (!me.email) Profiles.update(me.id, { email: address, provider: addingProvider });
          addingProvider = null;
          renderProfileButton();
          renderAccounts();
          closeDrawer();
          if (signIn) createTab(signIn);
          toast(signIn ? `Sign in to ${prov.name} in this tab` : 'Account saved to this profile');
        }
      };
      email.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
      form = el('div', { class: 'acct-form', 'data-testid': 'account-form' }, [
        email, name, webmail,
        el('div', { class: 'field row' }, [el('label', { for: 'account-separate', html: 'Separate profile <span class="hint">own logins, bookmarks &amp; theme, in its own window</span>' }), separate]),
        msg,
        el('button', { class: 'pill-btn', text: `Add ${prov.name} account`, 'data-testid': 'account-submit', onclick: submit }),
        el('p', { class: 'acct-privacy', text: 'You sign in on the provider’s own page. Harx never sees or stores your password; the address stays on this computer.' }),
      ]);
    }

    pane.replaceChildren(...[
      hero,
      rows.length ? el('h4', { class: 'pane-h', text: 'Other profiles' }) : null,
      rows.length ? el('ul', { class: 'acct-list', 'data-testid': 'profile-list' }, rows) : null,
      el('h4', { class: 'pane-h', text: 'Add an account' }),
      el('p', { class: 'pane-lead', text: 'Google, Microsoft, Apple, Yahoo, Proton, Zoho or any email. Keep each one in its own profile to stay signed in to several at once.' }),
      tiles,
      form,
      el('h4', { class: 'pane-h', text: 'Email autofill' }),
      el('p', { class: 'pane-lead', text: 'When a site asks for your email, Harx offers the addresses above in a bar over the page. Nothing is filled until you say so.' }),
      Autofill.renderSettings(),
    ].filter(Boolean));
  }

  /* ------------------------------------------------------------ command palette */
  function paletteItems(q) {
    const items = [];
    const action = (title, hint, run, keywords = '', weight = 6) => items.push({ kind: 'Action', title, hint, run, keywords, weight });
    action('New tab', 'Ctrl T', () => createTab(NEWTAB), 'open', 8);
    action('Reopen closed tab', 'Ctrl Shift T', reopenClosedTab, 'undo restore');
    action(settings.zen ? 'Leave Zen mode' : 'Zen mode', 'Ctrl Shift Z', () => Style.toggleZen(), 'focus hide toolbar distraction');
    action(settings.layout === 'vertical' ? 'Tabs on top' : 'Vertical tabs', 'Layout', () => Style.setLayout(settings.layout === 'vertical' ? 'top' : 'vertical'), 'sidebar layout');
    action('Theme gallery', 'Ctrl Shift K', () => openDrawer('themes'), 'themes look');
    action('Style studio', 'Layout, corners, accent, sound', () => openDrawer('style'), 'customize appearance');
    action('Customize home', 'Widgets, their look and order', customizeHome, 'new tab home screen widgets dashboard edit layout');
    action('Add an account', 'Google, Microsoft, any email', () => { openDrawer('accounts'); }, 'sign in login gmail outlook profile');
    if (bridge.vault) action('Passwords', 'Ctrl Shift L', () => Passwords.open(), 'password manager vault login sign in credentials');
    action('Settings', 'Ctrl ,', () => openSettingsPage(), 'preferences options privacy startup search engine');
    action('Privacy & security settings', '', () => openSettingsPage('privacy'), 'trackers https cookies clear data');
    action('Quick settings', '', () => openDrawer('settings'), 'preferences options');
    if (bridge.downloads) action('Downloads', '', () => Downloads.show(true), 'files download manager folder progress');
    action('Put other tabs to sleep', '', sleepOthersWithToast, 'memory saver free ram performance sleeping tabs discard');
    action('Bookmark this page', 'Ctrl D', toggleBookmark, 'favorite star');
    if (tab0()) {
      action('Group this tab', '', () => { const g = groupTab(activeId); const chip = g && chipNodes.get(g.id); if (chip) { const r = chip.getBoundingClientRect(); openGroupMenu(g.id, r.left, r.bottom + 4); } }, 'tab group new organise colour name');
      if (tab0().groupId != null) action('Remove tab from group', '', () => removeFromGroup(activeId), 'ungroup tab group');
    }
    if (groups.length) {
      const folded = groups.some((g) => !g.collapsed);
      action(folded ? 'Fold all tab groups' : 'Open all tab groups', '', () => groups.forEach((g) => setGroup(g.id, { collapsed: folded })), 'collapse expand tab groups');
    }
    if (bridge.newPrivateWindow) action('New private window', 'Ctrl Shift N', () => bridge.newPrivateWindow(), 'incognito private browsing no history trace');
    if (bridge.translate && tab0() && /^https?:/i.test(tab0().url || '')) {
      action('Translate this page', '', () => Translate.run(activeTab(), settings.translateTo), 'language translation translate foreign hindi spanish french german');
      if (tab0().tr && tab0().tr.translated) action('Show original language', '', () => Translate.original(activeTab()), 'translate undo untranslate original');
    }
    action(splitShowing() ? 'Leave split view' : 'Split view', 'Ctrl Alt S', () => enterSplit(), 'side by side two pages tabs compare');
    action(Reader.isOpen() ? 'Leave Reader view' : 'Reader view', 'Ctrl Alt R', () => Reader.open(), 'article reading clean distraction-free text simple');
    action('Ask Harx', 'Ctrl J', () => Assistant.open(true), 'ai assistant chat brain help summarise question', 7);
    action('Talk to Harx', 'Ctrl Shift Space', () => Voice.talk(), 'voice speak microphone mic hey aura', 6);
    tabs.forEach((t) => items.push({ kind: 'Tab', title: t.title, hint: t.url === NEWTAB ? '' : hostOf(t.url), run: () => activateTab(t.id), weight: t.url === NEWTAB ? 1 : 10, keywords: t.url }));
    Themes.list.forEach((t) => items.push({ kind: 'Theme', title: t.name, hint: t.mood, run: () => chooseTheme(t.id, null), weight: 2, keywords: 'theme' }));
    Profiles.list().filter((p) => p.id !== Profiles.currentId).forEach((p) => items.push({ kind: 'Profile', title: p.name, hint: p.email, run: () => openProfileWindow(p.id), weight: 3, keywords: `profile account ${p.email}` }));
    if (q) {
      if (bridge.translate && /transl|lang/i.test(q)) Translate.LANGS.forEach(([c, n]) => items.push({ kind: 'Action', title: `Translate page to ${n}`, hint: '', run: () => Translate.run(activeTab(), c), weight: 3, keywords: `translate language ${n}` }));
      tabs.filter((t) => t.id !== activeId && t.url !== NEWTAB).forEach((t) => items.push({ kind: 'Action', title: `Split with ${t.title}`, hint: hostOf(t.url), run: () => enterSplit(t.id), weight: 4, keywords: `split view side by side ${t.url}` }));
      bookmarks.forEach((b) => items.push({ kind: 'Bookmark', title: b.title, hint: hostOf(b.url), run: () => navigate(b.url), weight: 5, keywords: b.url }));
      history.slice(0, 120).forEach((h) => items.push({ kind: 'History', title: h.title || hostOf(h.url), hint: hostOf(h.url), run: () => navigate(h.url), weight: 1, keywords: h.url }));
    }
    return items;
  }

  function boot() {
    if (bridge.platform === 'darwin') document.body.classList.add('mac');
    paintIcons();
    wireSplit();
    wireGroups();
    if (Profiles.isPrivate) makePrivate();
    Effects.init($('#fx'));
    renderThemeGallery();
    Style.init({ settings, save: saveSettings, reapplyTheme: () => applyTheme(currentTheme.id), toast });
    Home.init({
      settings,
      save: saveSettings,
      colors: Style.ACCENTS,
      toast,
      isNewTab: () => { const t = activeTab(); return !!t && t.url === NEWTAB; },
      render: () => Dashboard.render(),
    });
    applyTheme(effectiveThemeId());
    applyFxPlacement();
    wireOmnibox();
    wireNewTab();
    wireSettings();
    wireFind();
    wireKeys();
    wireToolbar();
    renderBookmarks();
    renderQuickLinks();
    Palette.init(paletteItems, (q) => navigate(q));
    Autofill.init({
      store,
      toast,
      activeTab,
      // Every address saved in a profile on this computer, this window's own first.
      emails: () => [...new Set([Profiles.current().email, ...Profiles.list().map((p) => p.email)]
        .filter((e) => e && Profiles.validEmail(e)))],
      avatarFor: (email) => Profiles.avatar(Profiles.list().find((p) => p.email === email) || Profiles.current(), 26),
      busy: (tab) => Passwords.showing(tab),
    });
    Assistant.init({
      store,
      toast,
      NEWTAB,
      tabs: () => tabs,
      activeTab,
      createTab: (url) => createTab(url),
      navigate: (url, tab) => navigate(url, tab),
      closeTab,
      activateTab,
      runCommand,
      zoom,
      addBookmark,
      findText,
      chooseTheme: (id) => chooseTheme(id, null),
      setStyle: (patch) => Style.set(patch),
      settings: () => ({ ...settings }),
      theme: () => currentTheme && currentTheme.id,
      toUrl,
      searchUrl,
      hostOf,
    });
    wirePermissions();
    if (bridge.vault) {
      Passwords.init({
        bridge: bridge.vault,
        toast,
        activeTab,
        tabById: (wcId) => tabs.find((t) => { try { return !!t.view && t.view.getWebContentsId() === wcId; } catch { return false; } }),
        onBar: () => Autofill.hide(),
      });
    }
    if (bridge.translate) Translate.init({ settings, activeTab, toast, bridge: bridge.translate, openSetup: () => Assistant.open(true) });
    else $('#btn-translate').hidden = true;
    Reader.init({ settings, set: applySetting, activeTab, toast, hostOf, scheme: () => (currentTheme && currentTheme.scheme) || 'dark', onOpen: updateChrome, onClose: updateChrome });
    if (bridge.downloads) Downloads.init({ bridge: bridge.downloads, toast, icon: Icons.download, onStart: downloadStarted });
    else $('#btn-downloads').hidden = true;
    if (bridge.sync && !Profiles.isPrivate) {
      Sync.init({ bridge: bridge.sync, store, profile: Profiles.storePrefix, collect: syncCollect, apply: syncApply });
    }
    SettingsPage.init({
      sync: bridge.sync && !Profiles.isPrivate ? Sync : null,
      spell: bridge.spell || null,
      zoomSites: { count: () => Object.keys(zooms).length, forget: () => { zooms = {}; store.set('zooms', zooms); tabs.forEach(applyZoom); updateChrome(); } },
      openPasswords: bridge.vault ? () => { SettingsPage.close(); Passwords.open(); } : null,
      downloads: bridge.downloads || null,
      sites: bridge.sites || null,
      sleep: { stats: () => ({ sleeping: tabs.filter((t) => t.sleeping).length, slept: sleepStats.slept }), others: sleepOthersWithToast },
      settings,
      engines: ENGINES,
      platform: bridge.platform,
      privacy: bridge.privacy || null,
      update: applySetting,
      resetSettings,
      clearData,
      toast,
      openDrawer,
      openDefaultApps: () => bridge.openDefaultApps && bridge.openDefaultApps(),
      newPrivateWindow: () => bridge.newPrivateWindow && bridge.newPrivateWindow(),
    });
    renderProfileButton();
    renderAccounts();
    Dashboard.init({
      store,
      settings,
      navigate: (url) => navigate(url),
      openSettings,
      onAccentText: Style.onAccentText,
      customize: () => customizeHome(),
      onWeather: () => {
        if (settings.auto !== 'weather') return;
        const id = effectiveThemeId();
        if (!currentTheme || currentTheme.id !== id) {
          applyTheme(id);
          toast(`${Themes.byId[id].name} — matching the weather outside`);
        }
      },
    });
    setInterval(() => { sweepSleep(); }, 30000);
    tickClock();
    setInterval(() => {
      tickClock();
      if (settings.auto !== 'off') {
        const id = effectiveThemeId();
        if (!currentTheme || currentTheme.id !== id) applyTheme(id);
      }
    }, 1000);

    const initial = new URLSearchParams(location.search).get('url');
    // "Clear history and site data when Harx starts": done before any tab loads, once per profile per launch.
    const wipe = bridge.privacy ? bridge.privacy.startupClear(Profiles.currentId).catch(() => false) : Promise.resolve(false);
    wipe.then((clear) => (clear ? (store.set('session', null), clearData(['history', 'cookies', 'cache'])) : null)).catch(() => {}).then(() => restoreSession(initial));
  }

  // Small read-only surface for automated UI tests.
  window.__aura = {
    tabs: () => tabs.map((t) => ({ id: t.id, url: t.url, title: t.title, active: t.id === activeId, loading: t.loading, error: t.error, zoom: t.zoom, sleeping: !!t.sleeping, hasView: !!t.view, pane: paneOf(t.id), groupId: t.groupId })),
    theme: () => currentTheme && currentTheme.id,
    settings: () => ({ ...settings }),
    effect: () => Effects.type,
    profile: () => ({ ...Profiles.current(), partition: Profiles.partition }),
    toUrl,
    home: {
      widgets: () => Home.widgets().map((w) => ({ ...w })),
      sections: () => ({ ...settings.home.sections, widgets: !!settings.dashboard }),
      set: (id, patch) => Home.setWidget(id, patch),
      setSection: (id, on) => Home.setSection(id, on),
      editing: () => Home.editing(),
      normalize: (raw) => Home.normalize(raw),
    },
    sleep: { sweep: sweepSleep, others: sleepOthers, setLastActive: (id, ms) => { const t = tabs.find((x) => x.id === id); if (t) t.lastActive = ms; } },
    groups: {
      list: () => groups.map((g) => ({ ...g, tabs: tabs.filter((t) => t.groupId === g.id).map((t) => t.id) })),
      create: groupTab, add: addToGroup, remove: removeFromGroup, set: setGroup, toggle: toggleGroup, ungroup, close: closeGroup,
    },
    private: Profiles.isPrivate,
    split: { enter: enterSplit, exit: exitSplit, setRatio: setSplitRatio, state: () => (split ? { ...split, showing: splitShowing() } : null) },
    passwords: { open: () => Passwords.open(), close: () => Passwords.close(), isOpen: () => Passwords.isOpen() },
    translate: { run: (to) => Translate.run(activeTab(), to), original: () => Translate.original(activeTab()), state: () => Translate.state(activeTab()), stop: () => Translate.stop(activeTab()) },
    reader: { open: () => Reader.open(), close: () => Reader.close(), isOpen: () => Reader.isOpen() },
    settingsPage: { open: (section) => SettingsPage.open(section), isOpen: () => SettingsPage.isOpen() },
    assistant: { parseQuick: Assistant.parseQuick, ask: Assistant.ask, isOpen: Assistant.isOpen },
    voice: { heard: Voice.heard, state: Voice.state, transcribe: Voice.transcribe, utterance: Voice.utterance },
  };

  boot();
})();
