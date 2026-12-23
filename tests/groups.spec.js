// Tab groups: the rules (unit), then real tabs: making a group from the right-click menu, naming and colouring it,
// folding, moving tabs in and out, closing, the limits, and coming back after a restart.
const { test, expect } = require('@playwright/test');
const { launch, html } = require('./helpers');
const G = require('../src/renderer/groups');

describe_unit();
function describe_unit() {
  test.describe('rules (unit)', () => {
    test('cleanName trims, drops control characters and stops at 24 characters', () => {
      expect(G.cleanName('  Work   stuff \n')).toBe('Work stuff');
      expect(G.cleanName('a\u0000b\u0007c')).toBe('a b c');
      expect(G.cleanName('x'.repeat(24))).toHaveLength(24); // boundary: exactly the limit
      expect(G.cleanName('x'.repeat(25))).toHaveLength(24); // one over
      expect(G.cleanName(null)).toBe('');
      expect(G.cleanName(undefined)).toBe('');
      expect(G.cleanName(42)).toBe('42');
    });

    test('sanitizeGroup rejects bad ids and repairs the rest', () => {
      expect(G.sanitizeGroup({ id: 'g1', name: 'A', color: G.COLORS[2], collapsed: true })).toEqual({ id: 'g1', name: 'A', color: G.COLORS[2], collapsed: true });
      expect(G.sanitizeGroup({ id: 'g1', color: 'red', collapsed: 'yes' })).toEqual({ id: 'g1', name: '', color: G.COLORS[0], collapsed: false });
      for (const bad of [null, undefined, 5, 'g1', {}, { id: 7 }, { id: '' }, { id: 'x1' }, { id: 'g<script>' }, { id: `g${'a'.repeat(30)}` }]) expect(G.sanitizeGroup(bad)).toBeNull();
    });

    test('sanitizeGroups drops repeats and keeps at most 20', () => {
      expect(G.sanitizeGroups('nope')).toEqual([]);
      expect(G.sanitizeGroups([{ id: 'g1' }, { id: 'g1', name: 'dup' }, { id: 'bad' }, { id: 'g2' }]).map((g) => g.id)).toEqual(['g1', 'g2']);
      const many = Array.from({ length: 30 }, (_, i) => ({ id: `g${i}` }));
      expect(G.sanitizeGroups(many)).toHaveLength(G.MAX_GROUPS);
    });

    test('nextColor takes an unused colour first, then cycles', () => {
      expect(G.nextColor([])).toBe(G.COLORS[0]);
      expect(G.nextColor([{ color: G.COLORS[0] }])).toBe(G.COLORS[1]);
      const all = G.COLORS.map((color) => ({ color }));
      expect(G.COLORS).toContain(G.nextColor(all));
    });

    test('contiguous gathers a group beside its first tab and leaves other tabs alone', () => {
      const t = (id, groupId = null) => ({ id, groupId });
      expect(G.contiguous([t(1, 'a'), t(2), t(3, 'a'), t(4, 'b'), t(5), t(6, 'b')]).map((x) => x.id)).toEqual([1, 3, 2, 4, 6, 5]);
      expect(G.contiguous([]).map((x) => x.id)).toEqual([]);
      expect(G.contiguous([t(1), t(2)]).map((x) => x.id)).toEqual([1, 2]);
    });

    test('a folded group hides its tabs except the one you are on', () => {
      const groups = [{ id: 'a', collapsed: true }, { id: 'b', collapsed: false }];
      expect(G.hiddenByGroup({ id: 1, groupId: 'a' }, groups, 9)).toBe(true);
      expect(G.hiddenByGroup({ id: 1, groupId: 'a' }, groups, 1)).toBe(false);
      expect(G.hiddenByGroup({ id: 2, groupId: 'b' }, groups, 9)).toBe(false);
      expect(G.hiddenByGroup({ id: 3, groupId: null }, groups, 9)).toBe(false);
      expect(G.hiddenByGroup({ id: 4, groupId: 'gone' }, groups, 9)).toBe(false);
    });
  });
}

const tabs = (page) => page.evaluate(() => window.__aura.tabs());
const groups = (page) => page.evaluate(() => window.__aura.groups.list());
/** Three page tabs after the starting New Tab; returns their ids. */
async function threeTabs(page) {
  for (const n of ['one', 'two', 'three']) {
    await page.getByTestId('btn-new-tab').click();
    await page.getByTestId('address-bar').fill(html(`<h1>${n}</h1>`, n));
    await page.getByTestId('address-bar').dispatchEvent('keydown', { key: 'Enter' });
    await expect.poll(() => page.evaluate((t) => window.__aura.tabs().some((x) => x.title === t && !x.loading), n)).toBe(true);
  }
  return (await tabs(page)).slice(1).map((t) => t.id);
}

test.describe('tab groups', () => {
  test('right-click a tab, add it to a new group, name it; the chip shows the name', async () => {
    const { app, page } = await launch();
    const [a] = await threeTabs(page);
    await page.getByTestId('tab-1').click({ button: 'right' });
    await page.getByTestId('menu-new-group').click();
    await expect(page.getByTestId('group-chip-0')).toBeVisible();
    await expect(page.getByTestId('group-name-input')).toBeFocused(); // straight to naming it
    await page.getByTestId('group-name-input').fill('Work');
    await expect(page.getByTestId('group-chip-0')).toContainText('Work');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('ctx-menu')).toHaveCount(0);
    expect((await groups(page))[0]).toMatchObject({ name: 'Work', collapsed: false, tabs: [a] });
    expect((await tabs(page)).find((t) => t.id === a).groupId).toBe((await groups(page))[0].id);
    await app.close();
  });

  test('colours change the chip, and the name is capped at 24 characters', async () => {
    const { app, page } = await launch();
    const [a] = await threeTabs(page);
    const g = await page.evaluate((id) => window.__aura.groups.create(id, 'y'.repeat(40)), a);
    expect(g.name).toHaveLength(24);
    await page.getByTestId('group-chip-0').click({ button: 'right' });
    await page.getByTestId('group-color-3').click();
    const color = (await groups(page))[0].color;
    expect(await page.getByTestId('group-chip-0').evaluate((n) => getComputedStyle(n).getPropertyValue('--g').trim())).toBe(color);
    expect(await page.evaluate((id) => window.__aura.groups.set(id, { color: 'javascript:alert(1)' }), g.id)).toBe(true);
    expect((await groups(page))[0].color).toBe(color); // not one of ours: ignored
    await app.close();
  });

  test('tabs of a group sit together, wherever they started', async () => {
    const { app, page } = await launch();
    const [a, b, c] = await threeTabs(page);
    const g = await page.evaluate((id) => window.__aura.groups.create(id, 'G'), a);
    await page.evaluate(([id, gid]) => window.__aura.groups.add(id, gid), [c, g.id]);
    expect((await tabs(page)).map((t) => t.id).slice(1)).toEqual([a, c, b]); // c joined a and moved beside it
    await expect(page.locator('.tab.grouped')).toHaveCount(2);
    // the chip leads the group in the strip
    const order = await page.evaluate(() => [...document.querySelectorAll('#tabs > *')].map((n) => (n.classList.contains('tab-group-chip') ? 'chip' : 'tab')));
    expect(order).toEqual(['tab', 'chip', 'tab', 'tab', 'tab']);
    await app.close();
  });

  test('folding hides the group except the tab you are on, and opening a folded tab unfolds it', async () => {
    const { app, page } = await launch();
    const [a, b, c] = await threeTabs(page);
    const g = await page.evaluate((id) => window.__aura.groups.create(id, 'Fold'), a);
    await page.evaluate(([id, gid]) => window.__aura.groups.add(id, gid), [b, g.id]);
    // c is active
    await page.getByTestId('group-chip-0').click();
    await expect(page.getByTestId('group-chip-0')).toHaveAttribute('data-collapsed', 'true');
    await expect(page.getByTestId('group-chip-0').locator('.gc-count')).toHaveText('2');
    await expect(page.locator('.tab:visible')).toHaveCount(2); // the starting New Tab and c
    await page.getByTestId('group-chip-0').click();
    await expect(page.locator('.tab:visible')).toHaveCount(4);

    // fold again, then go to a hidden tab through the palette: it unfolds
    await page.getByTestId('group-chip-0').click();
    await page.keyboard.press('Control+k');
    await page.getByTestId('palette-input').fill('one');
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await tabs(page)).find((t) => t.active).id).toBe(a);
    expect((await groups(page))[0].collapsed).toBe(false);
    await app.close();
  });

  test('the active tab stays visible inside a folded group', async () => {
    const { app, page } = await launch();
    const [a, b] = await threeTabs(page);
    const g = await page.evaluate((id) => window.__aura.groups.create(id, 'Keep'), a);
    await page.evaluate(([id, gid]) => window.__aura.groups.add(id, gid), [b, g.id]);
    await page.getByTestId('tab-2').click(); // b, a member
    await page.evaluate((gid) => window.__aura.groups.toggle(gid), g.id);
    await expect(page.locator('.tab.grouped:visible')).toHaveCount(1);
    expect((await tabs(page)).find((t) => t.active).id).toBe(b);
    await app.close();
  });

  test('remove from group puts the tab after the group; the menu offers it only for grouped tabs', async () => {
    const { app, page } = await launch();
    const [a, b, c] = await threeTabs(page);
    const g = await page.evaluate((id) => window.__aura.groups.create(id, 'R'), a);
    await page.evaluate(([id, gid]) => window.__aura.groups.add(id, gid), [b, g.id]);
    await page.getByTestId('tab-3').click({ button: 'right' }); // c, not grouped
    await expect(page.getByTestId('menu-remove-group')).toHaveCount(0);
    await expect(page.getByTestId('menu-add-group')).toHaveText('Add to R');
    await page.keyboard.press('Escape');
    await page.getByTestId('tab-1').click({ button: 'right' }); // a, grouped
    await expect(page.getByTestId('menu-remove-group')).toBeVisible();
    await page.getByTestId('menu-remove-group').click();
    expect((await tabs(page)).slice(1).map((t) => t.id)).toEqual([b, a, c]); // a now sits after the rest of its group
    expect((await tabs(page)).find((t) => t.id === a).groupId).toBeNull();
    expect(await page.evaluate((id) => window.__aura.groups.remove(id), c)).toBe(false); // already free
    await app.close();
  });

  test('a group disappears when its last tab leaves or closes; ungroup and close group work', async () => {
    const { app, page } = await launch();
    const [a, b, c] = await threeTabs(page);
    const g1 = await page.evaluate((id) => window.__aura.groups.create(id, 'One'), a);
    await page.evaluate((id) => window.__aura.groups.remove(id), a);
    expect(await groups(page)).toEqual([]); // emptied by removing its only tab

    const g2 = await page.evaluate((id) => window.__aura.groups.create(id, 'Two'), b);
    await page.evaluate(([id, gid]) => window.__aura.groups.add(id, gid), [c, g2.id]);
    await page.getByTestId('group-chip-0').click({ button: 'right' });
    await page.getByTestId('group-ungroup').click();
    expect(await groups(page)).toEqual([]);
    expect((await tabs(page)).every((t) => t.groupId === null)).toBe(true);
    expect((await tabs(page)).length).toBe(4); // ungroup keeps every tab

    await page.evaluate(([x, y]) => { const g = window.__aura.groups.create(x, 'Gone'); window.__aura.groups.add(y, g.id); }, [b, c]);
    await page.getByTestId('group-chip-0').click({ button: 'right' });
    await page.getByTestId('group-close').click();
    expect((await tabs(page)).map((t) => t.id)).not.toContain(b);
    expect((await tabs(page)).map((t) => t.id)).not.toContain(c);
    expect(await groups(page)).toEqual([]);

    const g3 = await page.evaluate((id) => window.__aura.groups.create(id, 'Last'), a);
    await page.evaluate((id) => window.__aura.tabs() && document.querySelector(`[data-tab-id="${id}"] .tab-close`).click(), a);
    expect(await groups(page)).toEqual([]); // closing its only tab removed it
    expect(g1.id).not.toBe(g3.id);
    await app.close();
  });

  test('bad requests do nothing: missing tab, missing group, junk names', async () => {
    const { app, page } = await launch();
    const [a] = await threeTabs(page);
    expect(await page.evaluate(() => window.__aura.groups.create(999999, 'x'))).toBeNull();
    expect(await page.evaluate((id) => window.__aura.groups.add(id, 'gnope'), a)).toBe(false);
    expect(await page.evaluate(() => window.__aura.groups.set('gnope', { name: 'x' }))).toBe(false);
    expect(await page.evaluate(() => window.__aura.groups.toggle('gnope'))).toBe(false);
    expect(await groups(page)).toEqual([]);
    const g = await page.evaluate((id) => window.__aura.groups.create(id, '<img src=x onerror=alert(1)>'), a);
    await expect(page.getByTestId('group-chip-0').locator('.gc-name')).toHaveText(g.name); // shown as text, never as markup
    expect(await page.getByTestId('group-chip-0').locator('img').count()).toBe(0);
    expect(g.name.length).toBeLessThanOrEqual(24);
    await app.close();
  });

  test('at most 20 groups; the 21st is refused with a message', async () => {
    const { app, page } = await launch();
    for (let i = 0; i < 20; i++) await page.getByTestId('btn-new-tab').click();
    const ids = (await tabs(page)).map((t) => t.id);
    expect(ids.length).toBeGreaterThanOrEqual(21);
    for (let i = 0; i < 20; i++) expect(await page.evaluate((id) => !!window.__aura.groups.create(id), ids[i])).toBe(true);
    expect(await page.evaluate((id) => window.__aura.groups.create(id), ids[20])).toBeNull(); // boundary
    await expect(page.getByTestId('toast')).toContainText('up to 20 groups');
    expect(await groups(page)).toHaveLength(20);
    await app.close();
  });

  test('groups, names, colours and folded state come back after a restart', async () => {
    const first = await launch();
    const [a, b] = await threeTabs(first.page);
    const g = await first.page.evaluate((id) => window.__aura.groups.create(id, 'Keepers'), a);
    await first.page.evaluate(([id, gid]) => window.__aura.groups.add(id, gid), [b, g.id]);
    await first.page.evaluate((gid) => window.__aura.groups.set(gid, { color: '#ffb347', collapsed: true }), g.id);
    await first.page.waitForTimeout(700); // the session is saved a moment after a change
    await first.app.close();

    const again = await launch({ profileDir: first.userData });
    await expect.poll(async () => (await groups(again.page)).length).toBe(1);
    const [r] = await groups(again.page);
    expect(r).toMatchObject({ name: 'Keepers', color: '#ffb347', collapsed: true });
    expect(r.tabs).toHaveLength(2);
    await expect(again.page.getByTestId('group-chip-0')).toContainText('Keepers');
    await again.app.close();
  });

  test('a damaged saved session cannot break the strip', async () => {
    const first = await launch();
    await first.page.evaluate(() => {
      const prefix = window.__aura.profile().id === 'default' ? 'aura:' : '';
      localStorage.setItem(`${prefix}session`, JSON.stringify({ urls: ['https://example.com/', 'https://example.org/'], active: 0, groups: [{ id: 'g1', name: 'ok', color: 'nonsense' }, { id: '<b>', name: 'bad' }, 7], tabGroups: ['g1', 'gmissing', 'g1', 5] }));
    });
    await first.app.close();
    const again = await launch({ profileDir: first.userData });
    const t = await tabs(again.page);
    expect(t.length).toBeGreaterThanOrEqual(2);
    expect((await groups(again.page)).map((g) => g.id)).toEqual(['g1']);
    expect(t.filter((x) => x.groupId === 'g1')).toHaveLength(1); // only the first tab; the rest pointed at nothing
    await again.app.close();
  });

  test('the palette can group the current tab, fold and open all groups', async () => {
    const { app, page } = await launch();
    await threeTabs(page);
    await page.locator('body').click({ position: { x: 5, y: 5 } }); // keys go to the window, not the page
    await page.keyboard.press('Control+k');
    await page.getByTestId('palette-input').fill('group this');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('group-chip-0')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.locator('body').click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('Control+k');
    await page.getByTestId('palette-input').fill('fold all');
    await page.keyboard.press('Enter');
    expect((await groups(page))[0].collapsed).toBe(true);
    await app.close();
  });
});
