/* Harx email autofill — "use my email everywhere, but ask me first".
 *
 * When a secure (https) page shows an email / username box, a permission bar slides down above the page
 * offering the email addresses saved in your profiles. Nothing reaches the page until you click:
 *   Fill            fill it this once
 *   Always here     fill it on this site from now on (remembered per site, per profile)
 *   Not here        never offer on this site
 * Choices are listed, and can be undone, in Accounts → Email autofill.
 *
 * Pages run without any Harx code inside them. A tiny detector is injected into the page's main frame after
 * it loads; it can only print a marker to the console, which the chrome listens for. A page can fake that
 * marker, but all it gets is the question: the email is only sent after you answer it.
 */
(function () {
  'use strict';

  const MARK = `__aura_email_field_${Math.random().toString(36).slice(2)}__`;

  // Shared between the detector and the filler (runs inside the page).
  const FIELD_TEST = `
    const isEmailField = (el) => el instanceof HTMLInputElement && !el.disabled && !el.readOnly
      && el.type !== 'password' && el.type !== 'hidden'
      && (el.type === 'email'
        || /(^|\\s)(email|username)(\\s|$)/i.test(el.getAttribute('autocomplete') || '')
        || ((el.type === 'text' || el.type === '') && /e-?mail|login|identifier|user(name)?\\b/i.test(
          [el.name, el.id, el.placeholder, el.getAttribute('aria-label')].join(' '))));
    const visible = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
    const candidate = () => [...document.querySelectorAll('input')].find((el) => isEmailField(el) && visible(el) && !el.value);
  `;

  const DETECT = `(() => {
    ${FIELD_TEST}
    const mark = ${JSON.stringify(MARK)};
    const ping = () => console.debug(mark);
    if (!window[mark]) {
      window[mark] = true;
      document.addEventListener('focusin', (e) => { if (isEmailField(e.target) && !e.target.value) ping(); }, true);
      setTimeout(() => { if (candidate()) ping(); }, 1500);
    }
    if (candidate()) ping();
  })();`;

  const fillScript = (email) => `(() => {
    ${FIELD_TEST}
    const active = document.activeElement;
    const el = isEmailField(active) ? active : candidate();
    if (!el) return false;
    // Use the native setter so frameworks such as React notice the change.
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ${JSON.stringify(email)});
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.focus();
    return true;
  })();`;

  let ctx = null; // { store, toast, emails(), avatarFor(email), activeTab(), openAccounts() }
  let state = { enabled: true, sites: {} };
  let offer = null; // { tab, origin, url }
  const dismissed = new Set(); // `${tabId}|${url}` the user closed the bar on

  const save = () => ctx.store.set('autofill', state);
  const bar = () => document.getElementById('fillbar');

  function originOf(url) {
    try {
      const u = new URL(url);
      return u.protocol === 'https:' ? u.origin : null; // never offer on insecure pages
    } catch {
      return null;
    }
  }
  const hostOf = (origin) => origin.replace(/^https:\/\//, '');

  /* ---------------------------------------------------------------- wiring per webview */
  function attach(tab, wv) {
    wv.addEventListener('dom-ready', () => {
      if (!state.enabled) return;
      if (!originOf(wv.getURL())) return;
      wv.executeJavaScript(DETECT).catch(() => {});
    });
    wv.addEventListener('console-message', (e) => {
      if (e.message !== MARK) return;
      onField(tab, wv);
    });
    wv.addEventListener('did-navigate', () => { if (offer && offer.tab === tab) hide(); });
  }

  function onField(tab, wv) {
    if (!state.enabled || ctx.activeTab() !== tab) return;
    if (ctx.busy && ctx.busy(tab)) return; // the password bar already covers this sign-in
    const url = wv.getURL();
    const origin = originOf(url);
    if (!origin) return;
    const emails = ctx.emails();
    if (!emails.length) return;
    const site = state.sites[origin];
    if (site && site.mode === 'never') return;
    if (site && site.mode === 'always' && emails.includes(site.email)) {
      fill(tab, origin, site.email, { quiet: true });
      return;
    }
    if (dismissed.has(`${tab.id}|${url}`)) return;
    if (offer && offer.tab === tab && offer.origin === origin) return; // already asking
    show({ tab, origin, url }, emails);
  }

  async function fill(tab, origin, email, { quiet = false } = {}) {
    const wv = tab.view;
    // The page must still be the one the permission was given for.
    if (!wv || originOf(wv.getURL()) !== origin) return false;
    let ok = false;
    try { ok = await wv.executeJavaScript(fillScript(email)); } catch { ok = false; }
    if (quiet && ok) ctx.toast(`Filled ${email} on ${hostOf(origin)}`);
    return ok;
  }

  /* ---------------------------------------------------------------- the permission bar */
  function show(o, emails) {
    offer = o;
    const el = bar();
    const host = hostOf(o.origin);
    const pick = emails.length > 1
      ? `<select data-testid="fillbar-email" aria-label="Email to use">${emails.map((m) => `<option></option>`).join('')}</select>`
      : `<b data-testid="fillbar-email-single"></b>`;
    el.innerHTML = `
      <span class="fill-avatar"></span>
      <span class="fill-text">Use your email on <b class="fill-host"></b>? ${pick}</span>
      <span class="fill-actions">
        <button class="pill-btn" data-act="once" data-testid="fillbar-fill">Fill</button>
        <button class="chip-btn" data-act="always" data-testid="fillbar-always">Always here</button>
        <button class="chip-btn ghost" data-act="never" data-testid="fillbar-never">Not here</button>
        <button class="icon-btn fill-close" data-act="close" data-testid="fillbar-close" aria-label="Close">×</button>
      </span>`;
    el.querySelector('.fill-host').textContent = host;
    const select = el.querySelector('select');
    if (select) emails.forEach((m, i) => { select.options[i].value = m; select.options[i].textContent = m; });
    else el.querySelector('[data-testid="fillbar-email-single"]').textContent = emails[0];
    const chosen = () => (select ? select.value : emails[0]);
    const paintAvatar = () => el.querySelector('.fill-avatar').replaceChildren(ctx.avatarFor(chosen()));
    paintAvatar();
    if (select) select.addEventListener('change', paintAvatar);

    el.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', async () => {
      const act = b.dataset.act;
      const current = offer;
      hide();
      if (!current) return;
      if (act === 'close') { dismissed.add(`${current.tab.id}|${current.url}`); return; }
      if (act === 'never') {
        state.sites[current.origin] = { mode: 'never' };
        save();
        ctx.toast(`Harx won’t offer your email on ${host}`);
        return;
      }
      const email = chosen();
      if (act === 'always') { state.sites[current.origin] = { mode: 'always', email }; save(); }
      const ok = await fill(current.tab, current.origin, email);
      if (!ok) ctx.toast('The email box is gone — click into it and Harx will ask again');
    }));
    el.hidden = false;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', `Use your email on ${host}?`);
  }

  function hide() {
    offer = null;
    const el = bar();
    if (el) { el.hidden = true; el.replaceChildren(); }
  }

  /* ---------------------------------------------------------------- Accounts pane section */
  function renderSettings() {
    const wrap = document.createElement('div');
    wrap.className = 'fill-settings';
    wrap.dataset.testid = 'autofill-settings';
    const sites = Object.entries(state.sites);
    wrap.innerHTML = `
      <div class="field row"><label for="autofill-on">Offer my email on sign-in forms
        <span class="hint">asks first, https sites only</span></label>
        <input id="autofill-on" type="checkbox" class="switch" data-testid="autofill-enabled" ${state.enabled ? 'checked' : ''}></div>
      ${sites.length ? '<ul class="fill-sites" data-testid="autofill-sites"></ul>' : '<p class="hint-line">Sites you choose “Always here” or “Not here” for will show up here.</p>'}`;
    wrap.querySelector('#autofill-on').addEventListener('change', (e) => {
      state.enabled = e.target.checked;
      save();
      if (!state.enabled) hide();
    });
    const list = wrap.querySelector('.fill-sites');
    sites.forEach(([origin, s]) => {
      const li = document.createElement('li');
      li.dataset.testid = `autofill-site-${hostOf(origin)}`;
      const text = document.createElement('div');
      text.className = 'acct-row-text';
      const b = document.createElement('b');
      b.textContent = hostOf(origin);
      const span = document.createElement('span');
      span.textContent = s.mode === 'always' ? `Always fills ${s.email}` : 'Never offered';
      text.append(b, span);
      const forget = document.createElement('button');
      forget.className = 'chip-btn ghost';
      forget.textContent = 'Forget';
      forget.setAttribute('aria-label', `Forget choice for ${hostOf(origin)}`);
      forget.addEventListener('click', () => {
        delete state.sites[origin];
        save();
        wrap.replaceWith(renderSettings());
      });
      li.append(text, forget);
      list.append(li);
    });
    return wrap;
  }

  function init(options) {
    ctx = options;
    const saved = ctx.store.get('autofill', null);
    if (saved && typeof saved === 'object') {
      state = { enabled: saved.enabled !== false, sites: saved.sites && typeof saved.sites === 'object' ? saved.sites : {} };
    }
  }

  window.AuraAutofill = { init, attach, hide, renderSettings };
})();
