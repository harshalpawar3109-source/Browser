# Aura — a browser that changes with the weather

Aura is a personal desktop browser (Chromium engine via Electron) whose **whole interface transforms with the theme**:
glass, colours, fonts, corner radius and a living animated backdrop. Pick *Frost* and the browser frosts over
while snow drifts behind the tabs; pick *Neon Noir* and it turns into a synth-wave city. Or let it **follow the
weather outside** — when it snows where you are, Aura turns snowy on its own.

![Glacier theme with the new-tab dashboard](docs/screenshots/glacier.png)

## Download

Get the latest version from **[Releases](https://github.com/harshalpawar3109-source/Browser/releases/latest)**. It's free and open source (MIT).

| Your computer | File to download |
|---|---|
| Mac with Apple silicon (M1–M4) | `Aura-…-mac-arm64.dmg` |
| Mac with Intel | `Aura-…-mac-x64.dmg` |
| Windows | `Aura-…-win-x64.exe` (installer) or `Aura-…-win-portable.exe` (no install) |
| Linux | `Aura-…-linux-x86_64.AppImage` |

**Opening it the first time.** Aura is an independent project and isn't signed with paid Apple or Microsoft
certificates, so your system will warn you once:

- **macOS:** drag Aura to Applications and open it. When macOS says it can't verify the developer, go to
  **System Settings → Privacy & Security** and click **Open Anyway**. If it says the app is "damaged", run
  `xattr -dr com.apple.quarantine /Applications/Aura.app` in Terminal, then open it again.
- **Windows:** if SmartScreen appears, click **More info → Run anyway**.
- **Linux:** make the AppImage executable (`chmod +x Aura-*.AppImage`) and run it.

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

## Accounts and profiles

Add any email account, including Google, Microsoft (Outlook, Hotmail, Live, or work and school), Apple iCloud,
Yahoo, Proton, Zoho or any other address. Open the avatar at the end of the toolbar, then **Accounts**:

- **Separate profile (default):** the account gets its own window, with its own cookies and logins, bookmarks,
  history, dashboard and theme. You can stay signed in to a personal Gmail and a work Outlook at the same time,
  side by side.
- **Same profile:** the provider's sign-in page opens in a new tab of the current window.

You always sign in on the provider's own page. Aura never sees your password. The address is kept on this
computer only, as a label for the profile. Removing a profile also deletes its cookies and saved data.

> **About Google sign-in.** Google refuses sign-in ("This browser or app may not be secure") when a browser built
> on Electron pretends to be plain Chrome. So Aura looks like Chrome to ordinary sites, but on Google's sign-in pages
> (`accounts.google.com`, `accounts.youtube.com`) it sends its real identity, which Google accepts. Google can change
> its checks at any time. If it ever blocks you again, sign in to that account in your normal browser and
> [open an issue](https://github.com/harshalpawar3109-source/Browser/issues).

**Email autofill, with permission.** When a secure (https) site shows an email or username box, a bar drops
down over the page offering the addresses saved in your profiles: *Use your email on bank.example.com?* Pick an
address and choose **Fill** (just this once), **Always here** (fills it automatically on this site from then on)
or **Not here** (never asks on this site). Nothing reaches the page until you choose. Insecure (http) pages are
never offered your email. Accounts → *Email autofill* lists every site you've decided on, lets you **Forget** a
choice, and turns the feature off. Aura never fills passwords.

![Accounts](docs/screenshots/accounts.png)

## Style Studio

These settings sit on top of any theme and stay when you switch themes (Theme panel → **Style**):

- **Layout:** tabs on top, or a floating glass **vertical sidebar** that fits many more tabs on a wide screen.
- **Density:** comfortable or compact.
- **Corners:** the theme's own, soft and pillowy, or crisp and square.
- **Frost:** how much the glass blurs what's behind it.
- **Accent:** keep the theme's accent colour or pick your own. Text on buttons switches between light and dark
  automatically so it stays readable.
- **Zen mode (Ctrl+Shift+Z):** the browser chrome slides away. Move the pointer to the top edge, or the left edge
  in sidebar layout, and it comes back.
- **Ambient sound:** a quiet soundscape generated live to match the theme. Frost and Glacier get wind, Monsoon
  rain, Ember a crackling fire, Abyss underwater hum, Verdant crickets, Cosmos and Aurora a deep-space drone,
  Neon city hum, Sakura wind chimes and Dune desert wind. It is off by default and has its own volume.

**Command palette (Ctrl+K):** type to jump to an open tab, a bookmark, a page from history, a theme, a profile,
or an action such as *Zen mode*, *Vertical tabs* or *Add an account*.

| Vertical sidebar (Aurora) | Command palette |
|---|---|
| ![](docs/screenshots/vertical-aurora.png) | ![](docs/screenshots/palette.png) |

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
| Ctrl K | Command palette |
| Ctrl Shift K | Theme gallery |
| Ctrl Shift Z | Zen mode |
| F11 / F12 | Full screen / DevTools for the chrome |

## Run from source (developers)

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

### Make an installer yourself

`npm run dist:mac`, `npm run dist:win` or `npm run dist:linux` builds into `dist/` on your own machine.

### Publishing a release (maintainers)

Bump `version` in `package.json`, commit, then push a matching tag, for example:

```bash
git tag v1.0.1 && git push origin v1.0.1
```

GitHub Actions runs the tests, builds the macOS, Windows and Linux installers and attaches them to a **draft**
release. Open the Releases page, check it, and press **Publish release**.

## Tests

The suite drives the real Electron app with Playwright: 28 end-to-end checks.

- **Core:** boot, all 12 themes and their effects, theme persistence, and the automatic modes.
- **Browsing:** address-bar parsing (positive, negative and boundary inputs), tabs and shortcuts, bookmarks, the
  error page, omnibox suggestions and every dashboard card.
- **Accounts:** the clean user agent, the real identity on Google's sign-in pages only (tested with a local HTTPS
  stand-in for Google), rejection of invalid email addresses, a separate account getting its own
  window, storage and cookie partition, and the main process refusing an unknown partition.
- **Email autofill:** the bar asks before anything is filled, *Fill* works once only, *Always here* and
  *Not here* are remembered, *Forget* undoes a choice, and nothing is offered on insecure pages, pages without an
  email box, or when the feature is off.
- **Style:** Style Studio settings surviving a restart, the Ctrl+K palette, Zen mode and the ambient-sound mapping.

The weather tests use mocked Open-Meteo responses, so the suite runs offline.

```bash
npm test
```

On a headless Linux box, wrap it in a virtual display: `xvfb-run -a npm test`.
`node scripts/screenshots.js` regenerates the images in `docs/screenshots`.

## Privacy

Aura has no Aura account, cloud sync, analytics or telemetry. History, bookmarks, tasks, stats and the email
addresses you add as profiles are stored only on your computer. Sign-in happens on each provider's own page. The only service the interface itself contacts is Open-Meteo, and only after you enter a city.

## How it's built

```
src/main/main.js        window, hardened <webview> settings, pop-ups → tabs, shortcut forwarding
src/main/preload.js     the small, typed bridge the UI is allowed to use
src/renderer/themes.js  every theme as one object of design tokens (+ season/time/weather mapping)
src/renderer/effects.js the ambient canvas engine (one particle system per theme)
src/renderer/dashboard.js new-tab cards, visit stats, Open-Meteo weather
src/renderer/profiles.js  accounts → profiles (own storage prefix + own cookie partition per profile)
src/renderer/style.js   Style Studio: layout, density, corners, frost, accent, zen
src/renderer/sound.js   live Web Audio soundscapes, one per effect
src/renderer/palette.js the Ctrl+K command palette
src/renderer/autofill.js  email autofill: detects email boxes, asks in a bar, remembers per-site choices
src/renderer/app.js     tabs, navigation, omnibox, bookmarks, settings, accounts pane, theme switching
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
