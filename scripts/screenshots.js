// Captures every theme (new tab + drawer + a loaded page) into docs/screenshots.
// Run: xvfb-run -a node scripts/screenshots.js   (plain `node scripts/screenshots.js` on a desktop)
const fs = require('fs');
const os = require('os');
const path = require('path');
const { _electron: electron } = require('@playwright/test');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'docs', 'screenshots');

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const args = [ROOT];
  if (process.getuid && process.getuid() === 0) args.push('--no-sandbox');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'aura-shots-'));
  const start = () => electron.launch({ args, env: { ...process.env, AURA_USER_DATA: profile } });

  // Pass 1: seed SAMPLE dashboard data (screenshots only — the real app starts empty).
  let app = await start();
  let page = await app.firstWindow();
  await page.waitForFunction(() => window.__aura && window.__aura.theme());
  await page.evaluate(() => {
    const now = Date.now();
    const day = 86400000;
    const visits = [];
    const plan = [[0, 14], [1, 22], [2, 9], [3, 31], [4, 18], [5, 6], [6, 26]];
    const hosts = ['github.com', 'github.com', 'postman.com', 'stackoverflow.com', 'claude.ai', 'linkedin.com', 'youtube.com'];
    for (const [d, n] of plan) for (let i = 0; i < n; i++) {
      visits.push({ ts: now - (6 - d) * day - i * 60000, host: hosts[(i * 7 + d) % hosts.length], secure: !(d === 3 && i < 3) });
    }
    localStorage.setItem('aura:visits', JSON.stringify(visits));
    localStorage.setItem('aura:tasks', JSON.stringify([
      { text: 'Regression-test fund transfer API', done: true },
      { text: 'Review OTP lockout edge cases', done: false },
      { text: 'Update Postman collection', done: false },
    ]));
    localStorage.setItem('aura:settings', JSON.stringify({ name: 'Harshal', city: 'Manali', theme: 'glacier' }));
    window.AuraProfiles.update('default', { name: 'Harshal' });
    window.AuraProfiles.create({ name: 'Work', email: 'you@outlook.com', provider: 'microsoft', theme: 'paper' });
  });
  await app.close();

  // Pass 2: the real capture, with Open-Meteo answered by a fixed sample forecast.
  app = await start();
  page = await app.firstWindow();
  await page.waitForFunction(() => window.__aura && window.__aura.theme());
  await page.route('https://geocoding-api.open-meteo.com/**', (route) => route.fulfill({
    contentType: 'application/json',
    body: JSON.stringify({ results: [{ name: 'Manali', country_code: 'IN', latitude: 32.24, longitude: 77.19 }] }),
  }));
  await page.route('https://api.open-meteo.com/**', (route) => {
    const t0 = new Date(); t0.setMinutes(0, 0, 0);
    const iso = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    const times = Array.from({ length: 48 }, (_, i) => iso(new Date(t0.getTime() + i * 3600000)));
    route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        current: { time: times[0], temperature_2m: -2, weather_code: 73, is_day: 0, wind_speed_10m: 14 },
        hourly: { time: times, temperature_2m: times.map((_, i) => -2 - Math.sin(i / 3) * 2.5 - i * 0.15) },
        daily: { temperature_2m_max: [1], temperature_2m_min: [-8] },
      }),
    });
  });
  await page.evaluate(() => window.AuraDashboard.refreshWeather(true));
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1440, 900));
  await page.evaluate(() => document.activeElement.blur());

  const ids = await page.evaluate(() => window.AuraThemes.list.map((t) => t.id));
  for (const id of ids) {
    await page.getByTestId(`nt-theme-${id}`).click();
    await page.mouse.move(5, 600);
    await page.waitForTimeout(1600); // let particles spread and the reveal finish
    await page.screenshot({ path: path.join(OUT, `${id}.png`) });
  }

  // Drawer open on Frost.
  await page.getByTestId('nt-theme-frost').click();
  await page.waitForTimeout(900);
  await page.getByTestId('btn-themes').click();
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(OUT, 'gallery.png') });
  await page.getByTestId('drawer-close').click();

  // A real-looking page inside the chrome, on Neon Noir, with a few tabs.
  await page.getByTestId('nt-theme-neon').click();
  await page.waitForTimeout(700);
  const doc = (title, body) => `data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html><title>${title}</title><body style="margin:0;font:16px system-ui;background:#fafafa;color:#222">${body}</body>`)}`;
  const article = `<div style="max-width:720px;margin:64px auto;padding:0 24px"><p style="color:#888;letter-spacing:.1em;text-transform:uppercase;font-size:12px">Engineering notes</p><h1 style="font-size:40px;margin:8px 0 16px">Designing idempotent payment APIs</h1><p style="line-height:1.7;color:#444">Retries are a fact of life on mobile networks. An idempotency key lets a client repeat a transfer request safely: the server stores the first response and replays it for every duplicate, so a customer is never debited twice.</p><p style="line-height:1.7;color:#444">This page is a local sample rendered inside Harx to show how the themed chrome frames real web content.</p></div>`;
  await page.getByTestId('address-bar').fill(doc('Idempotent payment APIs', article));
  await page.getByTestId('address-bar').press('Enter');
  await page.getByTestId('btn-new-tab').click();
  await page.getByTestId('address-bar').fill(doc('API test checklist', '<h1>Checklist</h1>'));
  await page.getByTestId('address-bar').press('Enter');
  await page.getByTestId('btn-new-tab').click();
  await page.getByTestId('address-bar').fill(doc('Release notes', '<h1>Notes</h1>'));
  await page.getByTestId('address-bar').press('Enter');
  await page.getByTestId('tab-0').click();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(OUT, 'browsing-neon.png') });

  // Vertical sidebar + compact density, on Aurora.
  await page.getByTestId('btn-settings').click();
  await page.getByTestId('drawer-tab-style').click();
  await page.getByTestId('style-layout-vertical').click();
  await page.getByTestId('drawer-tab-themes').click();
  await page.getByTestId('theme-card-aurora').click();
  await page.getByTestId('drawer-close').click();
  await page.mouse.move(700, 500);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(OUT, 'vertical-aurora.png') });

  // Command palette over the sidebar layout.
  await page.keyboard.press('Control+K');
  await page.getByTestId('palette-input').fill('th');
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, 'palette.png') });
  await page.keyboard.press('Escape');

  // Accounts drawer on Sakura, back on top tabs.
  await page.getByTestId('btn-settings').click();
  await page.getByTestId('drawer-tab-style').click();
  await page.getByTestId('style-layout-top').click();
  await page.getByTestId('drawer-tab-themes').click();
  await page.getByTestId('theme-card-sakura').click();
  await page.getByTestId('drawer-tab-accounts').click();
  await page.getByTestId('provider-google').click();
  await page.waitForTimeout(1000);
  await page.screenshot({ path: path.join(OUT, 'accounts.png') });

  await app.close();
  console.log(`Saved ${ids.length + 5} screenshots to ${path.relative(ROOT, OUT)}`);
})();
