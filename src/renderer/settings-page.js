/* Harx settings page: one full-page place for every setting.
   Layout borrowed from Chrome (a left list of sections, a search box that filters every setting across all
   sections) and Safari (a privacy report, tracking protection explained in plain words, "what happens at start").
   Every row is declared once in ROWS; the sidebar, search and tests all read from that list. */
(function () {
  'use strict';

  const SECTIONS = [
    { id: 'you', title: 'You', icon: '◉' },
    { id: 'appearance', title: 'Appearance', icon: '◐' },
    { id: 'search', title: 'Search & address bar', icon: '⌕' },
    { id: 'startup', title: 'On startup', icon: '⏻' },
    { id: 'sync', title: 'Sync', icon: '⇅' },
    { id: 'privacy', title: 'Privacy & security', icon: '⛨' },
    { id: 'performance', title: 'Performance', icon: '⚡' },
    { id: 'downloads', title: 'Downloads', icon: '⭳' },
    { id: 'sites', title: 'Page & site settings', icon: '▤' },
    { id: 'default', title: 'Default browser', icon: '★' },
    { id: 'shortcuts', title: 'Keyboard shortcuts', icon: '⌘' },
    { id: 'about', title: 'About & reset', icon: 'ⓘ' },
  ];

  const AUTO_OPTIONS = [
    ['off', 'Off — keep my pick'],
    ['season', 'Follow the seasons'],
    ['daytime', 'Follow the time of day'],
    ['weather', 'Follow the weather outside'],
  ];
  const STARTUP_OPTIONS = [
    ['restore', 'Continue where I left off'],
    ['newtab', 'Open the New Tab page'],
    ['pages', 'Open specific pages'],
  ];
  const ZOOM_OPTIONS = [0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2].map((z) => [String(z), `${Math.round(z * 100)}%`]);
  const SHORTCUTS = [
    ['Ctrl T / W', 'New / close tab'], ['Ctrl Shift T', 'Reopen closed tab'], ['Ctrl L', 'Focus address bar'],
    ['Ctrl Tab', 'Next tab (Shift for previous)'], ['Ctrl 1–9', 'Jump to tab'], ['Ctrl F', 'Find in page'],
    ['Ctrl D', 'Bookmark page'], ['Ctrl + / − / 0', 'Zoom'], ['Ctrl K', 'Command palette'],
    ['Ctrl Shift L', 'Passwords'], ['Ctrl J', 'Ask Harx'], ['Ctrl ,', 'Settings'], ['Ctrl Shift K', 'Theme gallery'],
    ['Ctrl Shift Z', 'Zen mode'], ['Ctrl Alt R', 'Reader view'], ['Ctrl Shift N', 'New private window'], ['Ctrl Alt S', 'Split view'], ['F11', 'Full screen'],
  ];

  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'text') node.textContent = v;
      else if (k === 'class') node.className = v;
      else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v === true ? '' : v);
    }
    for (const c of [].concat(children)) if (c) node.append(c);
    return node;
  }

  let ctx = null;
  let root = null;
  let active = 'you';
  let query = '';
  let privacyState = { blockTrackers: true, httpsOnly: false, globalPrivacyControl: true, doNotTrack: false, notifications: 'allow', clearOnQuit: false, blocked: 0, upgraded: 0 };

  /* ----------------------------------------------------------------- rows */
  // type: toggle | select | text | textarea | button | info | custom
  function rows() {
    const s = ctx.settings;
    const set = (key, value) => ctx.update(key, value);
    const priv = (key, value) => setPrivacy({ [key]: value });
    return [
      // ---- You
      { id: 'name', section: 'you', type: 'text', label: 'Your name', hint: 'for the new-tab greeting', get: () => s.name, set: (v) => set('name', v.trim()), keywords: 'greeting profile' },
      { id: 'accounts', section: 'you', type: 'button', label: 'Accounts & profiles', hint: 'sign in with Google, Microsoft or any email; each profile keeps its own logins', button: 'Manage…', run: () => ctx.openDrawer('accounts'), keywords: 'google microsoft email autofill sign in login' },

      // ---- Appearance
      { id: 'themes', section: 'appearance', type: 'button', label: 'Theme', hint: 'every theme re-skins the whole browser', button: 'Open theme gallery', run: () => ctx.openDrawer('themes'), keywords: 'snow frost colour look dark light' },
      { id: 'auto', section: 'appearance', type: 'select', label: 'Automatic theme', options: AUTO_OPTIONS, get: () => s.auto, set: (v) => set('auto', v), keywords: 'season weather time of day' },
      { id: 'city', section: 'appearance', type: 'text', label: 'Weather city', hint: 'free via Open-Meteo, no account', placeholder: 'e.g. Pune', get: () => s.city, set: (v) => set('city', v.trim()), keywords: 'location' },
      { id: 'style', section: 'appearance', type: 'button', label: 'Style Studio', hint: 'tab layout, density, fonts and glass', button: 'Open Style', run: () => ctx.openDrawer('style'), keywords: 'vertical tabs layout font glass blur density' },
      { id: 'readerfont', section: 'appearance', type: 'select', label: 'Reader view font', hint: 'Ctrl+Alt+R on an article', options: [['serif', 'Serif'], ['sans', 'Sans-serif']], get: () => s.readerFont, set: (v) => set('readerFont', v), keywords: 'reading article typeface' },
      { id: 'readertone', section: 'appearance', type: 'select', label: 'Reader view colours', options: [['match', 'Match the theme'], ['light', 'Light'], ['sepia', 'Sepia'], ['dark', 'Dark']], get: () => s.readerTone, set: (v) => set('readerTone', v), keywords: 'reading article sepia night' },
      { id: 'readersize', section: 'appearance', type: 'select', label: 'Reader view text size', options: [16, 18, 19, 20, 22, 24, 28].map((n) => [String(n), `${n}px`]), get: () => String(s.readerSize), set: (v) => set('readerSize', Number(v)), keywords: 'reading article larger font' },
      { id: 'effects', section: 'appearance', type: 'toggle', label: 'Ambient effects', hint: 'snow, rain, aurora behind the glass', get: () => s.effects, set: (v) => set('effects', v), keywords: 'animation motion particles' },
      { id: 'overpages', section: 'appearance', type: 'toggle', label: 'Effects over web pages', get: () => s.overPages, set: (v) => set('overPages', v), keywords: 'snow on everything' },
      { id: 'bookmarksbar', section: 'appearance', type: 'toggle', label: 'Show bookmarks bar', get: () => s.bookmarksBar, set: (v) => set('bookmarksBar', v), keywords: 'favorites' },
      { id: 'dashboard', section: 'appearance', type: 'toggle', label: 'New-tab dashboard', hint: 'weather, focus, stats', get: () => s.dashboard, set: (v) => set('dashboard', v), keywords: 'widgets home new tab' },
      { id: 'customizehome', section: 'appearance', type: 'button', label: 'Customize home screen', hint: 'show, hide and restyle widgets', button: 'Customize…', run: () => ctx.openDrawer('home'), keywords: 'widgets new tab' },

      // ---- Search & address bar
      { id: 'engine', section: 'search', type: 'select', label: 'Search engine', hint: 'used when you type a search in the address bar', options: Object.entries(ctx.engines).map(([k, v]) => [k, v.name]), get: () => s.engine, set: (v) => set('engine', v), keywords: 'google duckduckgo bing brave startpage' },
      { id: 'suggest', section: 'search', type: 'toggle', label: 'Suggest from my history', hint: 'show matching pages you visited while you type', get: () => s.suggestHistory, set: (v) => set('suggestHistory', v), keywords: 'autocomplete address bar omnibox' },

      // ---- On startup
      { id: 'startup', section: 'startup', type: 'select', label: 'When Harx opens', options: STARTUP_OPTIONS, get: () => s.startup, set: (v) => set('startup', v), keywords: 'restore tabs session homepage' },
      { id: 'startuppages', section: 'startup', type: 'textarea', label: 'Pages to open', hint: 'one address per line; used by “Open specific pages”', placeholder: 'https://example.com', get: () => s.startupPages, set: (v) => set('startupPages', v), keywords: 'homepage' },

      // ---- Sync
      { id: 'sync', section: 'sync', type: 'custom', label: 'Sync through your own folder', hint: 'bookmarks, quick links, settings and zoom, encrypted with your passphrase. Passwords and history are not synced', keywords: 'sync backup other computer onedrive google drive dropbox bookmarks', render: renderSync },

      // ---- Privacy & security
      { id: 'report', section: 'privacy', type: 'custom', label: 'Privacy report', hint: 'what Harx kept off your back since it started', keywords: 'trackers blocked count safari', render: () => {
        const box = el('div', { class: 'sp-report', 'data-testid': 'privacy-report' });
        box.append(
          el('div', { class: 'sp-stat' }, [el('b', { text: String(privacyState.blocked), 'data-testid': 'privacy-blocked' }), el('span', { text: 'trackers blocked' })]),
          el('div', { class: 'sp-stat' }, [el('b', { text: String(privacyState.upgraded), 'data-testid': 'privacy-upgraded' }), el('span', { text: 'pages upgraded to HTTPS' })]),
          el('button', { class: 'pill-btn ghost', text: 'Refresh', 'data-testid': 'privacy-refresh', onclick: () => refreshPrivacy(true) }),
        );
        return box;
      } },
      { id: 'private', section: 'privacy', type: 'button', label: 'Private window', hint: 'Ctrl+Shift+N; its own empty session, nothing is saved when you close it', button: 'Open private window', run: () => ctx.newPrivateWindow(), keywords: 'incognito private browsing history trace' },
      { id: 'passwords', section: 'privacy', type: 'button', label: 'Passwords', hint: 'Ctrl+Shift+L; saved encrypted on this computer behind one master password', button: 'Open password manager', run: () => ctx.openPasswords && ctx.openPasswords(), keywords: 'password manager vault login autofill credentials' },
      { id: 'trackers', section: 'privacy', type: 'toggle', label: 'Block ads and trackers', hint: 'stops known advertising and cross-site tracking hosts from loading inside pages', get: () => privacyState.blockTrackers, set: (v) => priv('blockTrackers', v), keywords: 'tracking prevention adblock itp' },
      { id: 'httpsonly', section: 'privacy', type: 'toggle', label: 'Always use secure connections (HTTPS)', hint: 'upgrade insecure pages to HTTPS; sites on your own network are left alone', get: () => privacyState.httpsOnly, set: (v) => priv('httpsOnly', v), keywords: 'https only ssl tls encrypted' },
      { id: 'gpc', section: 'privacy', type: 'toggle', label: 'Send “Global Privacy Control”', hint: 'tells sites not to sell or share your data', get: () => privacyState.globalPrivacyControl, set: (v) => priv('globalPrivacyControl', v), keywords: 'gpc do not sell' },
      { id: 'dnt', section: 'privacy', type: 'toggle', label: 'Send “Do Not Track”', hint: 'an older request header; few sites honour it', get: () => privacyState.doNotTrack, set: (v) => priv('doNotTrack', v), keywords: 'dnt' },
      { id: 'notifications', section: 'privacy', type: 'select', label: 'Site notifications', hint: 'what websites get when they ask to show notifications', options: [['allow', 'Allow sites to ask'], ['block', 'Block all']], get: () => privacyState.notifications, set: (v) => priv('notifications', v), keywords: 'permissions popups alerts' },
      { id: 'clearonstart', section: 'privacy', type: 'toggle', label: 'Clear history and site data when Harx starts', hint: 'wipes history, cookies and cache left from the last session', get: () => privacyState.clearOnQuit, set: (v) => priv('clearOnQuit', v), keywords: 'clear on exit private cookies' },
      { id: 'clear', section: 'privacy', type: 'custom', label: 'Clear browsing data', hint: 'for the current profile', keywords: 'delete history cookies cache wipe', render: renderClear },

      // ---- Performance
      { id: 'sleeptabs', section: 'performance', type: 'toggle', label: 'Sleep tabs you are not using', hint: 'frees memory; a sleeping tab loads again when you click it. Tabs playing sound, loading or with text typed in stay awake', get: () => s.sleepTabs, set: (v) => set('sleepTabs', v), keywords: 'memory saver ram discard inactive tabs battery speed' },
      { id: 'sleepafter', section: 'performance', type: 'select', label: 'Put a tab to sleep after', options: [['5', '5 minutes'], ['15', '15 minutes'], ['30', '30 minutes'], ['60', '1 hour'], ['120', '2 hours']], get: () => String(s.sleepAfter), set: (v) => set('sleepAfter', Number(v)), keywords: 'sleeping tabs time idle inactive' },
      { id: 'sleepnever', section: 'performance', type: 'textarea', label: 'Never sleep these sites', hint: 'one per line, like mail.example.com; its subdomains are included', placeholder: 'mail.google.com', get: () => s.sleepNever, set: (v) => set('sleepNever', v), keywords: 'exceptions always keep active sleeping tabs' },
      { id: 'sleepnow', section: 'performance', type: 'custom', label: 'Sleeping now', hint: 'tabs asleep right now, and how many have slept since Harx started', keywords: 'memory saver free ram', render: () => {
        const st = ctx.sleep ? ctx.sleep.stats() : { sleeping: 0, slept: 0 };
        const box = el('div', { class: 'sp-report', 'data-testid': 'sleep-report' });
        box.append(
          el('div', { class: 'sp-stat' }, [el('b', { text: String(st.sleeping), 'data-testid': 'sleep-now' }), el('span', { text: 'tabs asleep' })]),
          el('div', { class: 'sp-stat' }, [el('b', { text: String(st.slept), 'data-testid': 'sleep-total' }), el('span', { text: 'put to sleep this session' })]),
          el('button', { class: 'pill-btn', text: 'Sleep other tabs now', 'data-testid': 'sleep-others', onclick: async () => { await ctx.sleep.others(); render(); } }),
        );
        return box;
      } },

      // ---- Downloads
      { id: 'dlfolder', section: 'downloads', type: 'custom', label: 'Save files to', hint: 'where downloads go unless you choose each time', keywords: 'download location folder directory path', render: () => {
        const box = el('div', { class: 'sp-folder' });
        box.append(
          el('code', { class: 'sp-path', text: dlState.effectiveFolder || '…', 'data-testid': 'dl-path' }),
          el('button', { class: 'pill-btn ghost', text: 'Change…', 'data-testid': 'dl-change', onclick: async () => { const r = await ctx.downloads.chooseFolder(); if (r) { dlState = r; render(); } } }),
          dlState.folder ? el('button', { class: 'pill-btn ghost', text: 'Use default', 'data-testid': 'dl-default', onclick: async () => { dlState = await ctx.downloads.setSettings({ folder: '' }); render(); } }) : null,
        );
        return box;
      } },
      { id: 'dlask', section: 'downloads', type: 'toggle', label: 'Ask where to save each file', hint: 'a Save dialog opens for every download', get: () => dlState.askWhere, set: async (v) => { dlState = await ctx.downloads.setSettings({ askWhere: v }); render(); }, keywords: 'download save dialog prompt' },
      { id: 'dlopen', section: 'downloads', type: 'button', label: 'Open the downloads folder', button: 'Open folder', run: () => ctx.downloads.openFolder(), keywords: 'download files explorer finder' },

      // ---- Page & site settings
      { id: 'zoom', section: 'sites', type: 'select', label: 'Default page zoom', hint: 'new tabs open at this size', options: ZOOM_OPTIONS, get: () => String(s.defaultZoom), set: (v) => set('defaultZoom', Number(v)), keywords: 'font size magnify accessibility larger' },

      { id: 'zoomsites', section: 'sites', type: 'custom', label: 'Zoom remembered per site', hint: 'zoom a site with Ctrl + and − and it opens that way next time', keywords: 'zoom sites remember forget reset', render: () => {
        const n = ctx.zoomSites.count();
        return el('div', { class: 'sp-folder' }, [
          el('span', { 'data-testid': 'zoom-count', text: n ? `${n} site${n === 1 ? '' : 's'} with its own zoom` : 'No sites yet' }),
          n ? el('button', { class: 'pill-btn ghost', text: 'Forget all', 'data-testid': 'zoom-forget', onclick: () => { ctx.zoomSites.forget(); render(); } }) : null,
        ]);
      } },
      { id: 'spell', section: 'sites', type: 'toggle', label: 'Check spelling as you type', hint: 'underlines mistakes in text boxes on web pages', get: () => spellState.enabled, set: (v) => setSpell({ enabled: v }), keywords: 'spellcheck spelling dictionary language' },
      { id: 'spelllang', section: 'sites', type: spellState.system ? 'info' : 'select', label: 'Spell-check language', hint: spellState.system ? 'your Mac picks the language itself' : 'the dictionary is downloaded once, from Google’s servers', options: [['', 'Same as this computer'], ...spellState.available.map((c) => [c, langLabel(c)])], get: () => spellState.language, set: (v) => setSpell({ language: v }), keywords: 'spellcheck spelling dictionary language' },
      { id: 'translateto', section: 'sites', type: 'select', label: 'Translate pages into', hint: 'done by Harx’s own brain on this computer; a bigger brain translates better', options: window.AuraTranslate.LANGS.map(([c, n]) => [c, n]), get: () => s.translateTo, set: (v) => set('translateTo', v), keywords: 'language translation translate' },
      { id: 'translateoffer', section: 'sites', type: 'toggle', label: 'Offer to translate pages in other languages', hint: 'a bar asks first; nothing is translated until you say so', get: () => s.translateOffer, set: (v) => set('translateOffer', v), keywords: 'language translation translate offer' },
      { id: 'sitelist', section: 'sites', type: 'custom', label: 'Site permissions', hint: 'sites you have allowed or blocked for notifications, location, camera and microphone; anything not listed asks you first', keywords: 'permissions location camera microphone mic notifications allow block per site exceptions', render: renderSites },

      // ---- Default browser (Windows has a Default apps page we can open)
      { id: 'defaultapps', section: 'default', type: ctx.platform === 'win32' ? 'button' : 'info', label: 'Make Harx your default browser', hint: ctx.platform === 'win32' ? 'opens Windows Default apps; pick Harx for http and https' : 'set it in your system’s default-browser settings', button: ctx.platform === 'win32' ? 'Open Default apps' : null, run: () => ctx.openDefaultApps(), keywords: 'default web browser links' },

      // ---- Shortcuts
      { id: 'shortcuts', section: 'shortcuts', type: 'custom', label: 'Keyboard shortcuts', keywords: 'keys hotkeys ctrl', render: () => {
        const dl = el('dl', { class: 'sp-keys' });
        SHORTCUTS.forEach(([k, d]) => dl.append(el('dt', { text: k }), el('dd', { text: d })));
        return dl;
      } },

      // ---- About & reset
      { id: 'about', section: 'about', type: 'info', label: 'Harx', hint: 'A browser that changes with the weather. Your history, logins and AI brain stay on this computer.', keywords: 'version' },
      { id: 'reset', section: 'about', type: 'button', label: 'Reset settings', hint: 'puts every setting on this page back to how it started; keeps bookmarks, history and accounts', button: 'Reset…', danger: true, run: () => resetAll(), keywords: 'restore defaults' },
    ];
  }

  /* ----------------------------------------------------------------- privacy bridge */
  let dlState = { folder: '', askWhere: false, effectiveFolder: '' };
  async function refreshDownloads(rerender = true) {
    if (ctx.downloads) { try { dlState = (await ctx.downloads.settings()) || dlState; } catch { /* keep */ } }
    if (rerender) render();
  }
  async function refreshPrivacy(rerender = true) {
    if (ctx.privacy) {
      try { privacyState = { ...privacyState, ...(await ctx.privacy.get()) }; } catch { /* keep what we have */ }
    }
    if (rerender) render();
  }
  async function setPrivacy(patch) {
    privacyState = { ...privacyState, ...patch };
    if (ctx.privacy) {
      try { privacyState = { ...privacyState, ...(await ctx.privacy.set(patch)) }; } catch { /* keep optimistic value */ }
    }
    render();
  }

  let spellState = { enabled: true, language: '', available: [], system: false };
  async function refreshSpell(rerender = true) {
    if (ctx.spell) { try { spellState = (await ctx.spell.get()) || spellState; } catch { /* keep */ } }
    if (rerender) render();
  }
  async function setSpell(patch) {
    if (ctx.spell) { try { spellState = (await ctx.spell.set(patch)) || spellState; } catch { /* keep */ } }
    render();
  }
  const langLabel = (code) => { try { return new Intl.DisplayNames(['en'], { type: 'language' }).of(code) || code; } catch { return code; } };

  let syncFolder = ''; // chosen, not yet connected
  let syncPass = '';
  let syncMessage = '';
  function renderSync() {
    const wrap = el('div', { class: 'sp-sync', 'data-testid': 'sync-box' });
    if (!ctx.sync) { wrap.append(el('p', { class: 'sp-hint', text: 'Not available in a private window.' })); return wrap; }
    const st = ctx.sync.status();
    const choose = (text) => el('button', { class: 'pill-btn ghost', text, 'data-testid': 'sync-choose', onclick: async () => {
      const f = await ctx.sync.chooseFolder();
      if (f) { syncFolder = f; syncMessage = ''; render(); }
    } });
    const off = () => el('button', { class: 'pill-btn ghost', text: 'Turn off', 'data-testid': 'sync-off', onclick: async () => { syncFolder = ''; syncPass = ''; await ctx.sync.disconnect(); render(); } });
    const folder = syncFolder || st.folder;
    if (folder) wrap.append(el('code', { class: 'sp-path', text: folder, 'data-testid': 'sync-folder' }));
    if (st.ready && !syncFolder) {
      wrap.append(
        el('span', { class: 'sp-hint', 'data-testid': 'sync-last', text: st.lastSync ? `Last synced at ${new Date(st.lastSync).toLocaleTimeString()}` : 'Not synced yet' }),
        el('div', { class: 'sp-folder' }, [
          el('button', { class: 'pill-btn', text: 'Sync now', 'data-testid': 'sync-now', onclick: () => ctx.sync.now() }),
          choose('Another folder…'), off(),
        ]),
      );
    } else if (folder) {
      const input = el('input', { type: 'password', class: 'sp-search', placeholder: 'Sync passphrase (8 or more characters)', 'aria-label': 'Sync passphrase', autocomplete: 'off', 'data-testid': 'sync-pass' });
      input.value = syncPass;
      input.addEventListener('input', () => { syncPass = input.value; });
      wrap.append(
        el('span', { class: 'sp-hint', text: `Use the same passphrase on every computer. Harx cannot recover it.${st.remembers ? '' : ' This system cannot store it safely, so you will type it after each start.'}` }),
        input,
        el('div', { class: 'sp-folder' }, [
          el('button', { class: 'pill-btn', text: 'Turn on sync', 'data-testid': 'sync-connect', onclick: async () => {
            const r = await ctx.sync.connect(syncPass);
            syncMessage = r.ok ? '' : r.error;
            if (r.ok) { syncFolder = ''; syncPass = ''; }
            render();
          } }),
          choose('Another folder…'), st.folder ? off() : null,
        ]),
      );
    } else {
      wrap.append(el('div', { class: 'sp-folder' }, [choose('Choose a folder…')]));
    }
    const msg = syncMessage || st.error;
    if (msg) wrap.append(el('p', { class: 'sp-error', role: 'alert', 'data-testid': 'sync-error', text: msg }));
    return wrap;
  }

  function renderClear() {
    const wrap = el('div', { class: 'sp-clear' });
    const picks = [
      ['history', 'Browsing history', true],
      ['cookies', 'Cookies and site data (signs you out)', true],
      ['cache', 'Cached images and files', true],
    ];
    const boxes = picks.map(([id, text, on]) => {
      const cb = el('input', { type: 'checkbox', 'data-testid': `clear-${id}` });
      cb.checked = on;
      return { id, cb, label: el('label', { class: 'sp-check' }, [cb, el('span', { text })]) };
    });
    boxes.forEach((b) => wrap.append(b.label));
    wrap.append(el('button', {
      class: 'pill-btn', text: 'Clear data', 'data-testid': 'clear-run',
      onclick: async () => {
        const what = boxes.filter((b) => b.cb.checked).map((b) => b.id);
        if (!what.length) { ctx.toast('Pick something to clear first'); return; }
        await ctx.clearData(what);
        ctx.toast(`Cleared ${what.join(', ')}`);
      },
    }));
    return wrap;
  }

  const SITE_KINDS = [['notifications', 'Notifications'], ['location', 'Location'], ['camera', 'Camera'], ['microphone', 'Microphone']];
  let siteRules = [];
  async function refreshSites(rerender = true) {
    if (ctx.sites) { try { siteRules = await ctx.sites.list(); } catch { /* keep list */ } }
    if (rerender) render();
  }
  function renderSites() {
    const wrap = el('div', { class: 'sp-sites', 'data-testid': 'site-list' });
    if (!siteRules.length) {
      wrap.append(el('p', { class: 'sp-hint', text: 'No sites yet. When a website asks, you will see Allow and Block at the top of the window.', 'data-testid': 'site-empty' }));
      return wrap;
    }
    siteRules.forEach((site) => {
      const row = el('div', { class: 'sp-site', 'data-testid': `site-${site.origin}` }, [el('b', { text: site.origin, class: 'sp-site-name' })]);
      SITE_KINDS.forEach(([kind, label]) => {
        const sel = el('select', { 'aria-label': `${label} for ${site.origin}`, 'data-testid': `site-${site.origin}-${kind}` },
          [['ask', 'Ask'], ['allow', 'Allow'], ['block', 'Block']].map(([v, t]) => el('option', { value: v, text: t })));
        sel.value = site[kind] || 'ask';
        sel.addEventListener('change', async () => { await ctx.sites.set(site.origin, kind, sel.value); refreshSites(); });
        row.append(el('label', { class: 'sp-site-kind' }, [el('span', { text: label }), sel]));
      });
      row.append(el('button', { class: 'pill-btn ghost', text: 'Remove', 'data-testid': `site-${site.origin}-remove`, onclick: async () => { await ctx.sites.remove(site.origin); refreshSites(); } }));
      wrap.append(row);
    });
    wrap.append(el('button', { class: 'pill-btn danger', text: 'Reset all sites', 'data-testid': 'site-clear-all', onclick: async () => {
      if (!window.confirm('Forget every saved site permission? Sites will ask again.')) return;
      await ctx.sites.clear();
      refreshSites();
    } }));
    return wrap;
  }

  function resetAll() {
    if (!window.confirm('Reset every setting on this page to how it started? Bookmarks, history and accounts are kept.')) return;
    ctx.resetSettings();
    setPrivacy({ ...privacyDefaults });
    ctx.toast('Settings reset');
  }
  const privacyDefaults = { blockTrackers: true, httpsOnly: false, globalPrivacyControl: true, doNotTrack: false, notifications: 'allow', clearOnQuit: false };

  /* ----------------------------------------------------------------- rendering */
  function control(row) {
    const id = `sp-${row.id}`;
    if (row.type === 'toggle') {
      const cb = el('input', { id, type: 'checkbox', class: 'switch', 'data-testid': `sp-${row.id}` });
      cb.checked = !!row.get();
      cb.addEventListener('change', () => row.set(cb.checked));
      return cb;
    }
    if (row.type === 'select') {
      const sel = el('select', { id, 'data-testid': `sp-${row.id}` }, row.options.map(([v, t]) => el('option', { value: v, text: t })));
      sel.value = String(row.get());
      sel.addEventListener('change', () => row.set(sel.value));
      return sel;
    }
    if (row.type === 'text') {
      const input = el('input', { id, type: 'text', maxlength: '60', placeholder: row.placeholder || '', 'data-testid': `sp-${row.id}` });
      input.value = row.get() || '';
      input.addEventListener('change', () => row.set(input.value));
      return input;
    }
    if (row.type === 'textarea') {
      const ta = el('textarea', { id, rows: '3', placeholder: row.placeholder || '', 'data-testid': `sp-${row.id}` });
      ta.value = row.get() || '';
      ta.addEventListener('change', () => row.set(ta.value));
      return ta;
    }
    if (row.type === 'button') return el('button', { id, class: `pill-btn ${row.danger ? 'danger' : 'ghost'}`, text: row.button, 'data-testid': `sp-${row.id}`, onclick: row.run });
    if (row.type === 'custom') return row.render();
    return null;
  }

  function matches(row, q) {
    if (!q) return true;
    const hay = `${row.label} ${row.hint || ''} ${row.keywords || ''}`.toLowerCase();
    return q.toLowerCase().split(/\s+/).every((w) => hay.includes(w));
  }

  function render() {
    if (!root) return;
    const body = root.querySelector('[data-testid="spage-body"]');
    const nav = root.querySelector('[data-testid="spage-nav"]');
    const all = rows();
    const searching = query.trim().length > 0;

    // A background refresh (privacy numbers, site list) must not wipe what the person is typing right now.
    const focused = document.activeElement && body.contains(document.activeElement) ? document.activeElement : null;
    const keep = focused && focused.dataset.testid && ['INPUT', 'TEXTAREA'].includes(focused.tagName) && focused.type !== 'checkbox'
      ? { id: focused.dataset.testid, value: focused.value, start: focused.selectionStart, end: focused.selectionEnd }
      : null;

    nav.replaceChildren(...SECTIONS.map((sec) => el('button', {
      class: `sp-nav${!searching && sec.id === active ? ' active' : ''}`,
      'data-testid': `spage-nav-${sec.id}`,
      onclick: () => { query = ''; root.querySelector('[data-testid="spage-search"]').value = ''; active = sec.id; render(); },
    }, [el('span', { class: 'sp-ico', text: sec.icon, 'aria-hidden': 'true' }), el('span', { text: sec.title })])));

    const show = SECTIONS.filter((sec) => (searching || sec.id === active) && all.some((r) => r.section === sec.id && matches(r, query)));
    const nodes = [];
    show.forEach((sec) => {
      const card = el('section', { class: 'sp-card', 'data-testid': `spage-section-${sec.id}` }, [el('h2', { text: sec.title })]);
      all.filter((r) => r.section === sec.id && matches(r, query)).forEach((row) => {
        const ctl = control(row);
        const label = el('div', { class: 'sp-label' }, [el('label', { for: `sp-${row.id}`, text: row.label }), row.hint && el('span', { class: 'sp-hint', text: row.hint })]);
        const wide = row.type === 'custom' || row.type === 'textarea';
        card.append(el('div', { class: `sp-row${wide ? ' wide' : ''}`, 'data-testid': `spage-row-${row.id}` }, [label, ctl]));
      });
      nodes.push(card);
    });
    if (!nodes.length) nodes.push(el('p', { class: 'sp-empty', text: `No settings match “${query}”.`, 'data-testid': 'spage-empty' }));
    body.replaceChildren(...nodes);
    if (keep) {
      const again = Array.from(body.querySelectorAll('[data-testid]')).find((n) => n.dataset.testid === keep.id);
      if (again && again.value !== undefined) {
        again.value = keep.value;
        again.focus();
        try { again.setSelectionRange(keep.start, keep.end); } catch { /* not a text box */ }
      }
    }
  }

  /* ----------------------------------------------------------------- open / close */
  function build() {
    root = el('div', { id: 'spage', 'data-testid': 'spage', role: 'dialog', 'aria-label': 'Settings', 'aria-modal': 'true', hidden: true }, [
      el('div', { class: 'sp-shell' }, [
        el('aside', { class: 'sp-side' }, [
          el('h1', { text: 'Settings' }),
          el('input', { type: 'search', class: 'sp-search', placeholder: 'Search settings', 'aria-label': 'Search settings', 'data-testid': 'spage-search' }),
          el('nav', { 'data-testid': 'spage-nav', 'aria-label': 'Settings sections' }),
        ]),
        el('main', { class: 'sp-main' }, [el('div', { 'data-testid': 'spage-body' })]),
        el('button', { class: 'icon-btn sp-close', text: '✕', 'aria-label': 'Close settings', 'data-testid': 'spage-close', onclick: close }),
      ]),
    ]);
    root.querySelector('.sp-search').addEventListener('input', (e) => { query = e.target.value; render(); });
    root.addEventListener('mousedown', (e) => { if (e.target === root) close(); });
    document.body.append(root);
  }

  function open(section) {
    if (!root) build();
    if (SECTIONS.some((s) => s.id === section)) active = section;
    query = '';
    root.querySelector('.sp-search').value = '';
    root.hidden = false;
    render();
    refreshPrivacy(true);
    refreshSites(true);
    refreshDownloads(true);
    refreshSpell(true);
    if (ctx.sync) ctx.sync.refresh().then(render);
    root.querySelector('.sp-search').focus(); // right away: a delayed focus could steal it from a field you already clicked
  }
  function close() {
    if (root) root.hidden = true;
  }
  const isOpen = () => !!root && !root.hidden;

  function init(context) {
    ctx = context;
    if (ctx.sync) ctx.sync.onChange(() => { if (isOpen()) render(); });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isOpen()) { e.stopPropagation(); close(); }
    }, true);
  }

  window.AuraSettingsPage = { init, open, close, isOpen, SECTIONS };
})();
