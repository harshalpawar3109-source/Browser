/* Aura Style Studio: personal layout and finish on top of any theme.
 * Layout (top tabs / vertical sidebar), density, corner style, frost (glass blur), accent colour,
 * Zen mode (chrome hides until you reach for it) and ambient sound.
 */
(function () {
  'use strict';

  const ACCENTS = ['', '#6db4ff', '#a98bff', '#ff5fa2', '#ff7a2f', '#f5c84b', '#3ddc97', '#2dd4bf', '#e5e7eb'];
  const CORNERS = {
    soft: { r: 22, sm: 14, lg: 26 },
    square: { r: 3, sm: 2, lg: 4 },
  };
  let ctx = null; // { settings, save, reapplyTheme, toast }

  const $ = (s) => document.querySelector(s);

  function onAccentText(hex) {
    const n = parseInt(hex.slice(1), 16);
    const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    return L > 0.45 ? '#0b0d12' : '#ffffff';
  }

  /** Called by the app right after a theme's tokens are applied: personal overrides win. */
  function afterTheme() {
    const s = ctx.settings;
    const root = document.documentElement.style;
    if (s.accent) {
      root.setProperty('--accent', s.accent);
      root.setProperty('--on-accent', onAccentText(s.accent));
      root.setProperty('--accent-2', `color-mix(in srgb, ${s.accent} 55%, white)`);
      root.setProperty('--glow', `color-mix(in srgb, ${s.accent} 45%, transparent)`);
    }
    const c = CORNERS[s.corners];
    if (c) {
      root.setProperty('--radius', `${c.r}px`);
      root.setProperty('--radius-sm', `${c.sm}px`);
      root.setProperty('--radius-lg', `${c.lg}px`);
    }
    root.setProperty('--blur', `${s.blur}px`);
  }

  function applyLayout() {
    const s = ctx.settings;
    const body = document.body;
    body.classList.toggle('layout-vertical', s.layout === 'vertical');
    body.classList.toggle('density-compact', s.density === 'compact');
    body.classList.toggle('zen', !!s.zen);
    body.classList.remove('zen-peek');
    // Window buttons live with the tabs on top, and at the end of the toolbar in vertical layout.
    const controls = $('#win-controls');
    const home = s.layout === 'vertical' ? $('#toolbar') : $('#tabbar');
    if (controls.parentElement !== home) home.append(controls);
    document.documentElement.dataset.layout = s.layout;
    window.dispatchEvent(new Event('resize'));
  }

  function set(patch, message) {
    Object.assign(ctx.settings, patch);
    ctx.save();
    applyLayout();
    ctx.reapplyTheme();
    render();
    if (message) ctx.toast(message);
  }

  /* ---------------------------------------------------------------- zen mode */
  let hideTimer = null;
  function wireZen() {
    const peek = () => { clearTimeout(hideTimer); if (document.body.classList.contains('zen')) document.body.classList.add('zen-peek'); };
    const leave = () => {
      clearTimeout(hideTimer);
      hideTimer = setTimeout(() => {
        const hovering = ['#tabbar', '#toolbar', '#bookmarks-bar', '#suggestions'].some((sel) => { const el = $(sel); return el && el.matches(':hover'); });
        const typing = document.activeElement && document.activeElement.id === 'address';
        if (!hovering && !typing) document.body.classList.remove('zen-peek');
      }, 500);
    };
    document.querySelectorAll('.zen-hot').forEach((z) => z.addEventListener('pointerenter', peek));
    ['#tabbar', '#toolbar', '#bookmarks-bar'].forEach((sel) => {
      $(sel).addEventListener('pointerenter', peek);
      $(sel).addEventListener('pointerleave', leave);
    });
    $('#address').addEventListener('focus', peek);
    $('#address').addEventListener('blur', leave);
  }

  function toggleZen() {
    set({ zen: !ctx.settings.zen }, ctx.settings.zen ? 'Zen off' : 'Zen mode — move to the top edge to bring the toolbar back');
  }

  /* ---------------------------------------------------------------- pane */
  function segmented(name, options, value, onPick) {
    return `<div class="seg seg-wide" role="radiogroup" aria-label="${name}">${options.map(([v, label]) =>
      `<button class="seg-btn${v === value ? ' active' : ''}" role="radio" aria-checked="${v === value}" data-testid="style-${name}-${v}" data-v="${v}">${label}</button>`).join('')}</div>`;
  }

  function render() {
    const pane = $('#pane-style');
    if (!pane || !ctx) return;
    const s = ctx.settings;
    pane.innerHTML = `
      <p class="pane-lead">Make any theme yours. These stay put when you switch themes.</p>
      <div class="field"><label>Layout</label>${segmented('layout', [['top', 'Tabs on top'], ['vertical', 'Vertical sidebar']], s.layout)}
        <p class="hint-line">The sidebar fits more tabs and suits wide screens.</p></div>
      <div class="field"><label>Density</label>${segmented('density', [['comfortable', 'Comfortable'], ['compact', 'Compact']], s.density)}</div>
      <div class="field"><label>Corners</label>${segmented('corners', [['theme', 'Theme'], ['soft', 'Soft'], ['square', 'Square']], s.corners)}</div>
      <div class="field"><label for="style-blur">Frost <span class="hint" id="style-blur-val">${s.blur}px</span></label>
        <input id="style-blur" data-testid="style-blur" type="range" min="0" max="48" step="2" value="${s.blur}" /></div>
      <div class="field"><label>Accent</label>
        <div class="swatches" role="radiogroup" aria-label="Accent colour">${ACCENTS.map((a) =>
          `<button class="swatch${a === s.accent ? ' active' : ''}${a ? '' : ' theme'}" role="radio" aria-checked="${a === s.accent}" aria-label="${a || 'Theme accent'}" data-testid="style-accent-${a ? a.slice(1) : 'theme'}" data-accent="${a}" style="--sw:${a || 'transparent'}"></button>`).join('')}</div></div>
      <div class="field row"><label for="style-zen">Zen mode <span class="hint">Ctrl Shift Z</span></label>
        <input id="style-zen" data-testid="style-zen" type="checkbox" class="switch" ${s.zen ? 'checked' : ''} /></div>
      <div class="field row"><label for="style-sound">Ambient sound <span class="hint">rain, wind, fire… made live</span></label>
        <input id="style-sound" data-testid="style-sound" type="checkbox" class="switch" ${s.sound ? 'checked' : ''} /></div>
      <div class="field"><label for="style-volume">Volume</label>
        <input id="style-volume" data-testid="style-volume" type="range" min="0.05" max="1" step="0.05" value="${s.volume}" ${s.sound ? '' : 'disabled'} /></div>`;

    pane.querySelectorAll('.seg[role=radiogroup] .seg-btn').forEach((b) => b.addEventListener('click', () => {
      const key = b.dataset.testid.split('-')[1];
      set({ [key]: b.dataset.v });
    }));
    pane.querySelectorAll('.swatch').forEach((b) => b.addEventListener('click', () => set({ accent: b.dataset.accent })));
    const blur = pane.querySelector('#style-blur');
    blur.addEventListener('input', () => {
      ctx.settings.blur = Number(blur.value);
      pane.querySelector('#style-blur-val').textContent = `${blur.value}px`;
      document.documentElement.style.setProperty('--blur', `${blur.value}px`);
    });
    blur.addEventListener('change', () => ctx.save());
    pane.querySelector('#style-zen').addEventListener('change', toggleZen);
    pane.querySelector('#style-sound').addEventListener('change', (e) => {
      set({ sound: e.target.checked }, e.target.checked ? 'Ambient sound on' : 'Ambient sound off');
    });
    const vol = pane.querySelector('#style-volume');
    vol.addEventListener('input', () => { ctx.settings.volume = Number(vol.value); ctx.reapplyTheme(); });
    vol.addEventListener('change', () => ctx.save());
  }

  function init(options) {
    ctx = options;
    applyLayout();
    wireZen();
    render();
  }

  window.AuraStyle = {
    ACCENTS,
    onAccentText,
    DEFAULTS: { layout: 'top', density: 'comfortable', corners: 'theme', blur: 22, accent: '', zen: false, sound: false, volume: 0.4 },
    init,
    afterTheme,
    toggleZen,
    setLayout: (layout) => set({ layout }),
    // Used by the assistant; only these keys, only valid values.
    set: (patch) => {
      const ok = {};
      if (patch.layout === 'top' || patch.layout === 'vertical') ok.layout = patch.layout;
      if (patch.density === 'comfortable' || patch.density === 'compact') ok.density = patch.density;
      if (typeof patch.zen === 'boolean') ok.zen = patch.zen;
      if (typeof patch.sound === 'boolean') ok.sound = patch.sound;
      if (Object.keys(ok).length) set(ok);
    },
    render,
  };
})();
