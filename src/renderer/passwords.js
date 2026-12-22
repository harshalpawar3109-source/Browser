/* Password manager, window side: the manager panel (set up, unlock, list, edit) and the bar that offers to save or
 * fill. Saved passwords stay in the main process; this file only ever sees one when you press Show or type it. */
(function () {
  'use strict';

  let ctx = null; // { bridge, toast, activeTab, tabById(wcId), onBar() }
  let root = null;
  let state = { exists: false, unlocked: false, offerSave: true, autoLock: 10, never: [] };
  let view = 'main'; // main | edit | master
  let editing = null;
  let query = '';
  let message = '';
  let entries = [];
  const offers = new Map(); // tab id -> { kind: 'save' | 'fill', ... }
  const hidden = new Set(); // `${tabId}|${origin}`: fill bar closed by the person

  const el = (tag, props = {}, kids = []) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'text') n.textContent = v;
      else if (k === 'class') n.className = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : v);
    }
    n.append(...kids.filter(Boolean));
    return n;
  };
  const host = (origin) => origin.replace(/^https:\/\//, '');
  const btn = (text, testid, onclick, cls = 'pill-btn ghost') => el('button', { type: 'button', class: cls, text, 'data-testid': testid, onclick });
  const field = (label, testid, props = {}) => {
    const input = el('input', { 'data-testid': testid, autocomplete: 'off', spellcheck: 'false', ...props });
    return { input, node: el('label', { class: 'pw-field' }, [el('span', { text: label }), input]) };
  };

  /* ---------------------------------------------------------------- the bar over the page */
  function paintBar() {
    if (!ctx) return;
    const bar = document.getElementById('pwbar');
    const tab = ctx.activeTab();
    const o = tab && offers.get(tab.id);
    if (!o) { bar.hidden = true; bar.replaceChildren(); bar.dataset.key = ''; return; }
    const key = JSON.stringify([tab.id, o, state.exists, state.unlocked]);
    if (bar.dataset.key === key && !bar.hidden) return; // don't reset the user picker on every repaint
    bar.dataset.key = key;
    const close = el('button', { type: 'button', class: 'tr-x', text: '✕', 'aria-label': 'Close', 'data-testid': 'pwbar-close', onclick: () => {
      if (o.kind === 'save') ctx.bridge.answer(o.offerId, 'dismiss'); else hidden.add(`${tab.id}|${o.origin}`);
      offers.delete(tab.id);
      paintBar();
    } });
    let kids;
    if (o.kind === 'save') {
      const who = o.username ? ` for ${o.username}` : '';
      kids = [
        el('span', { 'data-testid': 'pwbar-text', text: `${o.update ? 'Update' : 'Save'} password${who} on ${host(o.origin)}?` }),
        btn(o.update ? 'Update' : 'Save', 'pwbar-save', () => saveOffer(tab, o), 'tr-btn primary'),
        btn('Never here', 'pwbar-never', async () => { await ctx.bridge.answer(o.offerId, 'never'); offers.delete(tab.id); paintBar(); }, 'tr-btn'),
      ];
    } else if (!state.unlocked) {
      kids = [
        el('span', { 'data-testid': 'pwbar-text', text: 'Harx passwords are locked' }),
        btn('Unlock to sign in', 'pwbar-unlock', () => open(), 'tr-btn primary'),
      ];
    } else {
      const select = o.entries.length > 1
        ? el('select', { 'data-testid': 'pwbar-user', 'aria-label': 'Account' }, o.entries.map((x) => el('option', { value: x.id, text: x.username || '(no user name)' })))
        : null;
      kids = [
        el('span', { 'data-testid': 'pwbar-text', text: `Sign in to ${host(o.origin)}${select ? '' : ` as ${o.entries[0].username || '(no user name)'}`}` }),
        select,
        btn('Fill password', 'pwbar-fill', async () => {
          const ok = await ctx.bridge.fill(o.wcId, select ? select.value : o.entries[0].id);
          if (ok) { offers.delete(tab.id); paintBar(); } else ctx.toast('Could not fill: the sign-in box is gone');
        }, 'tr-btn primary'),
      ];
    }
    bar.replaceChildren(...kids.filter(Boolean), close);
    bar.hidden = false;
    ctx.onBar();
  }

  async function saveOffer(tab, o) {
    const r = await ctx.bridge.answer(o.offerId, 'save');
    if (r && r.ok) { offers.delete(tab.id); paintBar(); ctx.toast('Password saved'); return; }
    if (r && r.code === 'LOCKED') { o.saveAfterUnlock = true; open(); return; } // set up or unlock first
    offers.delete(tab.id);
    paintBar();
    ctx.toast((r && r.error) || 'Could not save the password');
  }

  async function onForm({ wcId, origin }) {
    const tab = ctx.tabById(wcId);
    if (!tab || hidden.has(`${tab.id}|${origin}`)) return;
    const current = offers.get(tab.id);
    if (current && current.kind === 'save') return;
    if (!state.unlocked) offers.set(tab.id, { kind: 'fill', wcId, origin, entries: [] });
    else {
      const m = await ctx.bridge.matches(wcId);
      if (!m || !m.entries.length || m.origin !== origin) return;
      offers.set(tab.id, { kind: 'fill', wcId, origin, entries: m.entries });
    }
    paintBar();
  }

  function onOffer(o) {
    const tab = ctx.tabById(o.wcId);
    if (!tab) return;
    offers.set(tab.id, { kind: 'save', ...o });
    paintBar();
  }

  /** The tab went to another page. A "save?" question survives it (that is what signing in does). */
  function navigated(tab, origin) {
    const o = offers.get(tab.id);
    if (!o) return;
    if (o.kind === 'fill') { offers.delete(tab.id); paintBar(); }
    else if (origin && origin !== o.origin) { /* still ask: many sites sign in and move to another address */ }
  }
  const forget = (tab) => { offers.delete(tab.id); };

  async function onChanged(next) {
    const wasUnlocked = state.unlocked;
    state = next;
    if (state.unlocked && !wasUnlocked) {
      for (const [tabId, o] of offers) {
        if (o.kind === 'save' && o.saveAfterUnlock) {
          const r = await ctx.bridge.answer(o.offerId, 'save');
          offers.delete(tabId);
          ctx.toast(r && r.ok ? 'Password saved' : (r && r.error) || 'Could not save the password');
        } else if (o.kind === 'fill') {
          const m = await ctx.bridge.matches(o.wcId);
          if (m && m.entries.length && m.origin === o.origin) o.entries = m.entries; else offers.delete(tabId);
        }
      }
    }
    if (!state.unlocked) { view = 'main'; editing = null; entries = []; }
    paintBar();
    if (isOpen()) render();
  }

  /* ---------------------------------------------------------------- the manager panel */
  const submit = (form, run) => { form.addEventListener('submit', async (e) => { e.preventDefault(); await run(); }); return form; };
  const fail = (r) => { message = (r && r.error) || 'Something went wrong.'; render(); };

  function setupForm() {
    const a = field('Master password', 'pw-master', { type: 'password', autocomplete: 'new-password' });
    const b = field('Type it again', 'pw-master2', { type: 'password', autocomplete: 'new-password' });
    return submit(el('form', { class: 'pw-form' }, [
      el('p', { text: 'Choose one master password. It locks everything you save, and it is the only one you need to remember.' }),
      el('p', { class: 'pw-warn', 'data-testid': 'pw-warning', text: 'Harx cannot recover it. If you forget it, the saved passwords are gone.' }),
      a.node, b.node,
      el('button', { type: 'submit', class: 'pill-btn', text: 'Create vault', 'data-testid': 'pw-create' }),
    ]), async () => {
      if (a.input.value !== b.input.value) { fail({ error: 'The two passwords are different.' }); return; }
      message = '';
      const r = await ctx.bridge.create(a.input.value);
      if (!r.ok) fail(r);
    });
  }

  function unlockForm() {
    const a = field('Master password', 'pw-master', { type: 'password', autocomplete: 'current-password' });
    return submit(el('form', { class: 'pw-form' }, [
      a.node,
      el('button', { type: 'submit', class: 'pill-btn', text: 'Unlock', 'data-testid': 'pw-unlock' }),
      btn('I forgot it: erase the vault', 'pw-destroy', async () => {
        if (!window.confirm('Erase every saved password? This cannot be undone.')) return;
        message = '';
        await ctx.bridge.destroy();
      }, 'pill-btn danger'),
    ]), async () => {
      message = '';
      const r = await ctx.bridge.unlock(a.input.value);
      if (!r.ok) fail(r);
    });
  }

  function editForm() {
    const x = editing;
    const site = field('Website', 'pw-site', { type: 'text', value: x.origin ? host(x.origin) : '', placeholder: 'bank.example.com' });
    const user = field('User name', 'pw-username', { type: 'text', value: x.username || '' });
    const pass = field(x.id ? 'New password (leave empty to keep)' : 'Password', 'pw-password', { type: 'password' });
    return submit(el('form', { class: 'pw-form' }, [
      site.node, user.node, pass.node,
      el('div', { class: 'pw-row-actions' }, [
        btn('Generate strong password', 'pw-generate', async () => { pass.input.value = await ctx.bridge.generate(); pass.input.type = 'text'; }),
        el('button', { type: 'submit', class: 'pill-btn', text: 'Save', 'data-testid': 'pw-save' }),
        btn('Cancel', 'pw-cancel', () => { view = 'main'; message = ''; render(); }),
      ]),
    ]), async () => {
      const r = await ctx.bridge.save({ id: x.id, site: site.input.value, username: user.input.value, password: pass.input.value });
      if (!r.ok) { // keep what was typed
        message = r.error;
        root.querySelector('[data-testid="pw-message"]').textContent = message;
        return;
      }
      view = 'main';
      message = '';
      render();
    });
  }

  function masterForm() {
    const cur = field('Current master password', 'pw-current', { type: 'password' });
    const a = field('New master password', 'pw-master', { type: 'password' });
    const b = field('Type it again', 'pw-master2', { type: 'password' });
    return submit(el('form', { class: 'pw-form' }, [
      cur.node, a.node, b.node,
      el('div', { class: 'pw-row-actions' }, [
        el('button', { type: 'submit', class: 'pill-btn', text: 'Change', 'data-testid': 'pw-change-run' }),
        btn('Cancel', 'pw-cancel', () => { view = 'main'; message = ''; render(); }),
      ]),
    ]), async () => {
      if (a.input.value !== b.input.value) { fail({ error: 'The two passwords are different.' }); return; }
      const r = await ctx.bridge.changeMaster(cur.input.value, a.input.value);
      if (!r.ok) { fail(r); return; }
      view = 'main';
      message = '';
      ctx.toast('Master password changed');
      render();
    });
  }

  function row(x) {
    const secret = el('code', { class: 'pw-secret', 'data-testid': 'pw-secret', text: '••••••••' });
    let timer = null;
    const show = btn('Show', 'pw-show', async () => {
      clearTimeout(timer);
      if (show.textContent === 'Hide') { secret.textContent = '••••••••'; show.textContent = 'Show'; return; }
      secret.textContent = (await ctx.bridge.reveal(x.id)) || '';
      show.textContent = 'Hide';
      timer = setTimeout(() => { secret.textContent = '••••••••'; show.textContent = 'Show'; }, 20000);
    });
    return el('li', { class: 'pw-row', 'data-testid': 'pw-row' }, [
      el('div', { class: 'pw-who' }, [el('b', { text: host(x.origin), 'data-testid': 'pw-row-site' }), el('span', { text: x.username || '(no user name)', 'data-testid': 'pw-row-user' })]),
      secret, show,
      btn('Copy', 'pw-copy', async () => { if (await ctx.bridge.copy(x.id)) ctx.toast('Copied. The clipboard clears in 30 seconds'); }),
      btn('Edit', 'pw-edit', () => { editing = x; view = 'edit'; message = ''; render(); }),
      btn('Delete', 'pw-delete', async () => {
        if (!window.confirm(`Delete the password for ${x.username || host(x.origin)} on ${host(x.origin)}?`)) return;
        await ctx.bridge.remove(x.id);
      }, 'pill-btn danger'),
    ]);
  }

  function mainList() {
    const list = el('ul', { class: 'pw-list', 'data-testid': 'pw-list' });
    const fill = () => {
      const q = query.trim().toLowerCase();
      const shown = entries.filter((x) => !q || `${x.origin} ${x.username}`.toLowerCase().includes(q));
      list.replaceChildren(...shown.map(row));
      if (!shown.length) list.append(el('li', { class: 'pw-empty', 'data-testid': 'pw-empty', text: entries.length ? 'Nothing matches.' : 'No passwords yet. Sign in somewhere and Harx will offer to save it, or add one here.' }));
    };
    const search = el('input', { type: 'search', class: 'pw-search', placeholder: 'Search by site or user', 'aria-label': 'Search passwords', 'data-testid': 'pw-search', oninput: (e) => { query = e.target.value; fill(); } });
    search.value = query;
    fill();

    const lockAfter = el('select', { 'data-testid': 'pw-autolock', 'aria-label': 'Lock after', onchange: (e) => ctx.bridge.setPrefs({ autoLock: Number(e.target.value) }) },
      [1, 5, 10, 30, 60].map((m) => el('option', { value: String(m), text: `${m} min` })));
    lockAfter.value = String(state.autoLock);
    const offer = el('input', { type: 'checkbox', class: 'switch', 'data-testid': 'pw-offer', onchange: (e) => ctx.bridge.setPrefs({ offerSave: e.target.checked }) });
    offer.checked = state.offerSave;

    return el('div', {}, [
      el('div', { class: 'pw-tools' }, [
        search,
        btn('Add', 'pw-add', () => { editing = {}; view = 'edit'; message = ''; render(); }, 'pill-btn'),
        btn('Lock now', 'pw-lock', () => ctx.bridge.lock()),
      ]),
      list,
      el('div', { class: 'pw-options' }, [
        el('label', {}, [offer, el('span', { text: 'Offer to save passwords' })]),
        el('label', {}, [el('span', { text: 'Lock after' }), lockAfter]),
        btn('Change master password', 'pw-change', () => { view = 'master'; message = ''; render(); }),
      ]),
      state.never.length ? el('div', { class: 'pw-never', 'data-testid': 'pw-never' }, [
        el('span', { text: 'Never saved for:' }),
        ...state.never.map((o) => btn(`${host(o)} ✕`, 'pw-never-remove', () => ctx.bridge.setPrefs({ allow: o }))),
      ]) : null,
    ]);
  }

  async function render() {
    if (!root || root.hidden) return;
    if (state.unlocked) entries = (await ctx.bridge.list()) || [];
    let body;
    if (!state.exists) body = setupForm();
    else if (!state.unlocked) body = unlockForm();
    else if (view === 'edit') body = editForm();
    else if (view === 'master') body = masterForm();
    else body = mainList();
    const searching = document.activeElement && document.activeElement.dataset.testid === 'pw-search';
    root.querySelector('.pw-body').replaceChildren(el('p', { class: 'pw-message', role: 'alert', 'data-testid': 'pw-message', text: message }), body);
    const first = searching ? root.querySelector('[data-testid="pw-search"]') : root.querySelector('.pw-form input');
    if (first) first.focus();
  }

  function build() {
    root = el('div', { id: 'pwpage', 'data-testid': 'pwpage', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Passwords' }, [
      el('div', { class: 'pw-shell' }, [
        el('header', {}, [el('h1', { text: 'Passwords' }), el('button', { type: 'button', class: 'icon-btn', text: '✕', 'aria-label': 'Close passwords', 'data-testid': 'pw-close', onclick: close })]),
        el('p', { class: 'pw-sub', text: 'Encrypted on this computer. Nothing is sent anywhere.' }),
        el('div', { class: 'pw-body' }),
      ]),
    ]);
    root.hidden = true;
    root.addEventListener('mousedown', (e) => { if (e.target === root) close(); });
    document.body.append(root);
  }

  async function open() {
    if (!ctx) return;
    if (!root) build();
    state = await ctx.bridge.state();
    view = 'main';
    message = '';
    query = '';
    root.hidden = false;
    await render();
  }
  function close() {
    if (!root) return;
    root.hidden = true;
    root.querySelector('.pw-body').replaceChildren(); // nothing typed or revealed stays behind
  }
  const isOpen = () => !!root && !root.hidden;

  async function init(context) {
    ctx = context;
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen()) { e.stopPropagation(); close(); } }, true);
    ctx.bridge.onForm(onForm);
    ctx.bridge.onOffer(onOffer);
    ctx.bridge.onChanged(onChanged);
    state = await ctx.bridge.state();
  }

  window.AuraPasswords = { init, open, close, isOpen, paintBar, navigated, forget, showing: (tab) => !!tab && offers.has(tab.id) };
})();
