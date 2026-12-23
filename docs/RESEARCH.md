# Browser research: what Chrome, Safari and others do, and what Harx took

A short survey used to plan Harx's settings. It lists what each browser does well, what Harx now does, and what is still open.

## What the big browsers do well

**Chrome**
- A settings page with a left list of sections and one search box that finds a setting in any section. Sections today: You and Google, Autofill and passwords, Privacy and security, Performance, AI, Appearance, Search engine, Default browser, On startup, Languages.
- "On startup" is a three-way choice: new tab page, continue where you left off, or open specific pages.
- Privacy controls are grouped by how sensitive they are, and site permissions (notifications, location, camera) have a default plus per-site exceptions.
- Native vertical tabs and a full-window reading mode arrived in 2026.

**Safari**
- Tracking protection is on by default, and a **Privacy Report** shows how many trackers were blocked. Stronger fingerprinting protection is opt-in under Advanced.
- Private Browsing adds link-tracking protection, blocks known trackers, and can lock private tabs behind Face ID or Touch ID.
- **Profiles** keep Work and Personal browsing apart (own history, cookies, tab groups).

**Others (Firefox, Arc, Brave)**
- Vertical tabs, split view, command palette, built-in ad and tracker blocking, HTTPS-only mode.

## What Harx already had

Themes, Style Studio, profiles with their own logins (same idea as Safari Profiles), a command palette (Ctrl K), vertical tabs and zen mode in Style, a bookmarks bar, a built-in AI assistant, an email autofill that asks first.

## What this change adds (Settings page, Ctrl+,)

| Idea | From | In Harx |
|---|---|---|
| Sidebar of sections + search across every setting | Chrome | Settings page: You, Appearance, Search & address bar, On startup, Privacy & security, Page & site settings, Default browser, Keyboard shortcuts, About & reset |
| Start-up choice: new tab / continue / specific pages | Chrome | "When Harx opens", with a list of pages (only http/https addresses are accepted) |
| Block trackers by default + a report of what was blocked | Safari | "Block ads and trackers" (built-in host list) and a Privacy report counter |
| HTTPS-only mode | Chrome, Firefox | "Always use secure connections"; addresses on your own network are left alone |
| Global Privacy Control / Do Not Track | Safari, Firefox | Two switches; GPC is on by default |
| Per-permission default | Chrome | Site notifications: allow sites to ask / block all |
| Per-site permissions with Allow / Block prompt and a list to edit | Chrome | Notifications, location, camera, microphone; remembered per site, listed under Page & site settings |
| Clear browsing data with a choice of what | Chrome | History, cookies and site data, cache, each ticked separately |
| Clear data on exit | Chrome, Firefox | "Clear history and site data when Harx starts" (runs at the next start, before tabs open) |
| Sleep unused tabs (Memory Saver) | Chrome | Performance section: on by default, after 30 min, never-sleep site list, "Sleep other tabs now" |
| Download manager with progress, pause/resume, safe names, warning for risky files | Chrome, Safari | Toolbar button + panel, Settings → Downloads (folder, ask each time) |
| Reader view: clean article, size / font / colour (match theme, light, sepia, dark), reading time | Safari, Chrome, Firefox | Toolbar button, Ctrl+Alt+R, palette; Settings → Appearance. Article shown in an isolated, script-free view |
| Translate page: on-device, in place, offer bar, show original | Chrome, Safari, Edge | Toolbar button, palette; engine is the local brain / Ollama; text only, never markup |
| Sync across computers | Chrome, Safari, Firefox | Settings → Sync; encrypted file in a folder you choose (no server); bookmarks, quick links, settings, zoom |
| Zoom remembered per site; spell-check on/off and language | Chrome, Firefox, Safari | Settings → Page & site settings |
| Password manager: save and fill offers, generator, master password, auto-lock | Chrome, Safari, Firefox (primary password) | Ctrl+Shift+L; vault encrypted in the main process; exact-origin fill |
| Split view: two tabs side by side with a draggable divider | Safari, Edge, Vivaldi | Toolbar button, Ctrl+Alt+S, palette ("Split with …"); the pane you click owns the address bar |
| Tab groups: name, colour, fold, drag in/out, saved with the session | Chrome, Edge, Safari, Firefox | Right-click a tab or use the palette; the chip leads the group; up to 20 groups |
| Private window with its own empty session | Safari, Chrome, Firefox | Ctrl+Shift+N; nothing saved, forgotten on close; permission answers and downloads are not remembered |
| Default page zoom | Chrome, Safari | New tabs open at the chosen size |
| History in address-bar suggestions can be turned off | Chrome | "Suggest from my history" |
| Make default browser | all | Opens Windows Default apps (Windows only) |
| Reset settings | Chrome | Resets the page's settings, keeps theme, bookmarks, history and accounts |

## Not done yet (candidates, roughly by value)

Every candidate from the first research round is built. Possible next: password sync, passwords in embedded frames, an independent security review.

## Sources

- Chrome settings sections (sidebar listing, Performance, Autofill, Appearance): [Windows Report on the Chrome Settings redesign](https://windowsreport.com/hands-on-chrome-tests-a-settings-redesign-that-moves-familiar-options/), [Google on privacy controls](https://blog.google/products/chrome/more-intuitive-privacy-and-security-controls-chrome/)
- Chrome vertical tabs and reading mode (2026): [Google](https://blog.google/products-and-platforms/products/chrome/new-chrome-productivity-features/), [TechCrunch](https://techcrunch.com/2026/04/07/chrome-is-finally-getting-vertical-tabs/)
- Safari privacy (Intelligent Tracking Prevention, Privacy Report, Advanced Fingerprinting Protection, Private Browsing, Profiles): [Apple Safari privacy](https://apple.com/safari/privacy), [WebKit: Private Browsing 2.0](https://webkit.org/?p=15697), [Apple: Advanced settings](https://support.apple.com/en-au/guide/safari/advanced-ibrw1075/mac), [MacRumors Safari guide](https://www.macrumors.com/guide/ios-17-safari/)
