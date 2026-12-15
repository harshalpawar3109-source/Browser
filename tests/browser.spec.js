const { test, expect } = require('@playwright/test');
const { launch, html } = require('./helpers');

const THEME_IDS = ['frost', 'glacier', 'sakura', 'neon', 'aurora', 'abyss', 'ember', 'dune', 'verdant', 'cosmos', 'monsoon', 'paper'];
const tabs = (page) => page.evaluate(() => window.__aura.tabs());
const cssVar = (page, name) => page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name);

test.describe('Aura — boot', () => {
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

test.describe('Aura — themes', () => {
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

test.describe('Aura — address bar parsing', () => {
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

test.describe('Aura — tabs and navigation', () => {
  test('navigating loads a page, updates title and leaves the new-tab view', async () => {
    const { app, page } = await launch();
    const address = page.getByTestId('address-bar');
    await address.fill(html('<h1>Hello</h1>', 'Hello Aura'));
    await address.press('Enter');
    await expect(page.getByTestId('tab-0')).toContainText('Hello Aura', { timeout: 15_000 });
    await expect(page.getByTestId('newtab')).toBeHidden();
    await expect(page.locator('webview')).toHaveCount(1);
    await app.close();
  });

  test('Ctrl+T / Ctrl+W / Ctrl+Shift+T manage tabs; closing the last tab keeps a new tab', async () => {
    const { app, page } = await launch();
    await page.getByTestId('address-bar').fill(html('one', 'One'));
    await page.getByTestId('address-bar').press('Enter');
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
    await page.getByTestId('address-bar').press('Enter');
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
    await page.getByTestId('address-bar').press('Enter');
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

test.describe('Aura — new-tab dashboard', () => {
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
