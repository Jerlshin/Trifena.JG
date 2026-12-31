import { expect, type Page, test } from '@playwright/test';
import { assertLocalDate } from '@shared/dates/localDate';
import { household, rituals } from '../household';
import { screens, sound } from './look';
import { company, life, offlineRates, settle, zone } from './seed';

test.use({ timezoneId: zone, locale: 'en-GB', reducedMotion: 'reduce' });
const today = assertLocalDate('2026-06-18');
const instant = '2026-06-18T09:30:00.000Z';
/** One fixed day in a full life. Records keep the order they were written in. */
const samples = () =>
  [
    ...life(today),
    ...household(today),
    ...company(today),
    ...rituals(today).map((c) => [c.path, c.data] as const),
  ].map(([path, row]) => [path, { ...row, createdAt: instant, updatedAt: instant }]) as [
    string,
    unknown,
  ][];
const press = (page: Page, name: string | RegExp) =>
  page.getByRole('main').getByRole('button', { name, exact: true }).first().click();
type Visit = [name: string, path: string, heading: string | RegExp, then?: (p: Page) => unknown];

/** The browser storage a settled account leaves behind. Each worker prepares it once per theme. */
const prepared = new Map<string, [string, string][]>();
async function arrive(page: Page, theme: 'light' | 'dark') {
  const kept = prepared.get(theme);
  if (kept) {
    await page.goto('/favicon.svg');
    await page.evaluate((rows) => {
      for (const [key, value] of rows) localStorage.setItem(key, value);
    }, kept);
    return;
  }
  await settle(page, samples(), theme);
  prepared.set(theme, await page.evaluate(() => Object.entries({ ...localStorage })));
}

const groups: Record<string, Visit[]> = {
  days: [
    ['tasks', '/p/tasks', 'Tasks'],
    ['board', '/p/tasks', 'Tasks', (p) => press(p, 'Board')],
    ['time', '/p/rhythm', 'Time'],
    ['journal', '/p/journal', /How is today/],
    ['year', '/p/journal', /How is today/, (p) => press(p, 'Year')],
    ['body', '/p/body', 'Body'],
    ['goals', '/p/goals', 'Goals'],
    ['insights', '/p/analytics', 'Insights'],
  ],
  home: [
    ['scripture', '/p/scripture', 'Scripture'],
    ['people', '/p/people', 'People'],
    ['travel', '/p/travel', 'Travel'],
    ['upkeep', '/p/home', 'Upkeep'],
    ['library', '/p/library', 'Library'],
    ['decisions', '/p/decisions', 'Decisions'],
    ['hearth', '/p/hearth', 'Hearth'],
  ],
  core: [
    ['river', '/river', 'The River'],
    [
      'story',
      '/river',
      'The River',
      async (p) => {
        await press(p, 'Story Mode');
        await expect(p.locator('.story-page')).toBeVisible();
      },
    ],
    ['modules', '/plugins', /Assemble/],
    ['settings', '/settings', 'Settings'],
    ['rhythms', '/settings/automations', 'Settings'],
    ['backup', '/settings/backup', 'Settings'],
    ['trash', '/settings/trash', 'Settings'],
    ['account', '/settings/account', 'Settings'],
    ['forge', '/forge', /Craft your own/],
    [
      'forged',
      '/forge',
      /Craft your own/,
      async (p) => {
        await press(p, /^Install blueprint/);
        await press(p, 'Log entry');
        await p.getByLabel('Entry title').fill('Morning cortado');
        await p.getByLabel('Bean / Roaster').fill('La Cabra');
        await p.getByRole('button', { name: 'Save entry' }).click();
        await expect(p.getByText('Morning cortado')).toBeVisible();
        const toast = p.getByRole('button', { name: 'Dismiss notification' });
        for (let left = await toast.count(); left > 0; left--) await toast.first().click();
        await expect(toast).toHaveCount(0);
      },
    ],
  ],
  circle: [
    ['connections', '/connections', 'Connections'],
    ['permissions', '/connections', 'Connections', (p) => press(p, /permissions/i)],
    ['jar', '/connections', 'Connections', (p) => press(p, 'Rituals')],
    [
      'us',
      '/connections',
      'Connections',
      async (p) => {
        await press(p, 'Rituals');
        await press(p, 'State of Us');
      },
    ],
  ],
};
for (const { width, height, theme } of screens)
  for (const [group, visits] of Object.entries(groups))
    test(`${group}, ${width} ${theme}`, async ({ page }) => {
      test.setTimeout(60_000);
      await page.clock.setFixedTime(new Date(instant));
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await offlineRates(page);
      await arrive(page, theme);
      for (const [name, path, heading, then] of visits)
        await test.step(name, async () => {
          await page.goto(path);
          await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
          await expect(page.locator('.skeleton')).toHaveCount(0);
          // A page opens at its beginning, whatever it holds further down.
          expect(await page.evaluate(() => scrollY)).toBe(0);
          await then?.(page);
          await sound(page);
          await expect(page).toHaveScreenshot(`${width}-${theme}-${name}.png`, {
            animations: 'disabled',
            maxDiffPixelRatio: 0.0007,
          });
        });
      expect(errors).toEqual([]);
    });
