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
  const app = await electron.launch({
    args,
    env: { ...process.env, AURA_USER_DATA: fs.mkdtempSync(path.join(os.tmpdir(), 'aura-shots-')) },
  });
  const page = await app.firstWindow();
  await page.waitForFunction(() => window.__aura && window.__aura.theme());
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1440, 900));
  await page.evaluate(() => {
    document.querySelector('[data-testid="set-name"]').value = 'Harshal';
    document.querySelector('[data-testid="set-name"]').dispatchEvent(new Event('input'));
    document.activeElement.blur();
  });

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
  const article = `<div style="max-width:720px;margin:64px auto;padding:0 24px"><p style="color:#888;letter-spacing:.1em;text-transform:uppercase;font-size:12px">Engineering notes</p><h1 style="font-size:40px;margin:8px 0 16px">Designing idempotent payment APIs</h1><p style="line-height:1.7;color:#444">Retries are a fact of life on mobile networks. An idempotency key lets a client repeat a transfer request safely: the server stores the first response and replays it for every duplicate, so a customer is never debited twice.</p><p style="line-height:1.7;color:#444">This page is a local sample rendered inside Aura to show how the themed chrome frames real web content.</p></div>`;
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

  await app.close();
  console.log(`Saved ${ids.length + 2} screenshots to ${path.relative(ROOT, OUT)}`);
})();
