import { fullScopes } from '@core/connections/model';
import { base } from '@core/data/documents';
import { expect, type Page, test } from '@playwright/test';
import { assertLocalDate } from '@shared/dates/localDate';
import { household, rituals } from '../household';
import { overlaps, scan } from './look';
import { faint } from './painted';
import { company, life, offlineRates, settle, uid, zone } from './seed';

test.use({ timezoneId: zone, locale: 'en-GB', reducedMotion: 'reduce' });
const today = assertLocalDate('2026-06-18');
/** A life with a circle called Garden, and Bea, who opened Habits and Tasks to this person. */
const lived = () =>
  [
    ...life(today),
    ...household(today),
    ...company(today),
    ...rituals(today).map((c) => [c.path, c.data] as const),
    [
      `grants/Bea_${uid}`,
      {
        ...base(`Bea_${uid}`),
        owner: 'Bea',
        viewer: uid,
        label: 'Bea',
        circle: 'garden',
        ownerJoin: 'r1',
        viewerJoin: 'r0',
        scopes: {
          ...Object.fromEntries(Object.keys(fullScopes).map((m) => [m, 'private'])),
          habits: 'view_only',
          tasks: 'view_only',
        },
      },
    ] as const,
  ] as [string, unknown][];
async function arrive(page: Page, width: number, height: number, theme = 'light') {
  const broken: string[] = [];
  page.on('pageerror', (e) => broken.push(e.message));
  await page.setViewportSize({ width, height });
  await page.clock.setFixedTime(new Date('2026-06-18T10:30:00+02:00'));
  await offlineRates(page);
  await settle(page, lived(), theme);
  return broken;
}
const lamp = (page: Page, name: string) =>
  page.getByRole('button', { name: `About ${name}`, exact: true }).first();
const pane = (page: Page, title: string) => page.getByRole('dialog', { name: title, exact: true });
async function read(page: Page, name: string, title: string) {
  await lamp(page, name).click();
  const words = await pane(page, title).locator('.told').innerText();
  await page.keyboard.press('Escape');
  await expect(pane(page, title)).toHaveCount(0);
  return words;
}
async function enter(page: Page, space: RegExp) {
  await page
    .locator('.horizon [aria-haspopup]')
    .filter({ hasText: /Mine|Circle|Viewing/ })
    .first()
    .click();
  await page.getByRole('button', { name: space }).first().click();
  await expect(page.locator('.scope').first()).toBeVisible();
}
const inside = async (page: Page, title: string) => {
  const box = await pane(page, title).boundingBox();
  const { width = 0, height = 0 } = page.viewportSize() ?? {};
  if (!box) throw Error('The tip is not on screen');
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(width);
  expect(Math.floor(box.y + box.height)).toBeLessThanOrEqual(height);
  return box;
};

test('on a desk a tip opens beside its lantern, and only when asked', async ({ page }) => {
  const broken = await arrive(page, 1440, 900);
  await page.goto('/p/habits');
  const lantern = lamp(page, 'Habits');
  // Passing over it or reaching it by keyboard lights it. It opens nothing.
  await lantern.hover();
  await page.waitForTimeout(700);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await lantern.focus();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(lantern).toHaveAttribute('aria-expanded', 'false');

  await page.keyboard.press('Enter');
  await expect(pane(page, 'Habits')).toBeFocused();
  await expect(lantern).toHaveAttribute('aria-expanded', 'true');
  const at = await lantern.boundingBox();
  const box = await inside(page, 'Habits');
  expect(box.width).toBeLessThan(440);
  expect(Math.abs(box.y - ((at?.y ?? 0) + (at?.height ?? 0)))).toBeLessThan(24);
  expect(await scan(page)).toEqual([]);
  expect(await faint(page)).toEqual([]);
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Close habits' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(pane(page, 'Habits')).toHaveCount(0);
  await expect(lantern).toBeFocused();

  // The page behind stays in use: one press puts the tip away and does what it was meant to do.
  await lantern.click();
  await expect(pane(page, 'Habits')).toBeVisible();
  await page.getByRole('main').getByRole('button', { name: 'Graphs', exact: true }).click();
  await expect(pane(page, 'Habits')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Graphs', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  // The same lantern closes what it opened.
  await lantern.click();
  await expect(pane(page, 'Habits')).toBeVisible();
  await lantern.click();
  await expect(pane(page, 'Habits')).toHaveCount(0);
  expect(broken).toEqual([]);
});

test('in the hand a tip rises from below', async ({ page }) => {
  const broken = await arrive(page, 390, 844);
  for (const [path, name] of [
    ['/p/tasks', 'Tasks'],
    ['/p/hearth', 'Hearth'],
    ['/connections', 'Connections'],
  ] as const) {
    await page.goto(path);
    await lamp(page, name).click();
    await expect(pane(page, name)).toBeVisible();
    await expect(pane(page, name).locator('.told-what')).toBeVisible();
    await page.waitForTimeout(350);
    const box = await inside(page, name);
    expect(box.width).toBeGreaterThan(360);
    expect(box.y + box.height).toBeGreaterThan(820);
    expect(await scan(page)).toEqual([]);
    await pane(page, name)
      .getByRole('button', { name: /^Close/ })
      .click();
    await expect(pane(page, name)).toHaveCount(0);
    await expect(lamp(page, name)).toBeFocused();
  }
  expect(broken).toEqual([]);
});

test('a tip tells the truth about the space someone stands in', async ({ page }) => {
  await arrive(page, 1440, 900);
  await page.goto('/p/tasks');
  expect(await read(page, 'Tasks', 'Tasks')).toContain('Only you, until you share something');
  await page.goto('/p/journal');
  const pages = await read(page, 'the Journal', 'The Journal');
  expect(pages).toContain('Only you, always');

  await page.goto('/p/tasks');
  await enter(page, /^Garden/);
  const shared = await read(page, 'Tasks', 'Tasks');
  expect(shared).toContain('Everyone in Garden who may open this room');
  expect(shared).not.toContain('Only you');
  expect(await read(page, 'this space', 'This space')).toContain('You are in Garden');

  await enter(page, /^Viewing Bea/);
  const looking = await read(page, 'Tasks', 'Tasks');
  expect(looking).toContain('Bea opened this to you. You can look and change nothing.');
  expect(looking).not.toContain('Only you');
  expect(await read(page, 'this space', 'This space')).toContain('what they marked for sharing');
});

test('a tip inside a sheet closes by itself and leaves the sheet', async ({ page }) => {
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ] as const) {
    if (width === 1440) await arrive(page, width, height);
    await page.setViewportSize({ width, height });
    await page.goto('/connections');
    await page.getByRole('button', { name: 'Edit permissions for Bea' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(1);
    await lamp(page, 'levels of access').click();
    const tip = pane(page, 'Levels of access');
    await expect(tip).toContainText('Totals only');
    await page.waitForTimeout(300);
    await inside(page, 'Levels of access');
    expect(await scan(page)).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(tip).toHaveCount(0);
    await expect(page.getByRole('dialog')).toHaveCount(1);
    await expect(lamp(page, 'levels of access')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
});

test('the bars and the sky menu explain themselves too', async ({ page }) => {
  await arrive(page, 1440, 900);
  await page.goto('/');
  await page.getByRole('button', { name: 'Trifena Horizon menu' }).click();
  const menu = page.getByRole('navigation', { name: 'World and system' });
  await expect(menu).toBeVisible();
  await lamp(page, 'Sanctuary').click();
  await expect(pane(page, 'Sanctuary')).toContainText('puts everything away but the page');
  await page.keyboard.press('Escape');
  await expect(pane(page, 'Sanctuary')).toHaveCount(0);
  // The menu is still there, with the focus where it was.
  await expect(menu).toBeVisible();
  await expect(lamp(page, 'Sanctuary')).toBeFocused();
});

test('one switch in Settings takes every lantern away, and brings them back', async ({ page }) => {
  const broken = await arrive(page, 1440, 900);
  const rooms = ['/', '/p/habits', '/p/money', '/p/hearth', '/river', '/connections', '/forge'];
  const count = async () => {
    const found: Record<string, number> = {};
    for (const room of rooms) {
      await page.goto(room);
      await expect(page.locator('main h1').first()).toBeVisible();
      await expect(page.locator('.skeleton')).toHaveCount(0);
      await page.waitForTimeout(150);
      found[room] = await page.locator('.lamp').count();
    }
    return found;
  };
  const before = await count();
  for (const room of rooms.slice(1)) expect(before[room], room).toBeGreaterThan(0);

  await page.goto('/settings');
  await page.getByRole('tab', { name: 'Controls', exact: true }).click();
  const toggle = page.getByRole('main').getByRole('switch', { name: 'Tips', exact: true });
  await expect(toggle).toBeChecked();
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await expect(page.locator('.lamp')).toHaveCount(0);
  // Nothing is left where a lantern stood. What remains is as large as the words in it.
  const after = await count();
  for (const room of rooms) expect(after[room], room).toBe(0);
  await page.goto('/p/money');
  await expect(page.locator('main h1')).toBeVisible();
  const spare = await page.locator('.lit').evaluateAll((all) =>
    all.map((e) => {
      const words = e.firstElementChild?.getBoundingClientRect();
      const box = e.getBoundingClientRect();
      return [e.childElementCount, Math.round(box.height - (words?.height ?? 0))];
    }),
  );
  expect(spare).toEqual(spare.map(() => [1, 0]));
  expect(await overlaps(page)).toEqual([]);
  expect(await scan(page)).toEqual([]);

  // It is kept with the other preferences, and a new visit finds it again.
  await page.goto('/settings');
  await page.getByRole('tab', { name: 'Controls', exact: true }).click();
  await expect(toggle).not.toBeChecked();
  await toggle.click();
  await expect(page.locator('.lamp').first()).toBeVisible();
  expect(await count()).toEqual(before);
  expect(broken).toEqual([]);
});

// The pane is glass, and every art and light gives that glass another colour.
for (const style of ['Natural', 'Artistic', 'Painting'] as const)
  for (const light of ['Morning', 'Golden hour', 'Evening', 'Night'] as const)
    test(`a tip stays readable, ${style}, ${light}`, async ({ page }) => {
      test.setTimeout(60_000);
      await arrive(page, 1440, 900, light === 'Night' || light === 'Evening' ? 'dark' : 'light');
      for (const world of ['Love letter', 'River valley', 'Open coast']) {
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.goto('/settings');
        const main = page.locator('main');
        await page.getByRole('tab', { name: 'Light', exact: true }).click();
        await main.getByRole('button', { name: light, exact: true }).click();
        await page.getByRole('tab', { name: 'Art', exact: true }).click();
        await main.getByRole('button', { name: style, exact: true }).click();
        const print = main.getByRole('button', { name: world });
        if ((await print.getAttribute('aria-pressed')) !== 'true') await print.click();
        await expect(print).toHaveAttribute('aria-pressed', 'true');
        await page.goto('/p/habits');
        for (const [width, height] of [
          [1440, 900],
          [390, 844],
        ] as const) {
          await page.setViewportSize({ width, height });
          await lamp(page, 'Habits').click();
          await expect(pane(page, 'Habits').locator('.told-seen')).toBeVisible();
          await page.evaluate(() => document.fonts.ready);
          await page.waitForTimeout(300);
          expect.soft(await faint(page), `${world} ${width}`).toEqual([]);
          expect.soft(await scan(page), `${world} ${width}`).toEqual([]);
          await page.keyboard.press('Escape');
          await expect(pane(page, 'Habits')).toHaveCount(0);
        }
      }
    });
