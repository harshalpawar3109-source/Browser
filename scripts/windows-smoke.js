// Checks the built Windows installer and portable app on a real Windows machine (run by CI after the build).
//
//   1. Silent install (just for this user), then check the files, shortcuts, uninstall entry, the browser
//      registration Windows shows under Default apps, and that the AI engine for Windows is inside.
//   2. Run the installed Aura: the window, the assistant, a link passed on the command line opening as a tab, a
//      second launch handing its link to the running Aura, and (with AURA_TEST_LLM_DIR) the real AI brain.
//   3. Silent uninstall: everything removed, the user's data kept.
//   4. The portable app keeps its data in a folder beside the .exe.
//
// Usage: node scripts/windows-smoke.js   (after electron-builder --win, on Windows)
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { execFileSync, spawn } = require('child_process');
const { _electron: electron } = require('@playwright/test');

const DIST = path.join(__dirname, '..', 'dist');
const { version } = require('../package.json');
const LOCAL = process.env.LOCALAPPDATA;
const ROAMING = process.env.APPDATA;

let failed = 0;
function check(what, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}${detail ? `  (${detail})` : ''}`);
  if (!ok) failed++;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, ms, step = 500) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v || Date.now() > end) return v;
    await sleep(step);
  }
}
function reg(key, value) {
  try {
    const out = execFileSync('reg', ['query', key, ...(value === undefined ? [] : value === '' ? ['/ve'] : ['/v', value])], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const line = out.split(/\r?\n/).find((l) => /\sREG_\w+\s/.test(l));
    return line ? line.replace(/^.*?\sREG_\w+\s+/, '').trim() : '';
  } catch { return null; }
}
const exists = (p) => fs.existsSync(p);
const mb = (p) => Math.round(fs.statSync(p).size / 1024 ** 2);

function pageServer() {
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(`<!doctype html><title>Link ${req.url}</title><p>Opened by Windows.</p>`);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() })));
}

async function main() {
  const setup = path.join(DIST, `Aura-Setup-${version}.exe`);
  const portable = path.join(DIST, `Aura-${version}-portable.exe`);
  check('Setup exe was built', exists(setup), exists(setup) ? `${mb(setup)} MB` : setup);
  check('Portable exe was built', exists(portable), exists(portable) ? `${mb(portable)} MB` : portable);
  if (!exists(setup)) throw new Error('nothing to test');

  // Data from "a previous install", to prove a silent uninstall keeps it.
  const userData = path.join(ROAMING, 'Aura');
  fs.mkdirSync(userData, { recursive: true });
  fs.writeFileSync(path.join(userData, '.aura-browser'), 'Aura browser data\n');
  fs.writeFileSync(path.join(userData, 'keep-me.txt'), 'bookmarks would be here');

  /* ------------------------------------------------------------------ 1. install */
  execFileSync(setup, ['/S', '/currentuser'], { stdio: 'inherit' });
  const uninstallKey = (() => {
    const base = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall';
    let out = '';
    try { out = execFileSync('reg', ['query', base, '/s', '/f', 'Aura', '/d'], { encoding: 'utf8' }); } catch { return null; }
    return out.split(/\r?\n/).find((l) => l.startsWith('HKEY_') && reg(l, 'DisplayName') === 'Aura') || null;
  })();
  check('Uninstall entry in Settings > Apps', !!uninstallKey, uninstallKey || 'missing');
  if (uninstallKey) console.log(execFileSync('reg', ['query', uninstallKey], { encoding: 'utf8' }).trim().split(/\r?\n/).map((l) => `      ${l.trim()}`).join('\n'));
  // The folder, from the uninstall command ("C:\...\Uninstall Aura.exe" /currentuser).
  const uninstallCmd = (uninstallKey && reg(uninstallKey, 'UninstallString')) || '';
  const fromCmd = /^"([^"]+)\\[^\\"]+\.exe"/i.exec(uninstallCmd);
  const installDir = (uninstallKey && reg(uninstallKey, 'InstallLocation')) || (fromCmd ? fromCmd[1] : path.join(LOCAL, 'Programs', 'aura-browser'));
  const exe = path.join(installDir, 'Aura.exe');
  check('Installed for this user, no admin rights', installDir.toLowerCase().startsWith(LOCAL.toLowerCase()), installDir);
  check('Aura.exe installed', exists(exe));
  check('Uninstaller installed', exists(path.join(installDir, 'Uninstall Aura.exe')));
  if (uninstallKey) {
    check('Uninstall entry shows the version', reg(uninstallKey, 'DisplayVersion') === version, reg(uninstallKey, 'DisplayVersion'));
    check('Uninstall entry shows the publisher', reg(uninstallKey, 'Publisher') === 'Harshal Pawar', reg(uninstallKey, 'Publisher'));
  }
  const desktop = path.join(os.homedir(), 'Desktop', 'Aura.lnk');
  const startMenu = path.join(ROAMING, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Aura.lnk');
  check('Desktop shortcut', exists(desktop));
  check('Start menu shortcut', exists(startMenu));

  const engine = path.join(installDir, 'resources', 'app.asar.unpacked', 'node_modules', '@node-llama-cpp');
  const engines = exists(engine) ? fs.readdirSync(engine) : [];
  check('AI engine for Windows is installed', engines.includes('win-x64'), engines.join(', '));
  check('No unused engines: CUDA or ARM (keeps the download small)', !engines.some((e) => e.includes('cuda') || e.includes('arm64')));

  const client = 'HKCU\\Software\\Clients\\StartMenuInternet\\Aura';
  check('Listed as a browser in Default apps', reg('HKCU\\Software\\RegisteredApplications', 'Aura') === 'Software\\Clients\\StartMenuInternet\\Aura\\Capabilities');
  check('Can handle https links', reg(`${client}\\Capabilities\\URLAssociations`, 'https') === 'AuraHTML');
  check('Can handle http links', reg(`${client}\\Capabilities\\URLAssociations`, 'http') === 'AuraHTML');
  const open = reg('HKCU\\Software\\Classes\\AuraHTML\\shell\\open\\command', '');
  check('Links open with the installed Aura.exe', !!open && open.toLowerCase().includes(exe.toLowerCase()) && open.includes('"%1"'), open);
  check('Did not take over http links without asking', reg('HKCU\\Software\\Classes\\http\\shell\\open\\command', '') === null);

  /* ------------------------------------------------------------------ 2. run it */
  const site = await pageServer();
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'aura-smoke-'));
  const env = { ...process.env, AURA_USER_DATA: profile };
  if (process.env.AURA_TEST_LLM_DIR) fs.writeFileSync(path.join(profile, 'ai-settings.json'), JSON.stringify({ provider: 'local', localModel: 'tiny' }));
  const app = await electron.launch({ executablePath: exe, args: [`${site.url}/first`], env, timeout: 120000 });
  try {
    const page = await app.firstWindow();
    await page.waitForFunction(() => window.__aura && window.__aura.theme(), null, { timeout: 60000 });
    check('Installed Aura opens its window', true, await page.title());
    check('Running as the packaged app', await app.evaluate(({ app: a }) => a.isPackaged));
    const tabs = () => page.evaluate(() => window.__aura.tabs().map((t) => t.url));
    check('A link passed by Windows opens as a tab', !!(await waitFor(async () => (await tabs()).some((u) => u.startsWith(`${site.url}/first`)), 20000)), (await tabs()).join(' | '));

    // A second launch (another link clicked in another app) goes to the running Aura and quits.
    const second = spawn(exe, [`${site.url}/second`], { env, stdio: 'ignore' });
    const quit = await new Promise((resolve) => { const t = setTimeout(() => resolve(false), 30000); second.on('exit', () => { clearTimeout(t); resolve(true); }); });
    check('A second launch hands over its link and exits', quit);
    check('...and the running Aura opens it in a new tab', !!(await waitFor(async () => (await tabs()).some((u) => u.startsWith(`${site.url}/second`)), 20000)), (await tabs()).join(' | '));

    const status = await page.evaluate(() => window.aura.ai.status());
    check('Assistant parts are installed', status.installed === true);
    check('Data marker written for the uninstaller', exists(path.join(profile, '.aura-browser')));

    if (process.env.AURA_TEST_LLM_DIR) {
      // The real AI brain on Windows: Tiny model, CPU only on CI.
      const t = Date.now();
      const answer = await page.evaluate(() => window.aura.ai.ask('Switch to the neon theme.', ''));
      check('The built-in AI brain answers on Windows', answer.ok === true && !!answer.text, `${Math.round((Date.now() - t) / 1000)} s: ${answer.text || answer.error}`);
      const theme = await page.evaluate(() => window.__aura.theme());
      console.log(`      (theme after asking: ${theme})`);
    } else {
      console.log('SKIP  real AI brain (set AURA_TEST_LLM_DIR)');
    }
  } finally {
    await app.close().catch(() => {});
    site.close();
  }

  /* ------------------------------------------------------------------ 3. uninstall */
  // The uninstaller copies itself to a temp folder and returns at once, so wait for the files to go.
  execFileSync(path.join(installDir, 'Uninstall Aura.exe'), ['/S', '/currentuser'], { stdio: 'inherit' });
  const gone = await waitFor(() => !exists(exe), 120000);
  check('Uninstall removes Aura.exe', gone);
  await waitFor(() => !exists(desktop) && !exists(startMenu), 30000);
  check('Uninstall removes the shortcuts', !exists(desktop) && !exists(startMenu));
  check('Uninstall removes the browser registration', reg(client) === null && reg('HKCU\\Software\\RegisteredApplications', 'Aura') === null && reg('HKCU\\Software\\Classes\\AuraHTML') === null);
  check('Uninstall entry removed', !uninstallKey || reg(uninstallKey, 'DisplayName') === null);
  check("A silent uninstall keeps the user's data", exists(path.join(userData, 'keep-me.txt')));

  /* ------------------------------------------------------------------ 4. portable */
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aura-portable-'));
  const copy = path.join(dir, path.basename(portable));
  fs.copyFileSync(portable, copy);
  const env2 = { ...process.env };
  delete env2.AURA_USER_DATA;
  const run = spawn(copy, [], { env: env2, stdio: 'ignore', detached: false });
  const marker = path.join(dir, 'Aura Data', '.aura-browser');
  const made = await waitFor(() => exists(marker), 180000, 1000);
  check('Portable app starts and keeps its data beside the .exe', made, made ? path.dirname(marker) : 'no "Aura Data" folder after 3 minutes');
  try { execFileSync('taskkill', ['/IM', 'Aura.exe', '/T', '/F'], { stdio: 'ignore' }); } catch { /* already closed */ }
  run.kill();

  console.log(failed ? `\n${failed} check(s) failed.` : '\nAll Windows checks passed.');
  process.exit(failed ? 1 : 0);
}

main().catch((err) => { console.error(err); process.exit(1); });
