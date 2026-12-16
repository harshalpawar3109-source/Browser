/* Harx "Customize home": what the new tab shows, and how each dashboard widget looks.
 * Sections (clock, search, quick links, widgets, theme strip) can be shown or hidden. Widgets can be
 * reordered (drag on the page or in the list, or the arrow buttons), hidden, made wide, given one of
 * five card looks and their own colour. Everything lives in settings.home and is validated on load,
 * so a hand-edited or older settings file can never break the new tab.
 */
(function () {
  'use strict';

  const WIDGETS = [
    { id: 'weather', name: 'Weather', hint: 'Sky now and the next 12 hours' },
    { id: 'tasks', name: 'Focus', hint: 'Up to six tasks for today' },
    { id: 'week', name: 'This week', hint: 'Pages visited per day' },
    { id: 'secure', name: 'Security', hint: 'Share of visits over HTTPS' },
    { id: 'top', name: 'Top sites', hint: 'Your most-visited sites' },
  ];
  const LOOKS = [
    { id: 'glass', name: 'Frosted' },
    { id: 'solid', name: 'Solid' },
    { id: 'outline', name: 'Outline' },
    { id: 'glow', name: 'Glow' },
    { id: 'bare', name: 'Bare' },
  ];
  const SIZES = [{ id: 'normal', name: 'Standard' }, { id: 'wide', name: 'Wide' }];
  const SECTIONS = [
    { id: 'clock', name: 'Clock and greeting' },
    { id: 'search', name: 'Search box' },
    { id: 'links', name: 'Quick links' },
    { id: 'widgets', name: 'Widgets' }, // stored as settings.dashboard, which predates this feature
    { id: 'themes', name: 'Theme strip' },
  ];
  const COLOR_RE = /^#[0-9a-f]{6}$/i;

  // A Map, not an object: an id like "__proto__" must not match anything.
  const byIdMap = new Map(WIDGETS.map((w) => [w.id, w]));
  const known = (id) => typeof id === 'string' && byIdMap.has(id);
  const lookIds = LOOKS.map((l) => l.id);

  let ctx = null; // { settings, save, colors, onAccentText, toast, isNewTab, render }
  let editing = false;
  let selected = null; // widget id expanded in the pane

  const $ = (s) => document.querySelector(s);

  function defaults() {
    return {
      sections: { clock: true, search: true, links: true, themes: true },
      widgets: WIDGETS.map((w) => ({ id: w.id, on: true, look: 'glass', size: 'normal', color: '' })),
    };
  }

  /** Repairs whatever is stored: unknown widgets dropped, missing ones added, bad values reset. */
  function normalize(raw) {
    const d = defaults();
    const src = raw && typeof raw === 'object' ? raw : {};
    const sections = { ...d.sections };
    if (src.sections && typeof src.sections === 'object') {
      for (const k of Object.keys(sections)) if (typeof src.sections[k] === 'boolean') sections[k] = src.sections[k];
    }
    const seen = new Set();
    const widgets = [];
    for (const w of Array.isArray(src.widgets) ? src.widgets : []) {
      if (!w || !known(w.id) || seen.has(w.id)) continue;
      seen.add(w.id);
      widgets.push({
        id: w.id,
        on: typeof w.on === 'boolean' ? w.on : true,
        look: lookIds.includes(w.look) ? w.look : 'glass',
        size: w.size === 'wide' ? 'wide' : 'normal',
        color: typeof w.color === 'string' && COLOR_RE.test(w.color) ? w.color.toLowerCase() : '',
      });
    }
    for (const w of d.widgets) if (!seen.has(w.id)) widgets.push(w);
    return { sections, widgets };
  }

  const home = () => ctx.settings.home;

  function commit({ pane = true } = {}) {
    ctx.settings.home = normalize(ctx.settings.home);
    ctx.save();
    applySections();
    ctx.render();
    if (pane) renderPane();
  }

  function widget(id) { return home().widgets.find((w) => w.id === id); }

  function updateWidget(id, patch) {
    const w = widget(id);
    if (!w) return false;
    Object.assign(w, patch);
    commit();
    return true;
  }

  /** Moves a widget to a new position in the order (clamped to the ends). */
  function move(id, to) {
    const list = home().widgets;
    const from = list.findIndex((w) => w.id === id);
    if (from < 0) return;
    const target = Math.max(0, Math.min(list.length - 1, to));
    if (target === from) return;
    const [w] = list.splice(from, 1);
    list.splice(target, 0, w);
    commit();
  }

  function setSection(id, on) {
    if (id === 'widgets') ctx.settings.dashboard = !!on;
    else home().sections[id] = !!on;
    commit();
    const sync = document.getElementById('set-dashboard');
    if (sync) sync.checked = ctx.settings.dashboard;
  }

  function sectionOn(id) { return id === 'widgets' ? !!ctx.settings.dashboard : home().sections[id] !== false; }

  function applySections() {
    const s = home().sections;
    for (const id of ['nt-greeting', 'nt-clock', 'nt-mood']) { const n = document.getElementById(id); if (n) n.hidden = !s.clock; }
    const map = { 'nt-search': s.search, 'nt-links': s.links, 'nt-themes': s.themes };
    for (const [id, on] of Object.entries(map)) { const n = document.getElementById(id); if (n) n.hidden = !on; }
  }

  function reset() {
    ctx.settings.home = defaults();
    ctx.settings.dashboard = true;
    selected = null;
    commit();
    const sync = document.getElementById('set-dashboard');
    if (sync) sync.checked = true;
    ctx.toast('Home reset to the original layout');
  }

  /* ---------------------------------------------------------------- edit mode */
  function setEditing(on) {
    on = !!on;
    if (on === editing) { if (on) renderPane(); return; }
    editing = on;
    document.body.classList.toggle('home-editing', on);
    const label = document.querySelector('#nt-customize span');
    if (label) label.textContent = on ? 'Done' : 'Customize';
    if (!on) selected = null;
    fitCanvas();
    ctx.render();
    if (on) renderPane();
  }

  /* While editing, the new tab is shown whole, scaled into the space left of the panel, so what you
   * arrange is exactly what you will get (rather than a squeezed, re-flowed version of it). */
  function fitCanvas() {
    const nt = document.getElementById('newtab');
    const stage = document.getElementById('stage');
    if (!nt || !stage) return;
    if (!editing) { nt.style.removeProperty('--home-scale'); return; }
    const drawer = document.getElementById('drawer');
    const stageBox = stage.getBoundingClientRect();
    // From layout, not the on-screen box: the panel may still be sliding in.
    const panelLeft = drawer ? window.innerWidth - 8 - drawer.offsetWidth : window.innerWidth;
    const room = Math.min(stageBox.width, panelLeft - stageBox.left) - 32;
    const scale = Math.max(0.5, Math.min(1, room / stageBox.width));
    nt.style.setProperty('--home-scale', scale.toFixed(3));
  }
  window.addEventListener('resize', () => { if (editing) fitCanvas(); });

  function select(id) {
    selected = selected === id ? null : id;
    renderPane();
    ctx.render();
    if (selected) {
      const row = document.querySelector(`[data-testid="home-widget-${selected}"]`);
      if (row) row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }

  /* ---------------------------------------------------------------- pane */
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function editorHtml(w) {
    const look = LOOKS.map((l) => `<button class="look-tile look-${l.id}${w.look === l.id ? ' active' : ''}" role="radio" aria-checked="${w.look === l.id}"
        data-testid="home-look-${w.id}-${l.id}" data-look="${l.id}" style="${w.color ? `--accent:${w.color}` : ''}">
        <span class="look-sample" aria-hidden="true"><i></i><i></i></span><span class="look-name">${l.name}</span></button>`).join('');
    const size = SIZES.map((sz) => `<button class="seg-btn${w.size === sz.id ? ' active' : ''}" role="radio" aria-checked="${w.size === sz.id}"
        data-testid="home-size-${w.id}-${sz.id}" data-size="${sz.id}">${sz.name}</button>`).join('');
    const colors = ctx.colors.map((c) => `<button class="swatch${c === w.color ? ' active' : ''}${c ? '' : ' theme'}" role="radio" aria-checked="${c === w.color}"
        aria-label="${c || 'Theme colour'}" data-testid="home-color-${w.id}-${c ? c.slice(1) : 'theme'}" data-color="${c}" style="--sw:${c || 'transparent'}"></button>`).join('');
    return `<div class="hw-editor" data-testid="home-editor-${w.id}">
      <div class="hw-label">Look</div>
      <div class="look-grid" role="radiogroup" aria-label="${esc(byIdMap.get(w.id).name)} look">${look}</div>
      <div class="hw-label">Size</div>
      <div class="seg seg-wide" role="radiogroup" aria-label="${esc(byIdMap.get(w.id).name)} size">${size}</div>
      <div class="hw-label">Colour</div>
      <div class="swatches" role="radiogroup" aria-label="${esc(byIdMap.get(w.id).name)} colour">${colors}</div>
      <button class="hw-all" data-testid="home-look-all" data-look="${w.look}">Use the ${LOOKS.find((l) => l.id === w.look).name.toLowerCase()} look on every widget</button>
    </div>`;
  }

  function renderPane() {
    const pane = $('#pane-home');
    if (!pane || !ctx) return;
    const h = home();
    const n = h.widgets.length;
    const offNote = ctx.isNewTab() ? '' : '<p class="hint-line home-note" data-testid="home-open-newtab">Open a new tab to see your changes as you make them.</p>';
    pane.innerHTML = `
      <p class="pane-lead">Arrange your new tab. Drag widgets on the page or in the list, and pick a look for each one.</p>
      ${offNote}
      <div class="field"><label>Show on home</label>
        <div class="home-sections">${SECTIONS.map((sec) => `
          <label class="home-sec"><span>${sec.name}</span>
            <input type="checkbox" class="switch" data-section="${sec.id}" data-testid="home-section-${sec.id}" ${sectionOn(sec.id) ? 'checked' : ''} /></label>`).join('')}
        </div></div>
      <div class="field"><label>Widgets <span class="hint">${h.widgets.filter((w) => w.on).length} of ${n} shown</span></label>
        <ol class="hw-list" data-testid="home-widget-list">${h.widgets.map((w, i) => {
          const meta = byIdMap.get(w.id);
          const open = selected === w.id;
          return `<li class="hw-item${open ? ' open' : ''}${w.on ? '' : ' off'}" data-id="${w.id}">
            <div class="hw-row" data-testid="home-widget-${w.id}" draggable="true">
              <span class="hw-grip" aria-hidden="true"></span>
              <button class="hw-main" data-testid="home-widget-${w.id}-edit" aria-expanded="${open}">
                <span class="hw-dot" style="${w.color ? `--sw:${w.color}` : ''}"></span>
                <span class="hw-text"><b>${meta.name}</b><span>${LOOKS.find((l) => l.id === w.look).name}${w.size === 'wide' ? ' · Wide' : ''}${w.on ? '' : ' · Hidden'}</span></span>
              </button>
              <button class="icon-btn small hw-move" data-dir="-1" data-testid="home-widget-${w.id}-up" aria-label="Move ${meta.name} earlier" ${i === 0 ? 'disabled' : ''}>${window.AuraIcons.chevronUp}</button>
              <button class="icon-btn small hw-move" data-dir="1" data-testid="home-widget-${w.id}-down" aria-label="Move ${meta.name} later" ${i === n - 1 ? 'disabled' : ''}>${window.AuraIcons.chevronDown}</button>
              <input type="checkbox" class="switch" data-testid="home-widget-${w.id}-on" aria-label="Show ${meta.name}" ${w.on ? 'checked' : ''} />
            </div>
            ${open ? editorHtml(w) : ''}
          </li>`;
        }).join('')}</ol></div>
      <div class="field"><button class="pill-btn ghost" data-testid="home-reset">Reset home</button></div>`;

    pane.querySelectorAll('[data-section]').forEach((c) => c.addEventListener('change', () => setSection(c.dataset.section, c.checked)));
    pane.querySelectorAll('.hw-item').forEach((item) => {
      const id = item.dataset.id;
      item.querySelector('.hw-main').addEventListener('click', () => select(id));
      item.querySelectorAll('.hw-move').forEach((b) => b.addEventListener('click', () => {
        move(id, home().widgets.findIndex((w) => w.id === id) + Number(b.dataset.dir));
        const again = document.querySelector(`[data-testid="home-widget-${id}-${b.dataset.dir === '1' ? 'down' : 'up'}"]`);
        if (again && !again.disabled) again.focus();
      }));
      item.querySelector('.switch').addEventListener('change', (e) => updateWidget(id, { on: e.target.checked }));
      item.querySelectorAll('.look-tile').forEach((b) => b.addEventListener('click', () => updateWidget(id, { look: b.dataset.look })));
      item.querySelectorAll('[data-size]').forEach((b) => b.addEventListener('click', () => updateWidget(id, { size: b.dataset.size })));
      item.querySelectorAll('[data-color]').forEach((b) => b.addEventListener('click', () => updateWidget(id, { color: b.dataset.color })));
      const all = item.querySelector('.hw-all');
      if (all) all.addEventListener('click', () => {
        for (const w of home().widgets) w.look = all.dataset.look;
        commit();
        ctx.toast(`Every widget is now ${LOOKS.find((l) => l.id === all.dataset.look).name.toLowerCase()}`);
      });
      wireListDrag(item.querySelector('.hw-row'), id);
    });
    pane.querySelector('[data-testid="home-reset"]').addEventListener('click', reset);
  }

  /* Drag to reorder, shared by the list rows and the cards on the page. */
  let dragId = null;
  function dropPosition(e, node, horizontal) {
    const r = node.getBoundingClientRect();
    return horizontal ? (e.clientX > r.left + r.width / 2 ? 'after' : 'before') : (e.clientY > r.top + r.height / 2 ? 'after' : 'before');
  }
  function wireDrag(node, id, horizontal) {
    node.addEventListener('dragstart', (e) => {
      dragId = id;
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', id);
      requestAnimationFrame(() => node.classList.add('dragging'));
    });
    node.addEventListener('dragend', () => {
      dragId = null;
      document.querySelectorAll('.drop-before, .drop-after, .dragging').forEach((n) => n.classList.remove('drop-before', 'drop-after', 'dragging'));
    });
    node.addEventListener('dragover', (e) => {
      if (!dragId || dragId === id) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      const pos = dropPosition(e, node, horizontal);
      node.classList.toggle('drop-before', pos === 'before');
      node.classList.toggle('drop-after', pos === 'after');
    });
    node.addEventListener('dragleave', () => node.classList.remove('drop-before', 'drop-after'));
    node.addEventListener('drop', (e) => {
      e.preventDefault();
      const from = dragId;
      node.classList.remove('drop-before', 'drop-after');
      if (!from || from === id) return;
      const list = home().widgets;
      const pos = dropPosition(e, node, horizontal);
      const fromIdx = list.findIndex((w) => w.id === from);
      let to = list.findIndex((w) => w.id === id) + (pos === 'after' ? 1 : 0);
      if (fromIdx < to) to -= 1;
      move(from, to);
    });
  }
  const wireListDrag = (row, id) => wireDrag(row, id, false);

  function init(options) {
    ctx = options;
    ctx.settings.home = normalize(ctx.settings.home);
    applySections();
    renderPane();
  }

  window.AuraHome = {
    WIDGETS,
    LOOKS,
    init,
    normalize,
    defaults,
    renderPane,
    applySections,
    setEditing,
    editing: () => editing,
    selected: () => selected,
    select,
    widgets: () => home().widgets,
    meta: (id) => byIdMap.get(id),
    hide: (id) => updateWidget(id, { on: false }),
    show: (id) => updateWidget(id, { on: true }),
    move,
    /** For the page's own cards: drag a card onto another to reorder. */
    wireCardDrag: (node, id) => wireDrag(node, id, true),
    // Validated entry point for tests and the assistant: unknown widgets or values are ignored.
    setWidget: (id, patch) => {
      if (!known(id) || !patch || typeof patch !== 'object') return false;
      const ok = {};
      if (typeof patch.on === 'boolean') ok.on = patch.on;
      if (lookIds.includes(patch.look)) ok.look = patch.look;
      if (patch.size === 'normal' || patch.size === 'wide') ok.size = patch.size;
      if (patch.color === '' || (typeof patch.color === 'string' && COLOR_RE.test(patch.color))) ok.color = patch.color.toLowerCase();
      return Object.keys(ok).length ? updateWidget(id, ok) : false;
    },
    setSection: (id, on) => { if (SECTIONS.some((s) => s.id === id) && typeof on === 'boolean') { setSection(id, on); return true; } return false; },
    reset,
  };
})();
