const { test, expect } = require('@playwright/test');
const fs = require('fs');
const os = require('os');
const path = require('path');
const https = require('https');
const { execFileSync } = require('child_process');
const { launch, html } = require('./helpers');

const THEME_IDS = ['frost', 'glacier', 'sakura', 'neon', 'aurora', 'abyss', 'ember', 'dune', 'verdant', 'cosmos', 'monsoon', 'paper'];
const tabs = (page) => page.evaluate(() => window.__aura.tabs());
const cssVar = (page, name) => page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name);

test.describe('Harx — boot', () => {
  test('starts on a themed new tab with ambient effect running', async () => {
    const { app, page } = await launch();
    await expect(page.getByTestId('newtab')).toBeVisible();
    await expect(page.getByTestId('nt-clock')).not.toHaveText('--:--');
    expect(await page.evaluate(() => window.__aura.theme())).toBe('frost');
    await expect(page.getByTestId('fx-canvas')).toHaveAttribute('data-effect', 'snow');
    expect(await tabs(page)).toHaveLength(1);
    await expect(page.getByTestId('address-bar')).toBeFocused();
    await app.close();
  });
});

test.describe('Harx — themes', () => {
  test('gallery lists all 12 themes and switching re-skins the chrome', async () => {
    const { app, page } = await launch();
    await page.getByTestId('btn-themes').click();
    await expect(page.getByTestId('drawer')).toHaveClass(/open/);
    for (const id of THEME_IDS) await expect(page.getByTestId(`theme-card-${id}`)).toBeVisible();

    await page.getByTestId('theme-card-neon').click();
    await expect.poll(() => page.evaluate(() => window.__aura.theme())).toBe('neon');
    expect(await cssVar(page, '--accent')).toBe('#ff3dc9');
    expect(await cssVar(page, '--font-display')).toContain('Orbitron');
    await expect(page.getByTestId('fx-canvas')).toHaveAttribute('data-effect', 'neon');
    await expect(page.getByTestId('theme-card-neon')).toHaveClass(/active/);
    await app.close();
  });

  test('every theme applies its own effect from the new-tab strip', async () => {
    const { app, page } = await launch();
    const expected = await page.evaluate(() => Object.fromEntries(window.AuraThemes.list.map((t) => [t.id, t.effect.type])));
    for (const id of THEME_IDS) {
      await page.getByTestId(`nt-theme-${id}`).click();
      await expect.poll(() => page.evaluate(() => window.__aura.theme())).toBe(id);
      await expect(page.getByTestId('fx-canvas')).toHaveAttribute('data-effect', expected[id]);
    }
    await app.close();
  });

  test('chosen theme persists across restarts', async () => {
    const first = await launch();
    await first.page.getByTestId('nt-theme-sakura').click();
    await expect.poll(() => first.page.evaluate(() => window.__aura.theme())).toBe('sakura');
    await first.page.waitForTimeout(200);
    await first.app.close();

    const second = await launch({ profileDir: first.userData });
    expect(await second.page.evaluate(() => window.__aura.theme())).toBe('sakura');
    await second.app.close();
  });

  test('automatic seasonal theme follows the calendar and manual pick turns it off', async () => {
    const { app, page } = await launch();
    await page.getByTestId('btn-settings').click();
    await page.getByTestId('set-auto').selectOption('season');
    const seasonal = await page.evaluate(() => window.AuraThemes.seasonalTheme());
    await expect.poll(() => page.evaluate(() => window.__aura.theme())).toBe(seasonal);
    await page.getByTestId('drawer-tab-themes').click();
    await page.getByTestId('theme-card-cosmos').click();
    await expect.poll(() => page.evaluate(() => window.__aura.settings().auto)).toBe('off');
    await app.close();
  });

  test('effects can be switched off', async () => {
    const { app, page } = await launch();
    await page.getByTestId('btn-settings').click();
    await page.getByTestId('set-effects').uncheck();
    await expect(page.getByTestId('fx-canvas')).toHaveAttribute('data-effect', 'off');
    await expect(page.getByTestId('set-intensity')).toBeDisabled();
    await app.close();
  });
});

test.describe('Harx — address bar parsing', () => {
  const cases = [
    ['example.com', 'https://example.com'],
    ['https://example.com/a?b=1', 'https://example.com/a?b=1'],
    ['localhost:3000/api', 'http://localhost:3000/api'],
    ['192.168.1.10:8080', 'http://192.168.1.10:8080'],
    ['api testing tools', 'https://duckduckgo.com/?q=api%20testing%20tools'],
    ['what is 2+2', 'https://duckduckgo.com/?q=what%20is%202%2B2'],
    ['not a.url with spaces', 'https://duckduckgo.com/?q=not%20a.url%20with%20spaces'],
    ['aura://newtab', 'aura://newtab'],
    ['   ', null],
  ];
  test('URL vs search detection (positive, negative and boundary inputs)', async () => {
    const { app, page } = await launch();
    for (const [input, out] of cases) {
      expect(await page.evaluate((i) => window.__aura.toUrl(i), input), `input: "${input}"`).toBe(out);
    }
    await app.close();
  });
});

test.describe('Harx — tabs and navigation', () => {
  test('navigating loads a page, updates title and leaves the new-tab view', async () => {
    const { app, page } = await launch();
    const address = page.getByTestId('address-bar');
    await address.fill(html('<h1>Hello</h1>', 'Hello Harx'));
    await address.dispatchEvent('keydown', { key: 'Enter' });
    await expect(page.getByTestId('tab-0')).toContainText('Hello Harx', { timeout: 15_000 });
    await expect(page.getByTestId('newtab')).toBeHidden();
    await expect(page.locator('webview')).toHaveCount(1);
    await app.close();
  });

  test('Ctrl+T / Ctrl+W / Ctrl+Shift+T manage tabs; closing the last tab keeps a new tab', async () => {
    const { app, page } = await launch();
    await page.getByTestId('address-bar').fill(html('one', 'One'));
    await page.getByTestId('address-bar').dispatchEvent('keydown', { key: 'Enter' });
    await expect(page.getByTestId('tab-0')).toContainText('One', { timeout: 15_000 });

    await page.getByTestId('btn-new-tab').click();
    expect(await tabs(page)).toHaveLength(2);
    await page.keyboard.press('Control+t');
    expect(await tabs(page)).toHaveLength(3);
    await page.keyboard.press('Control+1');
    expect((await tabs(page))[0].active).toBe(true);

    await page.getByTestId('tab-close-0').click();
    expect(await tabs(page)).toHaveLength(2);
    await page.getByTestId('address-bar').focus(); // make sure the chrome, not a page, has the keyboard
    await page.keyboard.press('Control+Shift+T');
    await expect.poll(async () => (await tabs(page)).length).toBe(3);
    expect((await tabs(page))[0].url).toContain('data:text/html');

    for (let i = 0; i < 3; i++) await page.getByTestId('tab-close-0').click();
    const left = await tabs(page);
    expect(left).toHaveLength(1);
    expect(left[0].url).toBe('aura://newtab');
    await app.close();
  });

  test('bookmarking adds to and removes from the bookmarks bar', async () => {
    const { app, page } = await launch();
    await page.getByTestId('address-bar').fill(html('bm', 'Bookmark Me'));
    await page.getByTestId('address-bar').dispatchEvent('keydown', { key: 'Enter' });
    await expect(page.getByTestId('tab-0')).toContainText('Bookmark Me', { timeout: 15_000 });

    await page.getByTestId('btn-bookmark').click();
    await expect(page.getByTestId('bookmark-0')).toContainText('Bookmark Me');
    await expect(page.getByTestId('btn-bookmark')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('btn-bookmark').click();
    await expect(page.getByTestId('bookmark-0')).toHaveCount(0);
    await app.close();
  });

  test('unreachable host shows the themed error page with retry', async () => {
    const { app, page } = await launch();
    await page.getByTestId('address-bar').fill('http://127.0.0.1:9/');
    await page.getByTestId('address-bar').dispatchEvent('keydown', { key: 'Enter' });
    await expect(page.getByTestId('error-page')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('error-url')).toContainText('127.0.0.1');
    await expect(page.getByTestId('error-retry')).toBeVisible();
    await expect(page.getByTestId('omni-security')).toHaveAttribute('data-state', 'insecure');
    await app.close();
  });

  test('history suggestions appear in the omnibox', async () => {
    // History only records http(s) visits, so seed it offline and relaunch on the same profile.
    const first = await launch();
    await first.page.evaluate(() => localStorage.setItem('aura:history', JSON.stringify([{ url: 'https://postman.com/api-testing', title: 'Postman API testing', ts: 1 }])));
    await first.app.close();

    const { app, page } = await launch({ profileDir: first.userData });
    await page.getByTestId('address-bar').pressSequentially('postm');
    await expect(page.getByTestId('suggestion-0')).toHaveAttribute('data-kind', 'search');
    await expect(page.getByTestId('suggestion-1')).toContainText('Postman API testing');
    await page.getByTestId('address-bar').press('ArrowDown');
    await page.getByTestId('address-bar').press('ArrowDown');
    await expect(page.getByTestId('suggestion-1')).toHaveClass(/active/);
    await page.getByTestId('address-bar').press('Escape');
    await expect(page.getByTestId('suggestions')).toBeHidden();
    await app.close();
  });
});

test.describe('Harx — new-tab dashboard', () => {
  test('shows five cards with honest empty states on a fresh profile', async () => {
    const { app, page } = await launch();
    for (const id of ['weather', 'tasks', 'week', 'secure', 'top']) await expect(page.getByTestId(`dash-${id}`)).toBeVisible();
    await expect(page.getByTestId('dash-secure-value')).toHaveText('—');
    await expect(page.getByTestId('dash-weather-setup')).toBeVisible();
    await app.close();
  });

  test('focus tasks: add, complete, persist', async () => {
    const first = await launch();
    const input = first.page.getByTestId('dash-task-input');
    await input.fill('Regression-test the transfer API');
    await input.press('Enter');
    await first.page.getByTestId('dash-task-input').fill('Review OTP edge cases');
    await first.page.getByTestId('dash-task-input').press('Enter');
    await first.page.getByTestId('task-check-0').click();
    await expect(first.page.getByTestId('dash-tasks-pill')).toHaveText('1/2 done');
    await first.app.close();

    const second = await launch({ profileDir: first.userData });
    await expect(second.page.getByTestId('dash-tasks-list')).toContainText('Review OTP edge cases');
    await expect(second.page.getByTestId('dash-tasks-pill')).toHaveText('1/2 done');
    await second.app.close();
  });

  test('stats: secure-browsing gauge, insecure warning and top-site ranking', async () => {
    const first = await launch();
    await first.page.evaluate(() => {
      const now = Date.now();
      const v = (host, secure, ago = 0) => ({ ts: now - ago, host, secure });
      localStorage.setItem('aura:visits', JSON.stringify([
        v('github.com', true), v('github.com', true), v('github.com', true, 86400000),
        v('postman.com', true), v('example.com', false),
        v('old.example', true, 40 * 86400000), // outside the 7-day window: must be ignored
      ]));
    });
    await first.app.close();

    const { app, page } = await launch({ profileDir: first.userData });
    await expect(page.getByTestId('dash-secure-value')).toHaveText('80%');
    await expect(page.getByTestId('dash-secure-pill')).toHaveText('1 not secure');
    await expect(page.getByTestId('dash-week-pill')).toHaveText('5 total');
    await expect(page.getByTestId('dash-top-list').locator('li').first()).toContainText('github.com');
    await expect(page.getByTestId('dash-top-list').locator('li')).toHaveCount(3);
    await expect(page.getByTestId('week-bar-6')).toBeVisible();
    await app.close();
  });

  test('weather card + "follow the weather" turns the browser snowy when it snows', async () => {
    const { app, page } = await launch();
    await page.route('https://geocoding-api.open-meteo.com/**', (route) => route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ results: [{ name: 'Oslo', country_code: 'NO', latitude: 59.91, longitude: 10.75 }] }),
    }));
    await page.route('https://api.open-meteo.com/**', (route) => {
      const start = new Date(); start.setMinutes(0, 0, 0);
      const iso = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
      const times = Array.from({ length: 48 }, (_, i) => iso(new Date(start.getTime() + i * 3600000)));
      route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          current: { time: times[0], temperature_2m: -3.4, weather_code: 73, is_day: 1, wind_speed_10m: 12 },
          hourly: { time: times, temperature_2m: times.map((_, i) => -3 - Math.sin(i / 4) * 2) },
          daily: { temperature_2m_max: [-1], temperature_2m_min: [-7] },
        }),
      });
    });
    await page.getByTestId('nt-theme-ember').click();
    await page.getByTestId('btn-settings').click();
    await page.getByTestId('set-city').fill('Oslo');
    await page.getByTestId('set-city').press('Enter');
    await page.getByTestId('set-city').blur();
    await page.getByTestId('set-auto').selectOption('weather');
    await expect(page.getByTestId('dash-weather-temp')).toHaveText('-3°');
    await expect(page.getByTestId('dash-weather-label')).toHaveText('Snow');
    await expect.poll(() => page.evaluate(() => window.__aura.theme())).toBe('frost');
    await app.close();
  });
});

test.describe('Harx — accounts & profiles', () => {
  test('ordinary pages see a clean Chrome user agent (no Electron token)', async () => {
    const { app, page } = await launch();
    const address = page.getByTestId('address-bar');
    await address.fill(html('<script>document.title = navigator.userAgent</script>', 'ua'));
    await address.dispatchEvent('keydown', { key: 'Enter' });
    await expect.poll(async () => (await tabs(page))[0].title, { timeout: 15_000 }).toContain('Chrome/');
    const ua = (await tabs(page))[0].title;
    expect(ua).not.toMatch(/Electron|aura/i);
    await app.close();
  });

  test('Google sign-in pages get the real Electron identity; every other site gets the clean one', async () => {
    // A local HTTPS server stands in for Google: Chromium is told that accounts.google.com (and a look-alike)
    // live on 127.0.0.1, so the request goes through Harx's real network path, headers and all.
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aura-tls-'));
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=localhost',
      '-keyout', path.join(dir, 'k.pem'), '-out', path.join(dir, 'c.pem')], { stdio: 'ignore' });
    const server = https.createServer({ key: fs.readFileSync(path.join(dir, 'k.pem')), cert: fs.readFileSync(path.join(dir, 'c.pem')) }, (req, res) => {
      // Sign-in flows hop between hosts: redirects both ways, and a form POST into Google.
      if (req.url === '/to-mail') { res.writeHead(302, { location: 'https://mail.google.com/mail/u/0/' }); return res.end(); }
      if (req.url === '/to-accounts') { res.writeHead(302, { location: 'https://accounts.google.com/ServiceLogin' }); return res.end(); }
      res.setHeader('content-type', 'text/html');
      if (req.url === '/post-to-google') {
        return res.end('<form id=f method=POST action="https://accounts.google.com/to-mail"><input name=a value=1></form><script>f.submit()</script>');
      }
      res.end(`<!doctype html><script>document.title = ${JSON.stringify(`${req.headers.host}${req.url} H=${req.headers['user-agent']}`)} + '|N=' + navigator.userAgent</script>`);
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const port = server.address().port;
    const { app, page } = await launch({
      args: [`--host-resolver-rules=MAP accounts.google.com 127.0.0.1:${port}, MAP mail.google.com 127.0.0.1:${port}, MAP accounts.google.com.evil.test 127.0.0.1:${port}, MAP example.com 127.0.0.1:${port}`,
        '--ignore-certificate-errors', '--no-proxy-server'],
    });
    const titleOf = async (url, landsOn = url) => {
      const address = page.getByTestId('address-bar');
      await address.fill(url);
      await address.dispatchEvent('keydown', { key: 'Enter' });
      const { host, pathname } = new URL(landsOn);
      const marker = `${host}${pathname} H=`;
      // Wait for this page's own title, not the previous page's.
      await expect.poll(async () => (await tabs(page)).find((t) => t.active).title, { timeout: 15_000 }).toContain(marker);
      const [h, n] = (await tabs(page)).find((t) => t.active).title.split(marker)[1].split('|N=');
      return { header: h, nav: n };
    };
    try {
      const google = await titleOf('https://accounts.google.com/signin');
      expect(google.header).toMatch(/Electron\//);
      expect(google.nav).toMatch(/Electron\//);
      // Negative: a normal site and a look-alike host both get the clean Chrome UA.
      for (const url of ['https://example.com/', 'https://accounts.google.com.evil.test/', 'https://example.com/after-google']) {
        const other = await titleOf(url);
        expect(other.header).not.toMatch(/Electron/);
        expect(other.nav).not.toMatch(/Electron/);
        expect(other.nav).toContain('Chrome/');
      }
      // And back again: a second visit to Google in the same tab still gets the real identity.
      const again = await titleOf('https://accounts.google.com/v3/signin/identifier');
      expect(again.header).toMatch(/Electron\//);
      expect(again.nav).toMatch(/Electron\//);

      // Regression: switching identity inside a redirect used to crash the whole app (SIGTRAP).
      let exited = false;
      app.process().once('exit', () => { exited = true; });
      const toMail = await titleOf('https://accounts.google.com/to-mail', 'https://mail.google.com/mail/u/0/');
      expect(toMail.header).not.toMatch(/Electron/);
      expect(toMail.nav).not.toMatch(/Electron/);
      const toGoogle = await titleOf('https://example.com/to-accounts', 'https://accounts.google.com/ServiceLogin');
      expect(toGoogle.header).toMatch(/Electron\//);
      expect(toGoogle.nav).toMatch(/Electron\//);
      const posted = await titleOf('https://example.com/post-to-google', 'https://mail.google.com/mail/u/0/');
      expect(posted.nav).not.toMatch(/Electron/);
      expect(exited).toBe(false);
    } finally {
      await app.close();
      server.close();
    }
  });

  test('adding an email: invalid input is rejected, provider mismatch is hinted', async () => {
    const { app, page } = await launch();
    await page.getByTestId('btn-profile').click();
    await expect(page.getByTestId('pane-accounts')).toBeVisible();
    await page.getByTestId('provider-microsoft').click();
    const email = page.getByTestId('account-email');
    for (const bad of ['', 'not-an-email', 'a@b', 'two@@at.com', 'space in@mail.com']) {
      await email.fill(bad);
      await page.getByTestId('account-submit').click();
      await expect(page.getByTestId('account-msg')).toContainText('valid email');
    }
    await email.fill('someone@gmail.com');
    await expect(page.getByTestId('account-msg')).toContainText('Google address');
    expect(await page.evaluate(() => window.AuraProfiles.list().length)).toBe(1);
    await app.close();
  });

  test('a separate Microsoft account gets its own profile, window, storage and cookie jar', async () => {
    const { app, page } = await launch();
    await page.getByTestId('btn-profile').click();
    await page.getByTestId('provider-microsoft').click();
    await page.getByTestId('account-email').fill('harshal.work@outlook.com');
    await page.getByTestId('account-name').fill('Work');
    await expect(page.getByTestId('account-separate')).toBeChecked();
    const [win] = await Promise.all([app.waitForEvent('window'), page.getByTestId('account-submit').click()]);
    await win.waitForFunction(() => window.__aura && window.__aura.theme());

    const me = await win.evaluate(() => window.__aura.profile());
    expect(me.name).toBe('Work');
    expect(me.provider).toBe('microsoft');
    expect(me.partition).toMatch(/^persist:aura-[a-z0-9]{4,40}$/);
    await expect(win.locator('webview')).toHaveAttribute('partition', me.partition);
    // The new window opens straight at the provider's own sign-in page.
    await expect.poll(async () => (await win.evaluate(() => window.__aura.tabs()))[0].url).toMatch(/^https:\/\/outlook\.live\.com\//);
    // Its settings are its own: the name came from the form, not from the first profile.
    expect((await win.evaluate(() => window.__aura.settings())).name).toBe('Work');
    expect((await page.evaluate(() => window.__aura.profile())).partition).toBe('persist:aura');

    // The first window now lists the new profile, and it can be removed again (two-step confirm).
    const row = page.locator('[data-testid^="profile-row-"]');
    await expect(row).toHaveCount(1);
    await expect(row).toContainText('Work');
    await win.close();
    const remove = row.getByRole('button', { name: /Remove Work/ });
    await remove.click();
    await expect(row).toHaveCount(1);
    await remove.click();
    await expect(row).toHaveCount(0);
    expect(await page.evaluate(() => window.AuraProfiles.list().map((p) => p.id))).toEqual(['default']);
    await app.close();
  });

  test('the main process refuses webviews with a partition outside the Harx pattern', async () => {
    const { app, page } = await launch();
    await page.evaluate(() => {
      const wv = document.createElement('webview');
      wv.setAttribute('partition', 'persist:evil');
      wv.setAttribute('src', 'about:blank');
      wv.id = 'rogue';
      document.body.append(wv);
    });
    await page.waitForTimeout(800);
    const urls = await app.evaluate(({ webContents }) => webContents.getAllWebContents().map((w) => w.getType()));
    expect(urls.filter((t) => t === 'webview')).toHaveLength(0);
    await app.close();
  });
});

test.describe('Harx — style studio, palette & zen', () => {
  test('layout, corners and accent apply live and survive a restart', async () => {
    const { app, page, userData } = await launch();
    await page.getByTestId('btn-settings').click();
    await page.getByTestId('drawer-tab-style').click();
    await page.getByTestId('style-layout-vertical').click();
    await expect(page.locator('body')).toHaveClass(/layout-vertical/);
    await page.getByTestId('style-corners-square').click();
    expect(await cssVar(page, '--radius')).toBe('3px');
    await page.getByTestId('style-accent-ff5fa2').click();
    expect(await cssVar(page, '--accent')).toBe('#ff5fa2');
    await page.getByTestId('style-density-compact').click();
    await expect(page.locator('body')).toHaveClass(/density-compact/);
    // Switching theme keeps the personal accent and corners.
    await page.getByTestId('drawer-tab-themes').click();
    await page.getByTestId('theme-card-ember').click();
    await expect.poll(() => cssVar(page, '--accent')).toBe('#ff5fa2');
    await app.close();

    const again = await launch({ profileDir: userData });
    await expect(again.page.locator('body')).toHaveClass(/layout-vertical/);
    expect(await cssVar(again.page, '--radius')).toBe('3px');
    // Back to the theme's own accent.
    await again.page.getByTestId('btn-settings').click();
    await again.page.getByTestId('drawer-tab-style').click();
    await again.page.getByTestId('style-accent-theme').click();
    expect(await cssVar(again.page, '--accent')).not.toBe('#ff5fa2');
    await again.app.close();
  });

  test('Ctrl+K palette finds a theme by name and Enter applies it', async () => {
    const { app, page } = await launch();
    await page.keyboard.press('Control+K');
    await expect(page.getByTestId('palette')).toBeVisible();
    await page.getByTestId('palette-input').fill('neon');
    await expect(page.getByTestId('palette-item-0')).toContainText('Neon');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('palette')).toBeHidden();
    await expect.poll(() => page.evaluate(() => window.__aura.theme())).toBe('neon');
    // Escape closes it without running anything.
    await page.keyboard.press('Control+K');
    await page.getByTestId('palette-input').fill('zzzz-no-match');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('palette')).toBeHidden();
    await app.close();
  });

  test('zen mode hides the chrome and the top edge brings it back', async () => {
    const { app, page } = await launch();
    await page.keyboard.press('Control+Shift+Z');
    await expect(page.locator('body')).toHaveClass(/\bzen\b/);
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.querySelector('#toolbar')).opacity)).toBe('0');
    await page.mouse.move(600, 300);
    await page.mouse.move(600, 2);
    await expect(page.locator('body')).toHaveClass(/zen-peek/);
    await page.keyboard.press('Control+Shift+Z');
    await expect(page.locator('body')).not.toHaveClass(/\bzen\b/);
    await app.close();
  });

  test('ambient sound follows the theme: snow → wind, embers → fire, off → off', async () => {
    const { app, page } = await launch();
    const sound = () => page.evaluate(() => document.documentElement.dataset.sound);
    await page.getByTestId('btn-settings').click();
    await page.getByTestId('drawer-tab-style').click();
    await page.getByTestId('style-sound').check();
    await expect.poll(sound).toBe('wind');
    await page.getByTestId('drawer-tab-themes').click();
    await page.getByTestId('theme-card-ember').click();
    await expect.poll(sound).toBe('fire');
    await page.getByTestId('drawer-tab-style').click();
    await page.getByTestId('style-sound').uncheck();
    await expect.poll(sound).toBe('off');
    await app.close();
  });
});

test.describe('Harx — email autofill (asks first)', () => {
  let server; let port; let dir;
  test.beforeAll(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aura-tls-'));
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=localhost',
      '-keyout', path.join(dir, 'k.pem'), '-out', path.join(dir, 'c.pem')], { stdio: 'ignore' });
    server = https.createServer({ key: fs.readFileSync(path.join(dir, 'k.pem')), cert: fs.readFileSync(path.join(dir, 'c.pem')) }, (req, res) => {
      res.setHeader('content-type', 'text/html');
      if (req.url.startsWith('/login')) return res.end('<!doctype html><title>Sign in</title><label>Email <input type=email id=identifierId autocomplete="username webauthn"></label><input type=password>');
      if (req.url.startsWith('/password-only')) return res.end('<!doctype html><title>PIN</title><input type=password name=pin>');
      return res.end('<!doctype html><title>Home</title><p>Nothing to fill</p>');
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    port = server.address().port;
  });
  test.afterAll(() => server && server.close());

  const start = async () => {
    const run = await launch({
      args: [`--host-resolver-rules=MAP bank.example.com 127.0.0.1:${port}, MAP shop.example.com 127.0.0.1:${port}`,
        '--ignore-certificate-errors', '--no-proxy-server'],
    });
    await run.page.evaluate(() => {
      window.AuraProfiles.update('default', { email: 'me.personal@gmail.com', provider: 'google' });
      window.AuraProfiles.create({ name: 'Work', email: 'me.work@outlook.com', provider: 'microsoft' });
    });
    return run;
  };
  const go = async (page, url) => {
    await page.getByTestId('address-bar').fill(url);
    // When the loaded page takes focus mid-keypress, Playwright can miss the key-up acknowledgement even
    // though the app has navigated (checked: chrome and main process stay responsive). So judge by the
    // navigation itself, not by the keypress promise.
    await page.getByTestId('address-bar').press('Enter', { timeout: 5_000 }).catch(() => {});
    await expect.poll(async () => (await tabs(page)).find((t) => t.active).url, { timeout: 15_000 }).toBe(url);
  };
  const fieldValue = (page) => page.evaluate(() => document.querySelector('webview:not(.hidden)').executeJavaScript(
    "(document.querySelector('input[type=email]') || {}).value || ''"));

  test('offers saved emails in a bar above the page and fills only after Fill is clicked', async () => {
    const { app, page } = await start();
    await go(page, 'https://bank.example.com/login');
    const bar = page.getByTestId('fillbar');
    await expect(bar).toBeVisible({ timeout: 15_000 });
    await expect(bar).toContainText('bank.example.com');
    // This window's own email comes first; other profiles' emails are offered too.
    const select = page.getByTestId('fillbar-email');
    await expect(select.locator('option')).toHaveText(['me.personal@gmail.com', 'me.work@outlook.com']);
    expect(await fieldValue(page)).toBe(''); // nothing shared before consent
    await select.selectOption('me.work@outlook.com');
    await page.getByTestId('fillbar-fill').click();
    await expect(bar).toBeHidden();
    await expect.poll(() => fieldValue(page)).toBe('me.work@outlook.com');
    // "Fill" is one-time: a fresh visit asks again.
    await go(page, 'https://bank.example.com/login?again');
    await expect(bar).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('fillbar-close').click();
    await expect(bar).toBeHidden();
    expect(await fieldValue(page)).toBe('');
    await app.close();
  });

  test('"Always here" fills silently next time; "Not here" stops asking; both can be forgotten', async () => {
    const { app, page } = await start();
    const bar = page.getByTestId('fillbar');
    await go(page, 'https://bank.example.com/login');
    await expect(bar).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('fillbar-always').click();
    await expect.poll(() => fieldValue(page)).toBe('me.personal@gmail.com');
    await go(page, 'https://bank.example.com/login?next');
    await expect.poll(() => fieldValue(page), { timeout: 15_000 }).toBe('me.personal@gmail.com');
    await expect(bar).toBeHidden();

    await go(page, 'https://shop.example.com/login');
    await expect(bar).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('fillbar-never').click();
    await go(page, 'https://shop.example.com/login?next');
    await expect.poll(async () => (await tabs(page))[0].url).toContain('?next');
    await page.waitForTimeout(2500);
    await expect(bar).toBeHidden();
    expect(await fieldValue(page)).toBe('');

    // Accounts → Email autofill lists both choices; Forget undoes one.
    await page.getByTestId('btn-profile').click();
    await expect(page.getByTestId('autofill-site-bank.example.com')).toContainText('Always fills me.personal@gmail.com');
    await expect(page.getByTestId('autofill-site-shop.example.com')).toContainText('Never offered');
    await page.getByTestId('autofill-site-shop.example.com').getByRole('button', { name: /Forget/ }).click();
    await expect(page.getByTestId('autofill-site-shop.example.com')).toHaveCount(0);
    await page.getByTestId('drawer-close').click();
    await go(page, 'https://shop.example.com/login?forgotten');
    await expect(bar).toBeVisible({ timeout: 15_000 });
    await app.close();
  });

  test('never offered on insecure pages, pages without an email box, or when switched off', async () => {
    const { app, page } = await start();
    const bar = page.getByTestId('fillbar');
    // Not https (data: / http) → never.
    await go(page, html('<input type=email autofocus>', 'Insecure form'));
    await expect.poll(async () => (await tabs(page))[0].title).toBe('Insecure form');
    await page.waitForTimeout(2500);
    await expect(bar).toBeHidden();
    // https, but only a password/PIN box → nothing to offer.
    await go(page, 'https://bank.example.com/password-only');
    await expect.poll(async () => (await tabs(page))[0].title).toBe('PIN');
    await page.waitForTimeout(2500);
    await expect(bar).toBeHidden();
    // Switched off in Accounts → no bar even on a real login form.
    await page.getByTestId('btn-profile').click();
    await page.getByTestId('autofill-enabled').uncheck();
    await page.getByTestId('drawer-close').click();
    await go(page, 'https://bank.example.com/login');
    await expect.poll(async () => (await tabs(page))[0].title).toBe('Sign in');
    await page.waitForTimeout(2500);
    await expect(bar).toBeHidden();
    await app.close();
  });
});
