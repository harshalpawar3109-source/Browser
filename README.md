# Harx — a browser that changes with the weather

Harx is a personal desktop browser (Chromium engine via Electron) whose **whole interface transforms with the theme**:
glass, colours, fonts, corner radius and a living animated backdrop. Pick *Frost* and the browser frosts over
while snow drifts behind the tabs; pick *Neon Noir* and it turns into a synth-wave city. Or let it **follow the
weather outside** — when it snows where you are, Harx turns snowy on its own.

![Glacier theme with the new-tab dashboard](docs/screenshots/glacier.png)

*Harx was called Aura before. If you used Aura, Harx moves your data across the first time it starts (settings,
bookmarks, sign-ins and the downloaded AI brain).*

## Download

Get the latest version from **[Releases](https://github.com/harshalpawar3109-source/Browser/releases/latest)**. It's free and open source (MIT).

| Your computer | File to download |
|---|---|
| Mac with Apple silicon (M1–M4) | `Harx-…-mac-arm64.dmg` |
| Mac with Intel | `Harx-…-mac-x64.dmg` |
| Windows | `Harx-Setup-….exe` (installer) or `Harx-…-portable.exe` (no install) |
| Linux | `Harx-…-linux-x86_64.AppImage` |

**Opening it the first time.** Harx is an independent project and isn't signed with paid Apple or Microsoft
certificates, so your system will warn you once:

- **macOS:** drag Harx to Applications and open it. When macOS says it can't verify the developer, go to
  **System Settings → Privacy & Security** and click **Open Anyway**. If it says the app is "damaged", run
  `xattr -dr com.apple.quarantine /Applications/Harx.app` in Terminal, then open it again.
- **Windows:** if SmartScreen appears, click **More info → Run anyway**. See *Installing on Windows* below.
- **Linux:** make the AppImage executable (`chmod +x Harx-*.AppImage`) and run it.

### Installing on Windows

**Setup (`Harx-Setup-….exe`)** asks a few things and takes about a minute:

1. **Install for:** *Only for me* needs no administrator rights; *Anyone who uses this computer* asks for them.
2. The license (MIT), then the folder to install into.
3. It adds Harx to the Start menu and the desktop, and to **Settings → Apps** for uninstalling.
4. It lists Harx as a web browser. To make it your default: **Settings → Apps → Default apps → Harx → Set
   default**. Harx never makes itself the default.
5. *Run Harx* at the end opens it. Links from other apps then open as Harx tabs, in the Harx that's already
   running.

Updating: run the newer setup; your data stays. **Uninstalling** (Settings → Apps → Harx → Uninstall) removes the
app, the shortcuts and the browser entry, and asks whether to delete your data too (history, bookmarks,
settings and the downloaded AI brain, which can be several GB). The answer is *No* unless you choose *Yes*.

**Portable (`Harx-…-portable.exe`)** needs no install: put it in any folder (a USB stick works) and run it. It
keeps everything in an **Harx Data** folder next to the .exe; delete both to remove it. It starts more slowly
than the installed version, because it unpacks itself each time.

You need 64-bit Windows 10 or 11. The AI brain runs on your graphics card through Vulkan when it can, and on
the processor otherwise.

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

You always sign in on the provider's own page. Harx never sees your password. The address is kept on this
computer only, as a label for the profile. Removing a profile also deletes its cookies and saved data.

> **About Google sign-in.** Google refuses sign-in ("This browser or app may not be secure") when a browser built
> on Electron pretends to be plain Chrome. So Harx looks like Chrome to ordinary sites, but on Google's sign-in pages
> (`accounts.google.com`, `accounts.youtube.com`) it sends its real identity, which Google accepts. Google can change
> its checks at any time. If it ever blocks you again, sign in to that account in your normal browser and
> [open an issue](https://github.com/harshalpawar3109-source/Browser/issues).

**Email autofill, with permission.** When a secure (https) site shows an email or username box, a bar drops
down over the page offering the addresses saved in your profiles: *Use your email on bank.example.com?* Pick an
address and choose **Fill** (just this once), **Always here** (fills it automatically on this site from then on)
or **Not here** (never asks on this site). Nothing reaches the page until you choose. Insecure (http) pages are
never offered your email. Accounts → *Email autofill* lists every site you've decided on, lets you **Forget** a
choice, and turns the feature off. Harx never fills passwords.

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

## Harx assistant — AI and voice

Press the sparkle button (or **Ctrl J**) to open Harx's assistant beside the page, or just say **“Hey Harx”**.
It controls the browser for you: open sites, search, switch and close tabs, scroll, read and summarise the page,
find text, click a link or button, bookmark, zoom, and change the theme or layout.

![Harx assistant](docs/screenshots/assistant.png)

**Harx's own brain.** The assistant runs an open AI model **inside Harx, on your computer**: no account, no
API key and no AI company in the loop. Open the assistant's settings (the sliders icon), pick a size and press
*Download* once; after that it works offline. Harx suggests the size that suits your computer's memory:

| Size | Model | Download | Good for |
|---|---|---|---|
| Tiny | Qwen 3.5 0.8B | 0.5 GB | browser commands on any computer; weak at questions |
| Small | Qwen 3.5 2B | 1.2 GB | everyday questions, 8 GB computers |
| Balanced | Qwen 3.5 4B | 2.6 GB | the best mix for most computers (16 GB) |
| Large | Qwen 3.5 9B | 5.3 GB | the smartest; 32 GB computers |

The models are [Qwen 3.5](https://huggingface.co/Qwen) (Apache 2.0, multilingual), run by
[llama.cpp](https://github.com/ggml-org/llama.cpp) through [node-llama-cpp](https://node-llama-cpp.withcat.ai):
on Apple silicon's GPU (Metal), on Windows and Linux GPUs through Vulkan, and on the CPU otherwise. Each file is
pinned to an exact revision, size and SHA-256, so a changed or damaged download is deleted instead of used.
Downloads can be paused and resume where they stopped, and a size you don't use can be deleted to free space.
Harx answers in the language you write or speak in.

![Choosing Harx's brain](docs/screenshots/assistant-brain.png)

Already run [Ollama](https://ollama.com)? Choose *My Ollama* in the same settings to use one of your models
instead (`ollama pull qwen3.5:4b` gives the same brain as *Balanced*).

**No AI set up?** Simple commands still work instantly and offline: *open YouTube*, *search for…*, *new tab*,
*close this tab*, *tab 3*, *go back*, *scroll down*, *zoom in*, *bookmark this*, *snowy theme*, *zen mode*,
*vertical tabs*. They never reach an AI even when one is set up.

**Voice.** Click the mic (or **Ctrl Shift Space**) and speak, or turn on *Listen for “Hey Harx”* in the
assistant settings and say *“Hey Harx, open YouTube”*. Speech is turned into text **on your computer** by
OpenAI's Whisper (tiny, English) running in WebAssembly; audio is never uploaded or saved. The model (~40 MB)
downloads once from Hugging Face the first time you use voice, then works offline. With the wake word on, the
microphone stays open (a dot on the mic button shows it) and each sound is checked locally, which costs a
little CPU and battery; turn it off when you don't need it. Replies to spoken requests are read aloud
(switch that off under *Speak replies*).

**Safety rails.** Text on web pages is treated as information, never as instructions. Before the assistant
clicks anything on a page you get an *Allow / Don't* card in the panel (highlighted when the button looks
like paying, transferring, deleting or signing out). It is told never to type passwords, PINs, OTPs or card
details. Web pages can't use the microphone at all; only Harx's own window can.

## The new-tab dashboard

Frosted cards that pick up the current theme:

- **Weather** — live temperature, conditions, high/low and a 12-hour sparkline (hover for each hour).
- **Focus** — up to six tasks for today, saved locally.
- **This week** — pages visited per day, today highlighted.
- **Security** — share of your visits over HTTPS this week, with a warning when some weren't.
- **Top sites** — your most-visited sites, one click to open.

Everything starts empty and fills in from your own browsing; nothing is invented. (The screenshots use sample data.)
Turn it off in Settings → *New-tab dashboard*.

### Customize home

Press **Customize** (top right of the new tab), or find *Customize home* in the Ctrl+K palette. The new tab
shrinks to sit beside the editor, laid out exactly as it will look, so every change shows as you make it.

- **Show or hide** the clock and greeting, search box, quick links, widgets and theme strip.
- **Arrange widgets:** drag a card onto another, drag rows in the list, or use the arrow buttons. Hidden
  widgets wait in a tray under the grid, with a *Show* button each.
- **Give each widget its own look:** *Frosted* (the original glass), *Solid*, *Outline*, *Glow* or *Bare*;
  *Standard* or *Wide* (two columns); and its own colour, or the theme's. One click puts a look on every widget.
- **Reset home** puts everything back. Your layout is saved and survives restarts and theme changes.

![Customize home](docs/screenshots/customize-home.png)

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
| Ctrl , | Settings |
| Ctrl K | Command palette |
| Ctrl Shift K | Theme gallery |
| Ctrl Shift Z | Zen mode |
| Ctrl J | Harx assistant |
| Ctrl Shift Space | Talk to Harx |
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

**After pulling an update, run `npm install` again before `npm start`.** New features can bring new packages
(the assistant added three). `npm start` checks for this first and stops with a clear message, rather than
leaving you with Electron's "Cannot find module" error.

### Make an installer yourself

`npm run dist:mac`, `npm run dist:win` or `npm run dist:linux` builds into `dist/` on your own machine.

Every push also runs the **Windows installer** workflow on GitHub's Windows machines: it builds the setup and
portable exe, attaches them to the run (Actions → *Windows installer* → *Harx-Windows*, kept 30 days), then
installs silently, checks the files, shortcuts, uninstall entry and browser registration, runs the installed
Harx (a link from Windows, a second launch, the real AI brain), uninstalls, and starts the portable app
(`scripts/windows-smoke.js`).

### Publishing a release (maintainers)

Bump `version` in `package.json`, commit, then push a matching tag, for example:

```bash
git tag v1.0.1 && git push origin v1.0.1
```

GitHub Actions runs the tests, builds the macOS, Windows and Linux installers and attaches them to a **draft**
release. Open the Releases page, check it, and press **Publish release**.

## Tests

The suite drives the real Electron app with Playwright: 60 checks (one, real voice, is opt-in).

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
- **Customize home:** opening and closing the editor (button, Esc, palette), hiding and showing widgets from
  the list, the card and the tray, a way back when every widget is hidden, reordering by arrows (stopping at
  both ends) and by drag and drop, looks, sizes and colours on the card, every look on light, dark and neon
  themes, hiding each section, the layout surviving a restart, Reset, and refusing bad input: unknown widgets
  and looks, non-hex colours, a `__proto__` id, and a damaged saved layout.
- **Assistant:** the panel and shortcuts; offline quick commands (what they understand, and what they must leave
  to the AI); settings validation in the main process (unknown providers and brain sizes, `__proto__`, non-local
  Ollama addresses, unsafe model names, over-long and blank questions, asking before the brain is downloaded);
  an old Anthropic key file being deleted; downloading the brain from a local stand-in for Hugging Face (the
  pinned revision, the checksum, pause and resume with a Range request, a tampered file deleted, no disk space,
  no connection, one download at a time, deleting a size); the tool loop through a scripted stand-in engine
  (tools run in the browser, page text marked as data, schema-breaking input such as unknown fields and
  `javascript:` addresses never run, memory across questions, New chat, Stop); the click confirmation, including
  a page that tries to talk the AI into deleting an account; the Ollama loop; the wake-word logic; only Harx's
  window getting the microphone; the `aura-res://` resource scheme refusing anything off its allow-list; and a
  new tab opened from the assistant leaving your cursor in the assistant.
- **Opening links:** a web link on the command line opens as the first tab (other things there, like
  `javascript:` or `file:` addresses, are ignored); a second launch hands its link to the running Harx and exits,
  and without a link opens a new window; the data folder carries the marker the Windows uninstaller checks.
- **Setup check:** `npm start`'s pre-flight check passes on a full install, names each missing package, and
  rejects a Node.js one patch below the minimum.
- **Real brain (opt-in):** `AURA_TEST_LLM=1 AURA_TEST_LLM_DIR=<folder with Qwen3.5-0.8B-Q4_K_M.gguf>` runs the
  Tiny model: it must switch the theme with a tool call and answer a Hindi question in Hindi.
- **Real voice (opt-in):** `AURA_TEST_WHISPER=1` runs local Whisper end to end: synthesized speech
  ([espeak-ng](https://github.com/espeak-ng/espeak-ng)) played into a fake microphone must open a tab, while
  clicks, noise, *“Hey, open the window”* and other talk must not wake Harx. It downloads the speech model once.

The weather and AI tests use local stand-ins (Open-Meteo, Hugging Face downloads, the AI engine, Ollama), so the
suite runs offline.

```bash
npm test
```

On a headless Linux box, wrap it in a virtual display: `xvfb-run -a npm test`.
`node scripts/screenshots.js` regenerates the images in `docs/screenshots`.

## Settings

Press **Ctrl ,** (or the gear, then *All settings…*). Like Chrome, there is a list of sections on the left and a
search box that finds any setting in any section: You, Appearance, Search & address bar, On startup,
Privacy & security, Page & site settings, Default browser, Keyboard shortcuts, About & reset.

- **On startup:** new tab, continue where you left off, or open pages you list.
- **Privacy & security** (ideas from Safari and Chrome): a *Privacy report* counting blocked trackers, ad and
  tracker blocking (on by default), HTTPS-only mode, Global Privacy Control and Do Not Track, a default for site
  notifications, clearing history, cookies and cache separately, and clearing everything at start-up.
- **Performance — sleeping tabs:** a tab you haven't used for a while (30 minutes by default; 5 minutes to 2 hours
  to choose) gives its page back to the system and loads again when you click it. It looks dimmed and italic in
  the tab strip. A tab stays awake while it is the one you're on, still loading, playing sound, has text typed
  into a box, or is on a site you list under *Never sleep these sites*. *Sleep other tabs now* (also in the
  Ctrl K palette) does it immediately. Sleeping tabs are saved with your session like any other tab.
- **Downloads:** the arrow in the toolbar (also *Downloads* in the Ctrl K palette). A download opens the panel
  and shows progress, speed and time left, with *Pause / Resume / Cancel*, then *Open*, *Show in folder* and
  *Remove*. A download that breaks says so and offers *Retry*. Files never overwrite each other (`name (1).ext`),
  names are cleaned so a page cannot write outside your folder, and files that can run code (`.exe`, `.bat`,
  `.dmg`, scripts...) are marked and ask before opening. The list survives restarts; a file you deleted shows
  "File moved or deleted". Choose the folder, or *Ask where to save each file*, in Settings → Downloads. A tab
  that only turned into a download closes itself.
- **Page & site settings:** default zoom for new tabs, and **site permissions**. When a website asks to show
  notifications, know your location, or use your camera or microphone, a bar at the top asks *Allow* or *Block*
  (✕ means "not now"). The answer is remembered for that site (per web address, so `http` and `https` are separate)
  and listed in Settings, where each permission can be set back to *Ask*, changed, or the site removed.
  Note: location needs a Google location key to return a position in Electron-based browsers, so Allow
  may still end with "position unavailable" until a key is added.

- **Passwords** (**Ctrl+Shift+L**, *Passwords* in Ctrl K, or Settings → Privacy & security): when you sign in somewhere,
  Harx asks whether to save the password, and next time a bar offers to fill it. Nothing is filled until you click.
  Everything is encrypted on this computer (AES-256-GCM, key made from your master password with scrypt) and locks
  itself after 10 minutes idle and when the computer sleeps or locks. A password is only ever filled on the exact site
  it was saved for (https only), private windows never save, and pages cannot reach the vault.
  **A forgotten master password cannot be recovered**; the only option is to erase the vault.
  One vault is shared by all profiles. Sign-in boxes inside embedded frames are not handled yet.
- **Zoom per site and spell-check**: a site you zoom (Ctrl + / −) opens that way next time; Settings → Page & site settings
  forgets them, switches spell-check off, or picks its language (the dictionary is downloaded once from Google).
- **Sync** (Settings → Sync): pick a folder that OneDrive, Google Drive or Dropbox already copies between your computers
  (or a USB stick), set one passphrase, and do the same on the other computer. Bookmarks, quick links, settings and zoom
  levels are merged through one encrypted file. There is no Harx server or account. Passwords and history are not synced.
  Harx cannot recover the passphrase.
- **Translate page** (globe button in the toolbar, or *Translate this page* / *Translate page to …* in Ctrl K): turns the
  page into your language using Harx's own on-device brain (or your Ollama model). Nothing is sent to a translation
  company. Text is swapped in place, so links and layout stay; code, form fields and `translate="no"` text are left alone.
  A bar offers a translation for pages in another language (never automatic), has *Stop* and *Show original*, and lets you
  pick another language. Settings → Page & site settings picks the target language and the offer.
- **Reader view** (book-page button, **Ctrl+Alt+R**, or *Reader view* in Ctrl K): shows the page's article in a calm
  column without menus and ads, with reading time, text size (14–28 px), serif or sans-serif, and light, sepia, dark
  or *match the theme*. Your choices are kept (also under Settings → Appearance). Esc or *Back to page* returns.
  The article is shown in a separate view that cannot run scripts or reach Harx, and links in it open as tabs.
  A page that is not an article says so. It is read on your computer with Mozilla's Readability; nothing is sent anywhere.
- **Split view** (the two-panes button, **Ctrl+Alt+S**, or *Split view* / *Split with …* in Ctrl K): puts a New Tab
  beside the page you are on, or beside any open tab. Click a pane to use it; the address bar, back/forward and
  shortcuts follow it. Drag the divider (20–80%), use the arrow keys on it, or double-click to centre it. Switching
  to another tab hides the pair and coming back restores it; closing either tab ends the split. Tabs in a split
  never go to sleep. It is not kept across restarts.

- **Tab groups:** right-click a tab → *Add to new group*, then name it and pick a colour (also in Ctrl K: *Group this
  tab*, *Fold all tab groups*). The group's tabs sit together under a coloured chip; click the chip to fold the group
  away (the tab you are on stays visible), right-click it to rename, recolour, *Ungroup* or *Close group*. Drag a tab
  onto a grouped tab to join that group. Up to 20 groups; they are saved with your session.
- **Private window** (**Ctrl+Shift+N**, *New private window* in Ctrl K, or Settings → Privacy): a window with its own
  empty session and a *Private* badge. Cookies, logins and cache live in memory and are erased when the window
  closes; history, bookmarks, tabs and settings changes are never written to disk; an Allow/Block answer to a site is
  used once and not remembered; its downloads are kept out of the downloads list (the files themselves are yours).
  It does not hide what you do from websites, your network or your employer, and it does not make you anonymous.

The research behind it, and what is still on the list, is in [docs/RESEARCH.md](docs/RESEARCH.md).

## Privacy

Harx has no Harx account, cloud sync, analytics or telemetry. History, bookmarks, tasks, stats and the email
addresses you add as profiles are stored only on your computer. Sign-in happens on each provider's own page. The only service the interface itself contacts is Open-Meteo, and only after you enter a city.

The assistant's AI runs on your computer, so your questions, your tabs and the pages it reads for you never
leave it. The only downloads are the model files themselves (once, from Hugging Face). Voice is transcribed
locally too. Conversations aren't saved.

## How it's built

```
src/main/main.js        window, hardened <webview> settings, pop-ups → tabs, shortcut forwarding
src/main/preload.js     the small, typed bridge the UI is allowed to use
src/renderer/themes.js  every theme as one object of design tokens (+ season/time/weather mapping)
src/renderer/effects.js the ambient canvas engine (one particle system per theme)
src/renderer/dashboard.js new-tab cards, visit stats, Open-Meteo weather
src/renderer/home.js    Customize home: sections, widget order, looks, sizes, colours, edit mode
src/renderer/profiles.js  accounts → profiles (own storage prefix + own cookie partition per profile)
src/renderer/style.js   Style Studio: layout, density, corners, frost, accent, zen
src/renderer/sound.js   live Web Audio soundscapes, one per effect
src/renderer/palette.js the Ctrl+K command palette
src/renderer/autofill.js  email autofill: detects email boxes, asks in a bar, remembers per-site choices
src/renderer/app.js     tabs, navigation, omnibox, bookmarks, settings, accounts pane, theme switching
src/main/brain.js       Harx's own AI: the model catalog, checked + resumable downloads, llama.cpp sessions
src/main/ai.js          the assistant: tool definitions + validation, the built-in brain or Ollama, settings
src/main/resources.js   aura-res:// — serves the speech runtime and caches the Whisper model on disk
src/renderer/assistant.js the side panel, the browser tools the AI uses, offline quick commands
src/renderer/voice.js   mic capture, voice-activity detection, "Hey Harx", spoken replies
src/renderer/voice-worker.js Whisper speech-to-text in a worker (transformers.js + WebAssembly)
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
