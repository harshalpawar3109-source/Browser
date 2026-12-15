# Aura — a browser that changes with the weather

Aura is a personal desktop browser (Chromium engine via Electron) whose **whole interface transforms with the theme**:
glass, colours, fonts, corner radius and a living animated backdrop. Pick *Frost* and the browser frosts over
while snow drifts behind the tabs; pick *Neon Noir* and it turns into a synth-wave city. Or let it **follow the
weather outside** — when it snows where you are, Aura turns snowy on its own.

![Glacier theme with the new-tab dashboard](docs/screenshots/glacier.png)

## Themes (12, built in)

| Theme | Feel | Living backdrop |
|---|---|---|
| ❄ **Frost** | icy daylight, italic serif clock | snowfall with crystal flakes |
| ❅ **Glacier** | dark frosted glass over a snowy forest | aerial pine canopy, drifting fog, light snow |
| ✿ **Sakura** | blush pink, soft serif | tumbling cherry petals |
| ◈ **Neon Noir** | cyberpunk, Orbitron, sharp corners | neon rain + synth-wave grid |
| ≋ **Aurora** | polar night | moving aurora curtains + stars |
| ◌ **Abyss** | deep ocean | rising bubbles + light shafts |
| ✦ **Ember** | warm fireside | glowing embers |
| ◠ **Dune** | golden-hour desert | wind-blown sand |
| ❦ **Verdant** | night forest | fireflies (they follow your cursor) + leaves |
| ✧ **Cosmos** | galaxy | parallax stars + shooting stars |
| ☂ **Monsoon** | rain on the glass | slanted rain, ripples, distant lightning |
| ¶ **Paper** | calm and minimal | none — just the page |

| Frost | Neon Noir | Aurora |
|---|---|---|
| ![](docs/screenshots/frost.png) | ![](docs/screenshots/neon.png) | ![](docs/screenshots/aurora.png) |
| **Sakura** | **Ember** | **Cosmos** |
| ![](docs/screenshots/sakura.png) | ![](docs/screenshots/ember.png) | ![](docs/screenshots/cosmos.png) |

Switch with the palette button (or **Ctrl+Shift+K**), or from the strip at the bottom of a new tab — the new theme
sweeps in from where you clicked.

**Automatic themes** (Settings → Automatic theme):

- **Follow the weather outside** — snow → Frost, rain → Monsoon, thunder → Neon Noir, overcast/fog → Glacier,
  clear day → Dune, clear night → Cosmos.
- **Follow the seasons** — winter Frost, spring Sakura, summer Dune, monsoon Monsoon, autumn Ember.
- **Follow the time of day** — dawn Sakura, day Paper, golden hour Dune, evening Ember, night Cosmos.

**Your own wallpaper:** Settings → *Wallpaper for this theme* puts any photo behind that theme's glass and effects.

## The new-tab dashboard

Frosted cards that pick up the current theme:

- **Weather** — live temperature, conditions, high/low and a 12-hour sparkline (hover for each hour).
- **Focus** — up to six tasks for today, saved locally.
- **This week** — pages visited per day, today highlighted.
- **Security** — share of your visits over HTTPS this week, with a warning when some weren't.
- **Top sites** — your most-visited sites, one click to open.

Everything starts empty and fills in from your own browsing; nothing is invented. (The screenshots use sample data.)
Turn it off in Settings → *New-tab dashboard*.

## Browser features

Tabs (drag to reorder, middle-click to close, reopen closed tabs), a smart address bar (URL vs search detection,
history + bookmark suggestions, lock icon for HTTPS), bookmarks bar, find in page, per-tab zoom, themed error
page with retry, session restore, pop-ups open as tabs, full-screen video, and a choice of search engine
(DuckDuckGo, Google, Bing, Brave, Startpage).

| Shortcut | Action |
|---|---|
| Ctrl T / Ctrl W | New / close tab |
| Ctrl Shift T | Reopen closed tab |
| Ctrl L | Address bar |
| Ctrl Tab / Ctrl Shift Tab | Next / previous tab |
| Ctrl 1–9 | Jump to tab (9 = last) |
| Ctrl F | Find in page |
| Ctrl D | Bookmark page (right-click a bookmark to remove) |
| Ctrl + / − / 0 | Zoom |
| Alt ← / Alt → | Back / forward |
| Ctrl Shift K | Theme gallery |
| F11 / F12 | Full screen / DevTools for the chrome |

## Run it

You need [Node.js](https://nodejs.org) **22.12 or newer** (the current Electron will not install on Node 20).
Check with `node -v`. To upgrade on a Mac, use the LTS installer from nodejs.org, `brew install node@22`, or
`nvm install 22` (the repo has an `.nvmrc`). If an earlier `npm install` failed, delete `node_modules` first.

```bash
git clone https://github.com/harshalpawar3109-source/Browser.git
```

```bash
cd Browser
```

```bash
npm install
```

```bash
npm start
```

### Make an installer

```bash
npm run dist:win
```

That produces an installer and a portable `.exe` in `dist/`. Use `npm run dist:mac` on a Mac or
`npm run dist:linux` for an AppImage / .deb.

## Tests

The suite drives the real Electron app with Playwright: 16 end-to-end checks covering boot, all 12 themes and
their effects, theme persistence, the automatic modes, address-bar parsing (positive, negative and boundary
inputs), tabs and shortcuts, bookmarks, the error page, omnibox suggestions and every dashboard card. The weather
tests use mocked Open-Meteo responses, so they run offline.

```bash
npm test
```

On a headless Linux box, wrap it in a virtual display: `xvfb-run -a npm test`.
`node scripts/screenshots.js` regenerates the images in `docs/screenshots`.

## How it's built

```
src/main/main.js        window, hardened <webview> settings, pop-ups → tabs, shortcut forwarding
src/main/preload.js     the small, typed bridge the UI is allowed to use
src/renderer/themes.js  every theme as one object of design tokens (+ season/time/weather mapping)
src/renderer/effects.js the ambient canvas engine (one particle system per theme)
src/renderer/dashboard.js new-tab cards, visit stats, Open-Meteo weather
src/renderer/app.js     tabs, navigation, omnibox, bookmarks, settings, theme switching
```

**Add your own theme:** copy an object in `themes.js`, change the colours, fonts and `effect.type`
(`snow`, `petals`, `neon`, `aurora`, `bubbles`, `embers`, `sand`, `fireflies`, `stars`, `rain`, `pines`, `none`).
It appears in the gallery automatically.

**Free and private by design:**

- Fonts are open-source (SIL OFL) and bundled through `@fontsource`, so nothing is fetched at runtime.
- Weather comes from [Open-Meteo](https://open-meteo.com), which is free and needs no key or account. It is the
  only service the browser's own interface may call: the content-security policy allows its two hosts and
  nothing else.
- History, tasks and stats stay on your machine (Settings → *Clear browsing data* wipes them).
- Web pages run sandboxed, with no Node access.
- Permission prompts such as camera, microphone and location are declined by default.
