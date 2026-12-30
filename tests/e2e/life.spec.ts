import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { company, life, offlineRates, settle, zone } from './seed';

test.use({ timezoneId: zone, locale: 'en-GB' });
const pages = [
  ['', /Welcome back/],
  ['p/habits', /Habits/],
  ['p/tasks', /Tasks/],
  ['p/notes', /Notes/],
  ['p/money', /Money/],
  ['p/scripture', /Scripture/],
  ['p/analytics', /Insights/],
  ['p/goals', /Goals/],
  ['p/journal', /How is today/],
  ['plugins', /Assemble/],
  ['connections', /Connections/],
  ['settings', /Settings/],
] as const;
/** Set SHOTS to a folder to keep a picture of every page for a human look. */
async function picture(page: Page, name: string) {
  if (process.env.SHOTS)
    await page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true });
}
async function scan(page: Page) {
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  return result.violations.map((v) => [v.id, v.nodes.map((n) => [n.html, n.failureSummary])]);
}
// Two halves per device, so the sweep spreads evenly over the workers.
/** Rows and cards that cover each other pass every accessibility rule, so look for them directly. */
function overlaps(page: Page) {
  return page.evaluate(() => {
    const found: string[] = [];
    for (const parent of document.querySelectorAll(
      'main .stack, main .page, main .panel, main .line',
    )) {
      const boxes = [...parent.children]
        .filter((c) => !['absolute', 'fixed'].includes(getComputedStyle(c).position))
        .map((c) => [c, c.getBoundingClientRect()] as const)
        .filter(([, r]) => r.width > 1 && r.height > 1);
      boxes.forEach(([a, r], i) => {
        for (const [b, s] of boxes.slice(i + 1))
          if (
            Math.min(r.right, s.right) - Math.max(r.left, s.left) > 2 &&
            Math.min(r.bottom, s.bottom) - Math.max(r.top, s.top) > 2
          )
            found.push(`${a.textContent?.slice(0, 40)} / ${b.textContent?.slice(0, 40)}`);
      });
    }
    // Nothing inside a page may leave the normal flow and float over its neighbours.
    for (const e of document.querySelectorAll('main .line, main .panel'))
      if (getComputedStyle(e).position === 'fixed')
        found.push(`fixed: ${e.textContent?.slice(0, 40)}`);
    return found;
  });
}
async function inspect(page: Page, name: string) {
  await picture(page, name);
  const found: unknown[] = [...(await scan(page)), ...(await overlaps(page))];
  if (await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth))
    found.push('wider than the screen');
  return found.map((f) => [name, f]);
}
for (const [device, width, height, theme] of [
  ['desktop', 1440, 900, 'light'],
  ['desktop', 1440, 900, 'dark'],
  ['tablet', 820, 1180, 'light'],
  ['phone', 390, 844, 'light'],
  ['phone', 390, 844, 'dark'],
] as const)
  for (const [half, group] of [pages.slice(0, 6), pages.slice(6)].entries())
    test(`every page with a full life in it, ${device} ${theme}, part ${half + 1}`, async ({
      page,
    }) => {
      test.setTimeout(60_000);
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => {
        if (m.type() === 'error' && !/ERR_FAILED|net::/.test(m.text())) errors.push(m.text());
      });
      await offlineRates(page);
      await settle(page, [...life(), ...company()], theme);
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      const problems: unknown[] = [];
      for (const [path, heading] of group) {
        await page.goto(`/${path}`);
        await expect(page.getByRole('heading', { name: heading }).first()).toBeVisible();
        await expect(page.locator('main [role=status].loading')).toHaveCount(0);
        await page.waitForTimeout(500);
        problems.push(
          ...(await inspect(page, `${device}-${theme}-${path.replace('p/', '') || 'home'}`)),
        );
      }
      expect(problems).toEqual([]);
      expect(errors).toEqual([]);
    });

const inner = [
  ['p/money', ['Activity', 'Wallets', 'Budgets', 'Bills']],
  ['p/scripture', ['Reading plans']],
  ['p/journal', ['Week', 'Year']],
  ['p/analytics', ['90 days', 'Weekly digest']],
  ['p/habits', ['Graphs']],
  ['p/tasks', ['Upcoming', 'Board']],
] as const;
for (const [device, width, height, theme] of [
  ['desktop', 1440, 900, 'dark'],
  ['phone', 390, 844, 'light'],
] as const) {
  const prepare = async (page: Page) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await offlineRates(page);
    await settle(page, [...life(), ...company()], theme);
  };
  test(`every inner tab, ${device} ${theme}`, async ({ page }) => {
    test.setTimeout(60_000);
    await prepare(page);
    const problems: unknown[] = [];
    for (const [path, tabs] of inner) {
      await page.goto(`/${path}`);
      for (const tab of tabs) {
        await page.getByRole('main').getByRole('button', { name: tab, exact: true }).click();
        await page.waitForTimeout(400);
        problems.push(...(await inspect(page, `${device}-${theme}-tab-${tab.replace(' ', '-')}`)));
      }
    }
    expect(problems).toEqual([]);
  });
  test(`settings and a shared circle, ${device} ${theme}`, async ({ page }) => {
    test.setTimeout(60_000);
    await prepare(page);
    const problems: unknown[] = [];
    await page.goto('/settings');
    for (const tab of ['Backup & Restore', 'Trash', 'Account & Privacy']) {
      await page.getByRole('tab', { name: tab }).click();
      await page.waitForTimeout(300);
      problems.push(...(await inspect(page, `${device}-${theme}-tab-${tab.split(' ')[0]}`)));
    }
    await page.goto('/connections');
    await page.getByRole('button', { name: 'Invite someone' }).click();
    problems.push(...(await inspect(page, `${device}-${theme}-tab-Invite`)));
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Open circle' }).click();
    for (const module of ['money', 'journal']) {
      // The way in differs by screen size, and the command palette is on all of them.
      await page.keyboard.press('Control+k');
      await page.getByPlaceholder('Jump to a module or action…').fill(module);
      await page
        .getByRole('option', { name: module === 'money' ? /^Money/ : /Journal/ })
        .first()
        .click();
      await page.waitForTimeout(400);
      problems.push(...(await inspect(page, `${device}-${theme}-circle-${module}`)));
    }
    expect(problems).toEqual([]);
  });
}
