/* Aura new-tab dashboard: weather, focus tasks, this-week activity, secure-browsing gauge, top sites.
 * Visual language: frosted cards floating over the theme backdrop, one accent hue per chart,
 * values in text colour, honest empty states. Weather comes from Open-Meteo (free, no API key).
 */
(function () {
  'use strict';

  const SVG = 'http://www.w3.org/2000/svg';
  const DAY = 86400000;
  const WEATHER_TTL = 20 * 60 * 1000;

  let ctx = null; // { store, settings, navigate, openSettings, onWeather, onAccentText, customize }
  let visits = [];
  let tasks = [];
  let weather = null; // { city, country, temp, code, isDay, wind, hourly: [{t, v}], hi, lo, fetched }

  /* ------------------------------------------------------------------ helpers */
  function h(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else if (k === 'html') node.innerHTML = v;
      else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v === true ? '' : v);
    }
    for (const c of [].concat(children)) if (c !== null && c !== undefined && c !== false) node.append(c);
    return node;
  }
  function s(tag, attrs = {}, children = []) {
    const node = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) node.setAttribute(k, v);
    for (const c of [].concat(children)) if (c) node.append(c);
    return node;
  }
  const startOfDay = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x.getTime(); };

  /** Bar path anchored to the baseline with a 4px rounded data-end. */
  function barPath(x, y, w, hgt, r = 4) {
    if (hgt <= 0) return '';
    const rr = Math.min(r, w / 2, hgt);
    return `M${x},${y + hgt}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + hgt}Z`;
  }

  function tooltip(card) {
    let tip = card.querySelector('.dash-tip');
    if (!tip) { tip = h('div', { class: 'dash-tip', role: 'tooltip' }); card.append(tip); }
    return {
      show(text, x, y) {
        tip.textContent = text;
        tip.style.left = `${x}px`;
        tip.style.top = `${y}px`;
        tip.classList.add('show');
      },
      hide() { tip.classList.remove('show'); },
    };
  }

  function card(id, title, sub, pill, body) {
    return h('article', { class: `dash-card dash-${id}`, 'data-testid': `dash-${id}` }, [
      h('header', { class: 'dash-head' }, [
        h('h3', { text: title }),
        pill ? h('span', { class: 'dash-pill', text: pill, 'data-testid': `dash-${id}-pill` }) : null,
      ]),
      sub ? h('p', { class: 'dash-sub', text: sub }) : null,
      body,
    ]);
  }

  /* ------------------------------------------------------------------ visits */
  function recordVisit(url) {
    let u;
    try { u = new URL(url); } catch { return; }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return;
    visits.push({ ts: Date.now(), host: u.hostname.replace(/^www\./, ''), secure: u.protocol === 'https:' });
    const cutoff = Date.now() - 30 * DAY;
    visits = visits.filter((v) => v.ts >= cutoff).slice(-5000);
    ctx.store.set('visits', visits);
    scheduleRender();
  }

  function weekStats() {
    const today = startOfDay(Date.now());
    const days = Array.from({ length: 7 }, (_, i) => {
      const start = today - (6 - i) * DAY;
      return { start, count: 0, label: new Date(start).toLocaleDateString([], { weekday: 'short' }) };
    });
    const since = days[0].start;
    const hosts = new Map();
    let secure = 0;
    let total = 0;
    for (const v of visits) {
      if (v.ts < since) continue;
      const idx = Math.min(6, Math.floor((v.ts - since) / DAY));
      days[idx].count++;
      total++;
      if (v.secure) secure++;
      hosts.set(v.host, (hosts.get(v.host) || 0) + 1);
    }
    const top = [...hosts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
    return { days, total, secure, top };
  }

  /* ------------------------------------------------------------------ weather */
  const WMO = [
    [[0], 'Clear', 'clear'], [[1], 'Mostly clear', 'clear'], [[2], 'Partly cloudy', 'cloud'], [[3], 'Overcast', 'cloud'],
    [[45, 48], 'Fog', 'fog'], [[51, 53, 55, 56, 57], 'Drizzle', 'rain'], [[61, 63, 65, 66, 67], 'Rain', 'rain'],
    [[71, 73, 75, 77], 'Snow', 'snow'], [[80, 81, 82], 'Showers', 'rain'], [[85, 86], 'Snow showers', 'snow'],
    [[95, 96, 99], 'Thunderstorm', 'storm'],
  ];
  function describe(code) {
    const row = WMO.find(([codes]) => codes.includes(code));
    return row ? { label: row[1], kind: row[2] } : { label: 'Unknown', kind: 'cloud' };
  }

  let weatherSeq = 0;
  async function fetchWeather(force = false) {
    const seq = ++weatherSeq; // only the newest request may write: a slow old one must not win
    const city = (ctx.settings.city || '').trim();
    if (!city) { weather = null; scheduleRender(); return; }
    const cached = ctx.store.get('weather', null);
    if (!force && cached && cached.query === city && Date.now() - cached.fetched < WEATHER_TTL) {
      weather = cached;
      scheduleRender();
      ctx.onWeather(weather);
      return;
    }
    try {
      const geo = await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=1&language=en&format=json&name=${encodeURIComponent(city)}`).then((r) => r.json());
      const place = geo && geo.results && geo.results[0];
      if (!place) throw new Error(`No place called “${city}”`);
      const q = new URLSearchParams({
        latitude: place.latitude, longitude: place.longitude, timezone: 'auto', forecast_days: '2',
        current: 'temperature_2m,weather_code,is_day,wind_speed_10m', hourly: 'temperature_2m',
        daily: 'temperature_2m_max,temperature_2m_min',
      });
      const data = await fetch(`https://api.open-meteo.com/v1/forecast?${q}`).then((r) => r.json());
      if (seq !== weatherSeq) return;
      const nowIso = data.current.time.slice(0, 13);
      const start = Math.max(0, data.hourly.time.findIndex((t) => t.slice(0, 13) === nowIso));
      weather = {
        query: city,
        city: place.name,
        country: place.country_code || place.country || '',
        temp: data.current.temperature_2m,
        code: data.current.weather_code,
        isDay: !!data.current.is_day,
        wind: data.current.wind_speed_10m,
        hi: data.daily.temperature_2m_max[0],
        lo: data.daily.temperature_2m_min[0],
        hourly: data.hourly.time.slice(start, start + 12).map((t, i) => ({ t, v: data.hourly.temperature_2m[start + i] })),
        fetched: Date.now(),
      };
      ctx.store.set('weather', weather);
      ctx.onWeather(weather);
    } catch (err) {
      if (seq !== weatherSeq) return;
      weather = { error: /fetch/i.test(err.message) ? 'Can’t reach the weather service right now.' : err.message, query: city };
    }
    scheduleRender();
  }

  /* ------------------------------------------------------------------ cards */
  function weatherCard() {
    if (!ctx.settings.city) {
      return card('weather', 'Weather', 'Live, free, no account', null, h('div', { class: 'dash-empty' }, [
        h('p', { text: 'Add your city to see the sky — and let Aura theme itself to it.' }),
        h('button', { class: 'dash-link', text: 'Set city', 'data-testid': 'dash-weather-setup', onclick: () => ctx.openSettings('set-city') }),
      ]));
    }
    if (!weather || weather.query !== ctx.settings.city) {
      return card('weather', 'Weather', ctx.settings.city, null, h('div', { class: 'dash-empty' }, [h('p', { class: 'dash-loading', text: 'Reading the sky…' })]));
    }
    if (weather.error) {
      return card('weather', 'Weather', ctx.settings.city, null, h('div', { class: 'dash-empty' }, [
        h('p', { text: weather.error, 'data-testid': 'dash-weather-error' }),
        h('button', { class: 'dash-link', text: 'Retry', onclick: () => fetchWeather(true) }),
      ]));
    }
    const d = describe(weather.code);
    const body = h('div', { class: 'wx' }, [
      h('div', { class: 'wx-now' }, [
        h('span', { class: 'wx-temp', text: `${Math.round(weather.temp)}°`, 'data-testid': 'dash-weather-temp' }),
        h('span', { class: 'wx-meta' }, [
          h('b', { text: d.label, 'data-testid': 'dash-weather-label' }),
          h('span', { text: `H ${Math.round(weather.hi)}°  ·  L ${Math.round(weather.lo)}°` }),
        ]),
      ]),
      sparkline(weather.hourly),
    ]);
    return card('weather', 'Weather', `${weather.city}${weather.country ? `, ${weather.country}` : ''}`, `${Math.round(weather.wind)} km/h`, body);
  }

  function sparkline(points) {
    const W = 220; const H = 54; const pad = 6;
    const wrap = h('div', { class: 'spark' });
    if (!points || points.length < 2) return wrap;
    const vals = points.map((p) => p.v);
    const min = Math.min(...vals); const max = Math.max(...vals);
    const span = max - min || 1;
    const x = (i) => pad + (i * (W - pad * 2)) / (points.length - 1);
    const y = (v) => pad + (H - pad * 2) * (1 - (v - min) / span);
    const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join('');
    const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%', height: H, preserveAspectRatio: 'none', role: 'img', 'aria-label': `Temperature next ${points.length} hours, ${Math.round(min)}° to ${Math.round(max)}°` }, [
      s('defs', {}, [s('linearGradient', { id: 'spark-fill', x1: 0, y1: 0, x2: 0, y2: 1 }, [
        s('stop', { offset: '0', 'stop-color': 'var(--accent)', 'stop-opacity': '0.35' }),
        s('stop', { offset: '1', 'stop-color': 'var(--accent)', 'stop-opacity': '0' }),
      ])]),
      s('path', { d: `${line}L${x(points.length - 1)},${H}L${x(0)},${H}Z`, fill: 'url(#spark-fill)' }),
      s('path', { d: line, fill: 'none', stroke: 'var(--accent)', 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke' }),
    ]);
    const cross = h('span', { class: 'spark-cross' });
    const dot = h('span', { class: 'spark-dot' });
    wrap.append(svg, cross, dot);
    const place = (i) => {
      const r = wrap.getBoundingClientRect();
      const px = (x(i) / W) * r.width;
      const py = (y(points[i].v) / H) * r.height;
      dot.style.transform = `translate(${px}px, ${py}px)`;
      cross.style.transform = `translateX(${px}px)`;
      return { px, py };
    };
    requestAnimationFrame(() => place(0));
    wrap.addEventListener('pointermove', (e) => {
      const r = wrap.getBoundingClientRect();
      const i = Math.max(0, Math.min(points.length - 1, Math.round(((e.clientX - r.left) / r.width) * (points.length - 1))));
      const { px, py } = place(i);
      wrap.classList.add('hover');
      const hour = new Date(points[i].t).toLocaleTimeString([], { hour: 'numeric' });
      tooltip(wrap.closest('.dash-card')).show(`${i === 0 ? 'Now' : hour} · ${Math.round(points[i].v)}°`, px + wrap.offsetLeft, py + wrap.offsetTop - 10);
    });
    wrap.addEventListener('pointerleave', () => { wrap.classList.remove('hover'); place(0); tooltip(wrap.closest('.dash-card')).hide(); });
    return wrap;
  }

  function tasksCard() {
    const done = tasks.filter((t) => t.done).length;
    const save = () => { ctx.store.set('tasks', tasks); render(); };
    const list = h('ul', { class: 'tasks', 'data-testid': 'dash-tasks-list' }, tasks.map((t, i) => h('li', { class: t.done ? 'done' : '' }, [
      h('button', { class: 'task-check', 'aria-label': t.done ? 'Mark as not done' : 'Mark as done', 'aria-pressed': String(t.done), 'data-testid': `task-check-${i}`, onclick: () => { t.done = !t.done; save(); } }),
      h('span', { class: 'task-text', text: t.text }),
      h('button', { class: 'task-del', 'aria-label': 'Delete task', text: '×', onclick: () => { tasks.splice(i, 1); save(); } }),
    ])));
    const input = h('input', {
      class: 'task-input', type: 'text', maxlength: '80', placeholder: tasks.length >= 6 ? 'Six is plenty — finish one first' : 'Add a focus task…',
      'data-testid': 'dash-task-input', disabled: tasks.length >= 6,
      onkeydown: (e) => {
        if (e.key !== 'Enter') return;
        const text = e.target.value.trim();
        if (!text) return;
        tasks.push({ text, done: false });
        save();
        requestAnimationFrame(() => { const el = document.querySelector('[data-testid="dash-task-input"]'); if (el) el.focus(); });
      },
    });
    const body = h('div', { class: 'tasks-wrap' }, [tasks.length ? list : h('p', { class: 'dash-quiet', text: 'What matters today?' }), input]);
    return card('tasks', 'Focus', 'Today', tasks.length ? `${done}/${tasks.length} done` : null, body);
  }

  function weekCard(stats, wide = false) {
    const W = wide ? 520 : 240; const H = 96; const base = H - 18; const top = 22;
    const max = Math.max(1, ...stats.days.map((d) => d.count));
    const slot = W / 7; const bw = wide ? 22 : 14;
    const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%', height: H, role: 'img', 'aria-label': `Pages visited per day, last 7 days: ${stats.days.map((d) => `${d.label} ${d.count}`).join(', ')}` });
    svg.append(s('line', { x1: 0, x2: W, y1: base + 0.5, y2: base + 0.5, stroke: 'var(--border)', 'stroke-width': 1 }));
    const cardEl = card('week', 'This week', 'Pages visited per day', `${stats.total} total`, h('div', { class: 'week-chart' }, svg));
    const tip = () => tooltip(cardEl);
    stats.days.forEach((d, i) => {
      const today = i === 6;
      const hgt = d.count ? Math.max(4, ((base - top) * d.count) / max) : 0;
      const x = i * slot + (slot - bw) / 2;
      if (hgt) svg.append(s('path', { d: barPath(x, base - hgt, bw, hgt), fill: 'var(--accent)', 'fill-opacity': today ? 1 : 0.38, 'data-testid': `week-bar-${i}` }));
      else svg.append(s('rect', { x, y: base - 2, width: bw, height: 2, rx: 1, fill: 'var(--border)' }));
      svg.append(s('text', { x: x + bw / 2, y: H - 3, 'text-anchor': 'middle', class: `axis${today ? ' today' : ''}` }, [document.createTextNode(today ? 'Today' : d.label.slice(0, 2))]));
      const hit = s('rect', { x: i * slot, y: 0, width: slot, height: H, fill: 'transparent' });
      hit.addEventListener('pointerenter', () => {
        const r = svg.getBoundingClientRect();
        const scale = r.width / W;
        tip().show(`${today ? 'Today' : d.label} · ${d.count} page${d.count === 1 ? '' : 's'}`, svg.parentElement.offsetLeft + (x + bw / 2) * scale, svg.parentElement.offsetTop + (base - hgt - 8) * (r.height / H));
      });
      hit.addEventListener('pointerleave', () => tip().hide());
      svg.append(hit);
    });
    if (!stats.total) cardEl.append(h('p', { class: 'dash-overlay-note', text: 'Browse a little — your week shows up here.' }));
    return cardEl;
  }

  function secureCard(stats) {
    const pct = stats.total ? Math.round((stats.secure / stats.total) * 100) : null;
    const R = 52; const cx = 70; const cy = 66; const len = Math.PI * R;
    const arc = `M${cx - R},${cy} A${R},${R} 0 0 1 ${cx + R},${cy}`;
    const svg = s('svg', { viewBox: '0 0 140 76', width: '100%', height: 84, role: 'img', 'aria-label': pct === null ? 'No visits yet' : `${pct}% of visits used HTTPS` }, [
      s('path', { d: arc, fill: 'none', stroke: 'var(--border)', 'stroke-width': 9, 'stroke-linecap': 'round' }),
      pct ? s('path', { d: arc, fill: 'none', stroke: 'var(--accent)', 'stroke-width': 9, 'stroke-linecap': 'round', 'stroke-dasharray': `${(len * pct) / 100} ${len}`, class: 'gauge-val' }) : null,
    ]);
    const insecure = stats.total - stats.secure;
    const body = h('div', { class: 'gauge' }, [
      svg,
      h('div', { class: 'gauge-num' }, [
        h('span', { class: 'gauge-big', text: pct === null ? '—' : `${pct}%`, 'data-testid': 'dash-secure-value' }),
        h('span', { class: 'gauge-cap', text: pct === null ? 'no visits yet' : 'over HTTPS' }),
      ]),
    ]);
    const pill = pct === null ? null : insecure ? `${insecure} not secure` : 'All secure';
    const c = card('secure', 'Security', 'HTTPS · last 7 days', pill, body);
    if (insecure) c.querySelector('.dash-pill').classList.add('warn');
    return c;
  }

  function topCard(stats) {
    const max = stats.top.length ? stats.top[0][1] : 1;
    const body = stats.top.length
      ? h('ol', { class: 'top-list', 'data-testid': 'dash-top-list' }, stats.top.map(([host, n], i) => h('li', {
        title: `Open ${host}`,
        onclick: () => ctx.navigate(`https://${host}`),
      }, [
        h('span', { class: 'top-host', text: host }),
        h('span', { class: 'top-count', text: String(n) }),
        h('span', { class: 'top-bar' }, h('i', { style: `width:${Math.max(6, (n / max) * 100)}%;opacity:${i === 0 ? 1 : 0.55}` })),
      ])))
      : h('div', { class: 'dash-empty' }, [h('p', { text: 'Your most-visited sites will rank here.' })]);
    return card('top', 'Top sites', 'Visits, last 7 days', null, body);
  }

  /* ------------------------------------------------------------------ render */
  let renderQueued = false;
  function scheduleRender() {
    if (renderQueued) return;
    renderQueued = true;
    requestAnimationFrame(() => { renderQueued = false; render(); });
  }

  const BUILDERS = {
    weather: () => weatherCard(),
    tasks: () => tasksCard(),
    week: (stats, w) => weekCard(stats, w.size === 'wide'),
    secure: (stats) => secureCard(stats),
    top: (stats) => topCard(stats),
  };

  /** Applies the widget's saved look, size and colour to its card. */
  function dress(cardEl, w) {
    cardEl.classList.add(`look-${w.look}`);
    if (w.size === 'wide') cardEl.classList.add('wide');
    cardEl.dataset.look = w.look;
    if (w.color) {
      cardEl.style.setProperty('--accent', w.color);
      cardEl.style.setProperty('--on-accent', ctx.onAccentText(w.color));
      cardEl.style.setProperty('--glow', `color-mix(in srgb, ${w.color} 45%, transparent)`);
    }
  }

  /** In edit mode each shown card gets a handle and a Hide button, and can be dragged onto another. */
  function editChrome(cardEl, w) {
    const Home = window.AuraHome;
    const name = Home.meta(w.id).name;
    cardEl.classList.add('editing');
    if (Home.selected() === w.id) cardEl.classList.add('selected');
    cardEl.setAttribute('draggable', 'true');
    cardEl.setAttribute('aria-label', `${name} widget. Drag to move, or click to change its look.`);
    cardEl.addEventListener('click', () => Home.select(w.id));
    Home.wireCardDrag(cardEl, w.id);
    cardEl.append(h('div', { class: 'dash-edit' }, [
      h('span', { class: 'dash-grip', 'aria-hidden': 'true' }),
      h('button', {
        class: 'dash-edit-btn',
        'data-testid': `dash-${w.id}-toggle`,
        text: 'Hide',
        'aria-label': `Hide ${name}`,
        onclick: (e) => { e.stopPropagation(); Home.hide(w.id); },
      }),
    ]));
  }

  /** Hidden widgets wait in a tray under the grid while editing, so the grid above is exactly the result. */
  function hiddenTray(hidden) {
    const Home = window.AuraHome;
    return h('div', { class: 'dash-tray', 'data-testid': 'dash-hidden-tray' }, [
      h('span', { class: 'dash-tray-label', text: 'Hidden' }),
      ...hidden.map((w) => h('button', {
        class: 'dash-tray-chip',
        'data-testid': `dash-${w.id}-toggle`,
        'aria-label': `Show ${Home.meta(w.id).name}`,
        onclick: () => Home.show(w.id),
      }, [h('span', { text: Home.meta(w.id).name }), h('b', { text: 'Show' })])),
    ]);
  }

  function render() {
    const root = document.getElementById('nt-dash');
    if (!root || !ctx) return;
    root.hidden = !ctx.settings.dashboard;
    document.getElementById('newtab').classList.toggle('with-dash', !!ctx.settings.dashboard);
    if (!ctx.settings.dashboard) return;
    const Home = window.AuraHome;
    const editing = Home.editing();
    const focused = document.activeElement && document.activeElement.dataset.testid === 'dash-task-input' ? document.activeElement.value : null;
    const stats = weekStats();
    const shown = Home.widgets().filter((w) => w.on);
    const hidden = Home.widgets().filter((w) => !w.on);
    const cards = shown.map((w) => {
      const cardEl = BUILDERS[w.id](stats, w);
      dress(cardEl, w);
      if (editing) editChrome(cardEl, w);
      return cardEl;
    });
    // Columns follow what is shown, so two widgets don't sit in a five-column grid.
    const span = Math.max(1, shown.reduce((n, w) => n + (w.size === 'wide' ? 2 : 1), 0));
    root.style.setProperty('--cols-lg', String(Math.min(5, span)));
    root.style.setProperty('--cols-md', String(Math.min(3, span)));
    root.style.setProperty('--cols-sm', String(Math.min(2, span)));
    root.classList.toggle('editing', editing);
    const extra = [];
    if (!cards.length) {
      extra.push(h('div', { class: 'dash-none', 'data-testid': 'dash-none' }, [
        h('p', { text: editing ? 'Every widget is hidden. Show one below.' : 'Every widget is hidden.' }),
        editing ? null : h('button', { class: 'dash-link', text: 'Customize home', onclick: () => ctx.customize() }),
      ]));
    }
    if (editing && hidden.length) extra.push(hiddenTray(hidden));
    root.replaceChildren(...cards, ...extra);
    if (focused !== null) {
      const el = root.querySelector('[data-testid="dash-task-input"]');
      if (el) { el.value = focused; el.focus(); }
    }
  }

  function init(options) {
    ctx = options;
    visits = ctx.store.get('visits', []);
    tasks = ctx.store.get('tasks', []);
    const cached = ctx.store.get('weather', null);
    if (cached && cached.query === ctx.settings.city) weather = cached;
    render();
    fetchWeather();
    setInterval(() => fetchWeather(), WEATHER_TTL);
  }

  window.AuraDashboard = {
    init,
    render,
    recordVisit,
    refreshWeather: (force) => fetchWeather(force),
    weather: () => weather,
    describe,
  };
})();
