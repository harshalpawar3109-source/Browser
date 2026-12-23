// "Customize home": showing/hiding new-tab sections and widgets, reordering, card looks, sizes and colours,
// persistence, and the validation that keeps a damaged settings file from breaking the new tab.
const { test, expect } = require('@playwright/test');
const { launch, html } = require('./helpers');

const ORDER = ['weather', 'tasks', 'week', 'secure', 'top'];
const order = (page) => page.evaluate(() => window.__aura.home.widgets().map((w) => w.id));
const cardOrder = (page) => page.$$eval('#nt-dash .dash-card', (els) => els.map((e) => e.dataset.testid.replace('dash-', '')));
const widget = (page, id) => page.evaluate((i) => window.__aura.home.widgets().find((w) => w.id === i), id);

test.describe('customize home', () => {
  test('the Customize button opens the Home editor beside an undimmed page, and Done closes it', async () => {
    const { app, page } = await launch();
    await expect(page.getByTestId('nt-customize')).toHaveText('Customize');
    await page.getByTestId('nt-customize').click();
    await expect(page.getByTestId('pane-home')).toBeVisible();
    await expect(page.getByTestId('drawer-tab-home')).toHaveClass(/active/);
    await expect(page.getByTestId('scrim')).toBeHidden(); // the page stays usable for dragging
    await expect(page.locator('body')).toHaveClass(/home-editing/);
    await expect(page.getByTestId('nt-customize')).toHaveText('Done');
    await expect(page.locator('#nt-dash .dash-card.editing')).toHaveCount(5);
    // The canvas is scaled to fit left of the panel, so nothing sits under it.
    const scale = await page.evaluate(() => Number(getComputedStyle(document.getElementById('newtab')).getPropertyValue('--home-scale')));
    expect(scale).toBeGreaterThanOrEqual(0.5);
    expect(scale).toBeLessThan(1);
    const dashRight = await page.evaluate(() => document.getElementById('nt-dash').getBoundingClientRect().right);
    const drawerLeft = await page.evaluate(() => window.innerWidth - 8 - document.getElementById('drawer').offsetWidth);
    expect(dashRight).toBeLessThanOrEqual(drawerLeft);

    await page.getByTestId('nt-customize').click();
    await expect(page.locator('body')).not.toHaveClass(/home-editing/);
    await expect(page.locator('#nt-dash .dash-card.editing')).toHaveCount(0);
    await expect(page.getByTestId('nt-customize')).toHaveText('Customize');

    // Esc, and switching to another drawer tab, also end editing.
    await page.getByTestId('nt-customize').click();
    await page.keyboard.press('Escape');
    await expect(page.locator('body')).not.toHaveClass(/home-editing/);
    await page.getByTestId('nt-customize').click();
    await page.getByTestId('drawer-tab-style').click();
    await expect(page.locator('body')).not.toHaveClass(/home-editing/);
    await expect(page.getByTestId('scrim')).toBeVisible();
    await app.close();
  });

  test('widgets hide and show from the list, the card and the hidden tray', async () => {
    const { app, page } = await launch();
    await page.getByTestId('nt-customize').click();
    await page.getByTestId('home-widget-week-on').uncheck();
    await expect(page.getByTestId('dash-week')).toHaveCount(0);
    await expect(page.getByTestId('dash-hidden-tray')).toContainText('This week');
    await page.getByTestId('dash-top-toggle').click(); // Hide on the card itself
    await expect(page.getByTestId('dash-top')).toHaveCount(0);
    await expect(page.locator('#pane-home')).toContainText('3 of 5 shown');
    await page.getByTestId('dash-week-toggle').click(); // Show in the tray
    await expect(page.getByTestId('dash-week')).toBeVisible();
    await expect(page.getByTestId('home-widget-week-on')).toBeChecked();

    // Done: hidden widgets leave no trace on the real page.
    await page.getByTestId('nt-customize').click();
    await expect(page.getByTestId('dash-hidden-tray')).toHaveCount(0);
    expect(await cardOrder(page)).toEqual(['weather', 'tasks', 'week', 'secure']);
    await app.close();
  });

  test('hiding every widget leaves a way back', async () => {
    const { app, page } = await launch();
    await page.evaluate((ids) => ids.forEach((id) => window.__aura.home.set(id, { on: false })), ORDER);
    await expect(page.getByTestId('dash-none')).toContainText('Every widget is hidden.');
    await page.getByTestId('dash-none').getByRole('button', { name: 'Customize home' }).click();
    await expect(page.getByTestId('pane-home')).toBeVisible();
    await expect(page.getByTestId('dash-none')).toContainText('Show one below');
    await page.getByTestId('dash-tasks-toggle').click();
    await expect(page.getByTestId('dash-tasks')).toBeVisible();
    await expect(page.getByTestId('dash-none')).toHaveCount(0);
    await app.close();
  });

  test('arrow buttons reorder, and stop at both ends', async () => {
    const { app, page } = await launch();
    await page.getByTestId('nt-customize').click();
    await expect(page.getByTestId('home-widget-weather-up')).toBeDisabled(); // boundary: already first
    await expect(page.getByTestId('home-widget-top-down')).toBeDisabled(); // boundary: already last
    await page.getByTestId('home-widget-top-up').click();
    expect(await order(page)).toEqual(['weather', 'tasks', 'week', 'top', 'secure']);
    await page.getByTestId('home-widget-weather-down').click();
    expect(await order(page)).toEqual(['tasks', 'weather', 'week', 'top', 'secure']);
    expect(await cardOrder(page)).toEqual(['tasks', 'weather', 'week', 'top', 'secure']);
    await expect(page.getByTestId('home-widget-tasks-up')).toBeDisabled();
    await expect(page.getByTestId('home-widget-secure-down')).toBeDisabled();
    await app.close();
  });

  test('dragging a card onto another moves it there', async () => {
    const { app, page } = await launch();
    await page.getByTestId('nt-customize').click();
    await page.waitForTimeout(500); // let the canvas finish scaling
    // Drop Top sites on the left half of Weather: it goes first.
    const target = await page.getByTestId('dash-weather').boundingBox();
    await page.getByTestId('dash-top').dragTo(page.getByTestId('dash-weather'), { targetPosition: { x: 8, y: target.height / 2 } });
    expect(await order(page)).toEqual(['top', 'weather', 'tasks', 'week', 'secure']);
    // And in the list: drop Weather on the lower half of the last row, so it goes last.
    const row = await page.getByTestId('home-widget-secure').boundingBox();
    await page.getByTestId('home-widget-weather').dragTo(page.getByTestId('home-widget-secure'), { targetPosition: { x: 40, y: row.height - 4 } });
    expect(await order(page)).toEqual(['top', 'tasks', 'week', 'secure', 'weather']);
    await app.close();
  });

  test('look, size and colour apply to the card, and one look can go on every widget', async () => {
    const { app, page } = await launch();
    await page.getByTestId('nt-customize').click();
    await page.getByTestId('home-widget-weather-edit').click();
    await expect(page.getByTestId('home-editor-weather')).toBeVisible();
    await expect(page.getByTestId('dash-weather')).toHaveClass(/selected/);
    await page.getByTestId('home-look-weather-glow').click();
    await page.getByTestId('home-size-weather-wide').click();
    await page.getByTestId('home-color-weather-ff5fa2').click();
    const card = page.getByTestId('dash-weather');
    await expect(card).toHaveClass(/look-glow/);
    await expect(card).toHaveClass(/wide/);
    expect(await card.evaluate((n) => n.style.getPropertyValue('--accent'))).toBe('#ff5fa2');
    expect(await card.evaluate((n) => getComputedStyle(n).gridColumnStart)).toBe('span 2');
    await expect(page.getByTestId('home-widget-weather')).toContainText('Glow · Wide');

    // Back to the theme colour clears the override.
    await page.getByTestId('home-color-weather-theme').click();
    expect(await card.evaluate((n) => n.style.getPropertyValue('--accent'))).toBe('');

    await page.getByTestId('home-look-all').click();
    for (const id of ORDER) await expect(page.getByTestId(`dash-${id}`)).toHaveClass(/look-glow/);
    await expect(page.getByTestId('toast')).toContainText('Every widget is now glow');
    await app.close();
  });

  test('every look renders without breaking the card on every theme family', async () => {
    const { app, page } = await launch();
    for (const theme of ['glacier', 'paper', 'neon']) {
      await page.evaluate((t) => window.AuraThemes && document.querySelector(`[data-testid="nt-theme-${t}"]`).click(), theme);
      for (const look of ['glass', 'solid', 'outline', 'glow', 'bare']) {
        await page.evaluate((l) => window.__aura.home.set('top', { look: l }), look);
        const box = await page.getByTestId('dash-top').boundingBox();
        expect(box.height).toBeGreaterThanOrEqual(150);
        await expect(page.getByTestId('dash-top')).toHaveClass(new RegExp(`look-${look}`));
      }
    }
    await app.close();
  });

  test('sections can be hidden, and Widgets stays in step with the Settings switch', async () => {
    const { app, page } = await launch();
    await page.getByTestId('nt-customize').click();
    for (const [id, el] of [['clock', 'nt-clock'], ['search', 'nt-search-form'], ['links', 'nt-links'], ['themes', 'nt-theme-strip']]) {
      await page.getByTestId(`home-section-${id}`).uncheck();
      await expect(page.getByTestId(el)).toBeHidden();
    }
    await expect(page.getByTestId('nt-greeting')).toBeHidden();
    await page.getByTestId('home-section-widgets').uncheck();
    await expect(page.getByTestId('nt-dash')).toBeHidden();
    await page.getByTestId('drawer-tab-settings').click();
    await expect(page.getByTestId('set-dashboard')).not.toBeChecked();
    await page.getByTestId('set-dashboard').check();
    await page.getByTestId('drawer-tab-home').click();
    await expect(page.getByTestId('home-section-widgets')).toBeChecked();
    await expect(page.getByTestId('nt-dash')).toBeVisible();
    await page.getByTestId('home-section-clock').check();
    await expect(page.getByTestId('nt-clock')).toBeVisible();
    await app.close();
  });

  test('the whole home layout survives a restart, and Reset brings back the original', async () => {
    const first = await launch();
    await first.page.evaluate(() => {
      const h = window.__aura.home;
      h.set('top', { look: 'outline', size: 'wide', color: '#3ddc97' });
      h.set('secure', { on: false });
      h.setSection('search', false);
    });
    await first.page.getByTestId('nt-customize').click();
    await first.page.getByTestId('home-widget-top-up').click();
    await first.app.close();

    const { app, page } = await launch({ profileDir: first.userData });
    expect(await order(page)).toEqual(['weather', 'tasks', 'week', 'top', 'secure']);
    expect(await widget(page, 'top')).toEqual({ id: 'top', on: true, look: 'outline', size: 'wide', color: '#3ddc97' });
    expect((await widget(page, 'secure')).on).toBe(false);
    await expect(page.getByTestId('dash-top')).toHaveClass(/look-outline/);
    await expect(page.getByTestId('dash-secure')).toHaveCount(0);
    await expect(page.getByTestId('nt-search-form')).toBeHidden();

    await page.getByTestId('nt-customize').click();
    await page.getByTestId('home-reset').click();
    expect(await order(page)).toEqual(ORDER);
    expect(await widget(page, 'top')).toEqual({ id: 'top', on: true, look: 'glass', size: 'normal', color: '' });
    await expect(page.getByTestId('nt-search-form')).toBeVisible();
    await app.close();
  });

  test('invalid values are refused, and a damaged saved layout is repaired', async () => {
    const { app, page, userData } = await launch();
    // Validated setter: unknown widget, unknown look, a colour that is not #rrggbb, wrong types.
    const results = await page.evaluate(() => {
      const h = window.__aura.home;
      return [
        h.set('stocks', { on: false }),
        h.set('weather', { look: 'neon-rainbow' }),
        h.set('weather', { color: 'red' }),
        h.set('weather', { color: 'url(javascript:alert(1))' }),
        h.set('weather', { size: 'huge', on: 'yes' }),
        h.set('weather', null),
        h.setSection('ads', false),
        h.setSection('clock', 'no'),
      ];
    });
    expect(results).toEqual([false, false, false, false, false, false, false, false]);
    expect(await widget(page, 'weather')).toEqual({ id: 'weather', on: true, look: 'glass', size: 'normal', color: '' });

    // Repair: duplicates and unknown ids dropped, missing ones added at the end, bad fields reset.
    const repaired = await page.evaluate(() => window.__aura.home.normalize({
      sections: { clock: 'off', search: false, extra: true },
      widgets: [
        { id: 'top', look: 'glow', color: '#ABCDEF', size: 'wide' },
        { id: 'top', look: 'solid' },
        { id: '__proto__' },
        null,
        { id: 'week', on: 0, look: 42, color: '#12345' },
      ],
    }));
    expect(repaired.sections).toEqual({ clock: true, search: false, links: true, themes: true });
    expect(repaired.widgets.map((w) => w.id)).toEqual(['top', 'week', 'weather', 'tasks', 'secure']);
    expect(repaired.widgets[0]).toEqual({ id: 'top', on: true, look: 'glow', size: 'wide', color: '#abcdef' });
    expect(repaired.widgets[1]).toEqual({ id: 'week', on: true, look: 'glass', size: 'normal', color: '' });
    expect(await page.evaluate(() => window.__aura.home.normalize('garbage').widgets.length)).toBe(5);

    // A damaged settings file on disk: the new tab still comes up with all five widgets.
    await page.evaluate(() => {
      const s = JSON.parse(localStorage.getItem('aura:settings') || '{}');
      s.home = { widgets: 'not-a-list', sections: null };
      localStorage.setItem('aura:settings', JSON.stringify(s));
    });
    await app.close();
    const again = await launch({ profileDir: userData });
    expect(await order(again.page)).toEqual(ORDER);
    await expect(again.page.locator('#nt-dash .dash-card')).toHaveCount(5);
    await again.app.close();
  });

  test('opening the editor away from the new tab says where to look', async () => {
    const { app, page } = await launch();
    await page.getByTestId('address-bar').fill(html('<h1>Hi</h1>', 'A page'));
    await page.getByTestId('address-bar').dispatchEvent('keydown', { key: 'Enter' });
    await expect.poll(() => page.evaluate(() => window.__aura.tabs()[0].url)).toContain('data:text/html');
    await page.getByTestId('btn-settings').click();
    await page.getByTestId('drawer-tab-home').click();
    await expect(page.getByTestId('home-open-newtab')).toBeVisible();
    await page.getByTestId('home-widget-top-on').uncheck(); // settings still work from here
    expect((await widget(page, 'top')).on).toBe(false);
    await page.keyboard.press('Control+t');
    await expect(page.getByTestId('home-open-newtab')).toHaveCount(0); // on a new tab now: no note
    await expect(page.getByTestId('dash-top')).toHaveCount(0);
    await app.close();
  });

  test('Customize home is in the command palette', async () => {
    const { app, page } = await launch();
    await page.keyboard.press('Control+k');
    await page.getByTestId('palette-input').fill('customize home');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('pane-home')).toBeVisible();
    await expect(page.locator('body')).toHaveClass(/home-editing/);
    await app.close();
  });
});
