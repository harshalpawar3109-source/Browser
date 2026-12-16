/* Harx theme registry.
 * Every visual decision for a theme lives here: window backdrop, glass recipe, text and accent
 * colours, font pairing, corner radius and the ambient effect drawn behind the chrome.
 * app.js maps these tokens onto CSS custom properties, so adding a theme is one object.
 */
(function () {
  'use strict';

  const THEMES = [
    {
      id: 'frost',
      name: 'Frost',
      glyph: '❄',
      mood: 'Crisp air. Clear mind.',
      scheme: 'light',
      bg: 'radial-gradient(120% 80% at 80% -10%, #f4fbff 0%, rgba(244,251,255,0) 55%),' +
          'radial-gradient(90% 70% at 0% 110%, #5b88b8 0%, rgba(91,136,184,0) 60%),' +
          'linear-gradient(180deg, #c3dcef 0%, #93b8da 55%, #6a93bf 100%)',
      glass: 'rgba(255, 255, 255, 0.42)',
      glassHi: 'rgba(255, 255, 255, 0.72)',
      field: 'rgba(255, 255, 255, 0.66)',
      border: 'rgba(255, 255, 255, 0.75)',
      text: '#0e2a45',
      dim: '#3c5e80',
      accent: '#1f6fc2',
      onAccent: '#ffffff',
      accent2: '#7cc3ff',
      glow: 'rgba(160, 215, 255, 0.55)',
      shadow: 'rgba(20, 55, 95, 0.28)',
      fontUi: "'Quicksand', system-ui, sans-serif",
      fontDisplay: "'Cormorant Garamond', Georgia, serif",
      displayWeight: 300,
      displayStyle: 'italic',
      radius: 14,
      effect: { type: 'snow' },
    },
    {
      id: 'glacier',
      name: 'Glacier',
      glyph: '❅',
      mood: 'Above the snowline.',
      scheme: 'dark',
      bg: 'radial-gradient(80% 60% at 70% 20%, #2b3f57 0%, rgba(43,63,87,0) 70%),' +
          'linear-gradient(180deg, #121c28 0%, #18242f 55%, #0d141d 100%)',
      glass: 'rgba(20, 28, 40, 0.56)',
      glassHi: 'rgba(30, 41, 56, 0.74)',
      field: 'rgba(12, 18, 27, 0.62)',
      border: 'rgba(205, 228, 255, 0.14)',
      text: '#eaf2fb',
      dim: '#a3b4c8',
      accent: '#6db4ff',
      onAccent: '#04203d',
      accent2: '#bfe0ff',
      glow: 'rgba(109, 180, 255, 0.35)',
      shadow: 'rgba(0, 0, 0, 0.55)',
      fontUi: "'Inter', system-ui, sans-serif",
      fontDisplay: "'Outfit', system-ui, sans-serif",
      displayWeight: 200,
      displayStyle: 'normal',
      radius: 18,
      effect: { type: 'pines' },
    },
    {
      id: 'sakura',
      name: 'Sakura',
      glyph: '✿',
      mood: 'Soft light, slow petals.',
      scheme: 'light',
      bg: 'radial-gradient(80% 60% at 15% 0%, #fff6f0 0%, rgba(255,246,240,0) 60%),' +
          'radial-gradient(70% 60% at 100% 100%, #f2a7c3 0%, rgba(242,167,195,0) 65%),' +
          'linear-gradient(160deg, #fde9ef 0%, #f9d3df 50%, #f1b9cd 100%)',
      glass: 'rgba(255, 250, 252, 0.48)',
      glassHi: 'rgba(255, 255, 255, 0.8)',
      field: 'rgba(255, 255, 255, 0.7)',
      border: 'rgba(255, 255, 255, 0.85)',
      text: '#47182b',
      dim: '#86445f',
      accent: '#c93370',
      onAccent: '#ffffff',
      accent2: '#ff9fc4',
      glow: 'rgba(255, 150, 190, 0.5)',
      shadow: 'rgba(120, 30, 70, 0.22)',
      fontUi: "'Lexend', system-ui, sans-serif",
      fontDisplay: "'Fraunces', Georgia, serif",
      displayWeight: 300,
      displayStyle: 'italic',
      radius: 18,
      effect: { type: 'petals' },
    },
    {
      id: 'neon',
      name: 'Neon Noir',
      glyph: '◈',
      mood: 'The city never logs off.',
      scheme: 'dark',
      bg: 'radial-gradient(70% 60% at 0% 100%, rgba(255,40,190,0.42) 0%, rgba(255,40,190,0) 60%),' +
          'radial-gradient(60% 50% at 100% 0%, rgba(0,230,255,0.28) 0%, rgba(0,230,255,0) 60%),' +
          'linear-gradient(180deg, #08060f 0%, #0d0a1a 60%, #160a24 100%)',
      glass: 'rgba(16, 11, 30, 0.6)',
      glassHi: 'rgba(42, 22, 66, 0.82)',
      field: 'rgba(8, 6, 16, 0.72)',
      border: 'rgba(255, 61, 201, 0.38)',
      text: '#f4ecff',
      dim: '#b2a3d1',
      accent: '#ff3dc9',
      onAccent: '#12051a',
      accent2: '#19f0ff',
      glow: 'rgba(255, 61, 201, 0.55)',
      shadow: 'rgba(0, 0, 0, 0.6)',
      fontUi: "'Space Grotesk', system-ui, sans-serif",
      fontDisplay: "'Orbitron', 'Space Grotesk', sans-serif",
      displayWeight: 500,
      displayStyle: 'normal',
      radius: 4,
      effect: { type: 'neon' },
    },
    {
      id: 'aurora',
      name: 'Aurora',
      glyph: '≋',
      mood: 'Look up. The sky is moving.',
      scheme: 'dark',
      bg: 'radial-gradient(90% 60% at 50% 120%, #0f3b3f 0%, rgba(15,59,63,0) 65%),' +
          'linear-gradient(180deg, #030814 0%, #071327 45%, #0a2030 100%)',
      glass: 'rgba(8, 20, 34, 0.5)',
      glassHi: 'rgba(22, 48, 66, 0.78)',
      field: 'rgba(4, 12, 24, 0.62)',
      border: 'rgba(110, 255, 210, 0.22)',
      text: '#e6fbf5',
      dim: '#98c4bb',
      accent: '#3ef0b0',
      onAccent: '#032018',
      accent2: '#9d8bff',
      glow: 'rgba(62, 240, 176, 0.45)',
      shadow: 'rgba(0, 0, 0, 0.55)',
      fontUi: "'Outfit', system-ui, sans-serif",
      fontDisplay: "'Outfit', system-ui, sans-serif",
      displayWeight: 200,
      displayStyle: 'normal',
      radius: 16,
      effect: { type: 'aurora' },
    },
    {
      id: 'abyss',
      name: 'Abyss',
      glyph: '◌',
      mood: 'Deep water, quiet focus.',
      scheme: 'dark',
      bg: 'radial-gradient(80% 50% at 50% -10%, rgba(64,190,230,0.45) 0%, rgba(64,190,230,0) 60%),' +
          'linear-gradient(180deg, #0b4466 0%, #062a45 40%, #031628 75%, #020b16 100%)',
      glass: 'rgba(4, 34, 58, 0.5)',
      glassHi: 'rgba(12, 66, 98, 0.78)',
      field: 'rgba(2, 20, 36, 0.62)',
      border: 'rgba(120, 225, 255, 0.24)',
      text: '#e2f7ff',
      dim: '#93c3d6',
      accent: '#35d6ec',
      onAccent: '#02202a',
      accent2: '#6e95ff',
      glow: 'rgba(53, 214, 236, 0.45)',
      shadow: 'rgba(0, 6, 16, 0.6)',
      fontUi: "'Lexend', system-ui, sans-serif",
      fontDisplay: "'Fraunces', Georgia, serif",
      displayWeight: 200,
      displayStyle: 'normal',
      radius: 20,
      effect: { type: 'bubbles' },
    },
    {
      id: 'ember',
      name: 'Ember',
      glyph: '✦',
      mood: 'Warm hands, sharp ideas.',
      scheme: 'dark',
      bg: 'radial-gradient(90% 55% at 50% 115%, rgba(255,110,30,0.55) 0%, rgba(255,110,30,0) 65%),' +
          'radial-gradient(50% 40% at 90% 0%, rgba(140,30,10,0.45) 0%, rgba(140,30,10,0) 70%),' +
          'linear-gradient(180deg, #120604 0%, #1e0a05 55%, #2c1006 100%)',
      glass: 'rgba(34, 13, 6, 0.56)',
      glassHi: 'rgba(70, 28, 12, 0.8)',
      field: 'rgba(20, 8, 4, 0.66)',
      border: 'rgba(255, 150, 80, 0.26)',
      text: '#fff1e5',
      dim: '#d6ab90',
      accent: '#ff7a2f',
      onAccent: '#2a0d02',
      accent2: '#ffc35c',
      glow: 'rgba(255, 122, 47, 0.5)',
      shadow: 'rgba(0, 0, 0, 0.6)',
      fontUi: "'Inter', system-ui, sans-serif",
      fontDisplay: "'DM Serif Display', Georgia, serif",
      displayWeight: 400,
      displayStyle: 'normal',
      radius: 12,
      effect: { type: 'embers' },
    },
    {
      id: 'dune',
      name: 'Dune',
      glyph: '◠',
      mood: 'Golden hour, all day.',
      scheme: 'light',
      bg: 'radial-gradient(60% 50% at 85% 5%, #fff4d6 0%, rgba(255,244,214,0) 60%),' +
          'radial-gradient(120% 60% at 30% 120%, #b86b34 0%, rgba(184,107,52,0) 60%),' +
          'linear-gradient(180deg, #f5dfbc 0%, #e8bf88 55%, #d29a5e 100%)',
      glass: 'rgba(255, 244, 226, 0.48)',
      glassHi: 'rgba(255, 250, 240, 0.82)',
      field: 'rgba(255, 249, 238, 0.72)',
      border: 'rgba(255, 255, 255, 0.6)',
      text: '#3a210c',
      dim: '#7a5232',
      accent: '#b4501a',
      onAccent: '#ffffff',
      accent2: '#e08a3c',
      glow: 'rgba(255, 190, 110, 0.5)',
      shadow: 'rgba(100, 55, 15, 0.25)',
      fontUi: "'Outfit', system-ui, sans-serif",
      fontDisplay: "'Syne', system-ui, sans-serif",
      displayWeight: 700,
      displayStyle: 'normal',
      radius: 22,
      effect: { type: 'sand' },
    },
    {
      id: 'verdant',
      name: 'Verdant',
      glyph: '❦',
      mood: 'Fireflies after the rain.',
      scheme: 'dark',
      bg: 'radial-gradient(70% 50% at 20% 0%, rgba(90,160,80,0.35) 0%, rgba(90,160,80,0) 60%),' +
          'radial-gradient(80% 60% at 100% 110%, rgba(20,80,50,0.7) 0%, rgba(20,80,50,0) 60%),' +
          'linear-gradient(180deg, #08160f 0%, #0b2117 55%, #0f2d1e 100%)',
      glass: 'rgba(10, 30, 20, 0.55)',
      glassHi: 'rgba(28, 60, 38, 0.8)',
      field: 'rgba(5, 18, 12, 0.64)',
      border: 'rgba(170, 230, 120, 0.22)',
      text: '#ecf8e8',
      dim: '#a5c4a0',
      accent: '#a5e25f',
      onAccent: '#0d2108',
      accent2: '#f3e46b',
      glow: 'rgba(200, 240, 110, 0.4)',
      shadow: 'rgba(0, 0, 0, 0.55)',
      fontUi: "'Lexend', system-ui, sans-serif",
      fontDisplay: "'Cormorant Garamond', Georgia, serif",
      displayWeight: 500,
      displayStyle: 'italic',
      radius: 16,
      effect: { type: 'fireflies' },
    },
    {
      id: 'cosmos',
      name: 'Cosmos',
      glyph: '✧',
      mood: 'Infinite tabs, infinite space.',
      scheme: 'dark',
      bg: 'radial-gradient(50% 45% at 80% 20%, rgba(140,80,255,0.35) 0%, rgba(140,80,255,0) 70%),' +
          'radial-gradient(45% 40% at 10% 85%, rgba(240,90,180,0.25) 0%, rgba(240,90,180,0) 70%),' +
          'radial-gradient(40% 35% at 45% 55%, rgba(60,120,255,0.18) 0%, rgba(60,120,255,0) 70%),' +
          'linear-gradient(180deg, #04030c 0%, #070519 100%)',
      glass: 'rgba(14, 11, 34, 0.5)',
      glassHi: 'rgba(38, 30, 80, 0.78)',
      field: 'rgba(6, 5, 18, 0.66)',
      border: 'rgba(180, 160, 255, 0.24)',
      text: '#eeebff',
      dim: '#aaa3d6',
      accent: '#a98bff',
      onAccent: '#140a33',
      accent2: '#f47fc0',
      glow: 'rgba(169, 139, 255, 0.5)',
      shadow: 'rgba(0, 0, 0, 0.6)',
      fontUi: "'Space Grotesk', system-ui, sans-serif",
      fontDisplay: "'Syne', system-ui, sans-serif",
      displayWeight: 500,
      displayStyle: 'normal',
      radius: 16,
      effect: { type: 'stars' },
    },
    {
      id: 'monsoon',
      name: 'Monsoon',
      glyph: '☂',
      mood: 'Rain on the glass. Chai on the desk.',
      scheme: 'dark',
      bg: 'radial-gradient(80% 50% at 50% -10%, rgba(150,180,200,0.3) 0%, rgba(150,180,200,0) 60%),' +
          'linear-gradient(180deg, #1a232b 0%, #23313b 55%, #2d3f4a 100%)',
      glass: 'rgba(30, 42, 52, 0.5)',
      glassHi: 'rgba(56, 74, 88, 0.8)',
      field: 'rgba(16, 24, 30, 0.6)',
      border: 'rgba(190, 220, 240, 0.2)',
      text: '#e9f1f6',
      dim: '#a9bccb',
      accent: '#62b8ff',
      onAccent: '#06223a',
      accent2: '#9fd8c8',
      glow: 'rgba(98, 184, 255, 0.4)',
      shadow: 'rgba(0, 0, 0, 0.5)',
      fontUi: "'Inter', system-ui, sans-serif",
      fontDisplay: "'DM Serif Display', Georgia, serif",
      displayWeight: 400,
      displayStyle: 'italic',
      radius: 12,
      effect: { type: 'rain' },
    },
    {
      id: 'paper',
      name: 'Paper',
      glyph: '¶',
      mood: 'Nothing but the page.',
      scheme: 'light',
      bg: 'linear-gradient(180deg, #f6f3ec 0%, #efeadf 100%)',
      glass: 'rgba(255, 255, 255, 0.62)',
      glassHi: 'rgba(255, 255, 255, 0.95)',
      field: 'rgba(255, 255, 255, 0.9)',
      border: 'rgba(31, 29, 26, 0.12)',
      text: '#1f1d1a',
      dim: '#6b665d',
      accent: '#d9480f',
      onAccent: '#ffffff',
      accent2: '#2b6cb0',
      glow: 'rgba(217, 72, 15, 0.18)',
      shadow: 'rgba(40, 30, 10, 0.14)',
      fontUi: "'Inter', system-ui, sans-serif",
      fontDisplay: "'Fraunces', Georgia, serif",
      displayWeight: 300,
      displayStyle: 'normal',
      radius: 10,
      effect: { type: 'none' },
    },
  ];

  const byId = Object.fromEntries(THEMES.map((t) => [t.id, t]));

  /** Theme that matches the season (Indian calendar feel: winter, spring, summer, monsoon, autumn). */
  function seasonalTheme(date = new Date()) {
    const m = date.getMonth(); // 0 = Jan
    if (m === 11 || m <= 1) return 'frost';
    if (m <= 3) return 'sakura';
    if (m <= 5) return 'dune';
    if (m <= 8) return 'monsoon';
    return 'ember';
  }

  /** Theme that matches the time of day. */
  function daytimeTheme(date = new Date()) {
    const h = date.getHours();
    if (h >= 5 && h < 8) return 'sakura';   // dawn
    if (h >= 8 && h < 16) return 'paper';   // day
    if (h >= 16 && h < 19) return 'dune';   // golden hour
    if (h >= 19 && h < 22) return 'ember';  // evening
    return 'cosmos';                        // night
  }

  /** Theme that matches the weather outside (WMO weather code from Open-Meteo). */
  function weatherTheme(code, isDay) {
    if ([71, 73, 75, 77, 85, 86].includes(code)) return 'frost';
    if ([95, 96, 99].includes(code)) return 'neon';
    if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return 'monsoon';
    if ([3, 45, 48].includes(code)) return 'glacier';
    return isDay ? 'dune' : 'cosmos';
  }

  /** CSS custom properties for a theme (also used for gallery previews). */
  function cssVars(t) {
    return {
      '--bg': t.bg,
      '--glass': t.glass,
      '--glass-hi': t.glassHi,
      '--field': t.field,
      '--border': t.border,
      '--text': t.text,
      '--dim': t.dim,
      '--accent': t.accent,
      '--on-accent': t.onAccent,
      '--accent-2': t.accent2,
      '--glow': t.glow,
      '--shadow': t.shadow,
      '--font-ui': t.fontUi,
      '--font-display': t.fontDisplay,
      '--display-weight': String(t.displayWeight),
      '--display-style': t.displayStyle,
      '--radius': `${t.radius}px`,
      '--radius-sm': `${Math.max(3, Math.round(t.radius * 0.6))}px`,
      '--radius-lg': `${Math.round(t.radius * 1.15)}px`,
    };
  }

  window.AuraThemes = { list: THEMES, byId, seasonalTheme, daytimeTheme, weatherTheme, cssVars };
})();
