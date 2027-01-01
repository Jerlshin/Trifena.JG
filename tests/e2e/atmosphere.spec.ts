import { expect, type Page, test } from '@playwright/test';
import { assertLocalDate } from '@shared/dates/localDate';
import { screens, sound, summon } from './look';
import { life, offlineRates, onboard, settle, zone } from './seed';

test.use({ timezoneId: zone, locale: 'en-GB', reducedMotion: 'reduce' });
const instant = new Date('2026-06-18T09:30:00Z');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

for (const { width, height, theme } of screens) {
  test(`Studio, coast and first wallet · ${width} ${theme}`, async ({ page }) => {
    test.setTimeout(60000);
    await page.clock.setFixedTime(instant);
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    await offlineRates(page);
    async function picture(label: string) {
      await sound(page);
      await expect(page).toHaveScreenshot(`${width}-${theme}-${label}.png`, {
        animations: 'disabled',
        maxDiffPixelRatio: 0.0007,
      });
    }
    await settle(page, [], theme);
    await page.goto('/p/money');
    await expect(page.locator('.wallet-start')).toBeVisible();
    await picture('wallet');
    expect(await page.locator('.accounts').evaluate((e) => e.clientWidth)).toBeLessThanOrEqual(480);
    await button(page, 'Art studio').click();
    await button(page, 'Open coast').click();
    await button(page, theme === 'light' ? 'Golden hour' : 'Evening').click();
    await picture('studio');
    await page.keyboard.press('Escape');
    await page.goto('/');
    await expect(page.locator('.tiles')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-world', 'coast');
    await expect(page.locator('html')).toHaveAttribute(
      'data-light',
      theme === 'light' ? 'golden' : 'evening',
    );
    await picture('coast');
    const layout = await page.locator('.tiles').evaluate((root) => {
      const tiles = [...root.querySelectorAll(':scope > .tile')].map((t) =>
        t.getBoundingClientRect(),
      );
      return {
        covered: [...root.querySelectorAll('.tile > .cut')].some((cut) => {
          const a = cut.getBoundingClientRect();
          return [...(cut.parentElement?.querySelectorAll('button, input, textarea') ?? [])].some(
            (control) => {
              const b = control.getBoundingClientRect();
              return (
                Math.min(a.right, b.right) > Math.max(a.left, b.left) &&
                Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top)
              );
            },
          );
        }),
        width: Math.min(...tiles.map((t) => t.width)),
        overlap: tiles.some((a, i) =>
          tiles
            .slice(i + 1)
            .some(
              (b) =>
                Math.min(a.right, b.right) > Math.max(a.left, b.left) + 1 &&
                Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top) + 1,
            ),
        ),
      };
    });
    expect(layout.width).toBeGreaterThan(width === 390 ? 320 : 160);
    expect(layout.covered).toBe(false);
    expect(layout.overlap).toBe(false);
    await page.goto('/p/notes');
    await expect(button(page, 'Start writing')).toBeVisible();
    await picture('fresh-page');
    await expect(page.getByText(/Daily totals sharing/)).toHaveCount(0);
    await button(page, 'Module options').click();
    await expect(page.getByText(/Daily totals sharing/)).toBeVisible();
  });
}

test('public art carries into first setup, device comfort and auto light survive a restart', async ({
  page,
  context,
}) => {
  await page.clock.setFixedTime(instant);
  const coast: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/art/coast-')) coast.push(request.url());
  });
  await page.goto('/');
  await button(page, 'Coast').waitFor();
  expect(coast).toEqual([]);
  await button(page, 'Coast').click();
  await expect.poll(() => coast.length).toBeGreaterThan(0);
  await button(page, 'Evening').click();
  await page.getByRole('button', { name: /Continue/ }).click();
  const html = page.locator('html');
  await button(page, 'Choose modules').waitFor();
  await expect(html).toHaveAttribute('data-world', 'coast');
  await expect(html).toHaveAttribute('data-light', 'evening');
  await button(page, 'Choose modules').click();
  await button(page, 'Review & launch').click();
  await button(page, 'Open my dashboard').click();
  await button(page, 'Art studio').click();
  for (const name of ['Auto', 'Soft wash', 'Smooth', 'Compact', 'Done'])
    await button(page, name).click();
  await page.reload();
  await expect(page.locator('.tiles')).toBeVisible();
  for (const [attr, value] of Object.entries({
    light: 'morning',
    world: 'coast',
    richness: 'wash',
    surface: 'studio',
    density: 'compact',
  }))
    await expect(html).toHaveAttribute(`data-${attr}`, value);
  await page.clock.setFixedTime(new Date('2026-06-18T14:00:00Z'));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(html).toHaveAttribute('data-light', 'golden');
  await context.setOffline(true);
  await button(page, 'Art studio').click();
  await button(page, 'Paper').click();
  await button(page, 'Done').click();
  await expect(page.locator('.woodcut')).toHaveCSS('opacity', '0');
  await context.setOffline(false);
  await page.reload();
  await expect(html).toHaveAttribute('data-richness', 'paper');
});

test('art stays decorative, the Horizon can be pinned and the timeline works by keyboard', async ({
  page,
}) => {
  await offlineRates(page);
  await page.clock.setFixedTime(instant);
  await settle(page, life(assertLocalDate('2026-06-18')));
  await page.goto('/river');
  const range = page.getByRole('slider', { name: 'Move back through the days' });
  await range.focus();
  await page.keyboard.press('ArrowRight');
  await expect(range).toHaveValue('1');
  await button(page, 'Trifena Horizon menu').click();
  await button(page, 'Pin Horizon Bar').click();
  await expect(button(page, 'Pin Horizon Bar')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(button(page, 'Trifena Horizon menu')).toBeFocused();
  await page.mouse.move(480, 280);
  await expect(page.locator('.woodcut')).toHaveCSS('transform', 'none');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(page.locator('.landscape')).toHaveAttribute('data-still', 'false');
  await page.mouse.move(90, 120);
  await expect(page.locator('.woodcut')).not.toHaveCSS('transform', 'none');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('.woodcut')).toHaveCSS('transform', 'none');
});

test('all three worlds and all four lights keep the dashboard readable', async ({ page }) => {
  test.setTimeout(60000);
  await onboard(page);
  for (const world of ['Love letter', 'River valley', 'Open coast'])
    for (const light of ['Morning', 'Golden hour', 'Evening', 'Night']) {
      await button(page, 'Art studio').click();
      await button(page, world).click();
      await button(page, light).click();
      await button(page, 'Done').click();
      await sound(page);
    }
});

test('the phone grip settles after a small pull and dismisses on a full gesture', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await onboard(page);
  await button(page, 'Art studio').click();
  await button(page, 'Open coast').waitFor();
  const grip = button(page, 'Dismiss sheet');
  async function pull(distance: number) {
    const box = await grip.boundingBox();
    if (!box) throw new Error('Missing sheet grip');
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + distance, { steps: 5 });
    await page.mouse.up();
  }
  await pull(30);
  await expect(grip).toBeVisible();
  await pull(96);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(button(page, 'Art studio')).toBeFocused();
});

test('a thousand tasks still make a short, responsive focus list', async ({ page }) => {
  await page.clock.setFixedTime(instant);
  await offlineRates(page);
  const template = life(assertLocalDate('2026-06-18')).find(([path]) =>
    path.endsWith('/tasks/items/seeds'),
  );
  if (!template) throw new Error('Missing dated task fixture');
  const [key, row] = template;
  const tasks: [string, unknown][] = Array.from({ length: 1000 }, (_, i) => {
    const id = `seeds-${i}`;
    return [key.replace(/seeds$/, id), { ...row, id }];
  });
  await settle(page, tasks);
  await page.goto('/');
  for (const [width, height] of [
    [1440, 900],
    [820, 1180],
    [390, 844],
    [1440, 900],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect(page.locator('.tiles .task-link')).toHaveCount(2);
    await sound(page);
  }
  await button(page, 'Trifena Horizon menu').click();
  await button(page, 'Toggle Low-Battery Mode').click();
  await expect(page.locator('.tiles .task-link')).toHaveCount(1);
  await expect(page.locator('.landscape')).toHaveAttribute('data-still', 'true');
});

test('all elevated surfaces inherit art worlds, phone scripture opens cleanly, and inspector restores focus', async ({
  page,
}) => {
  test.setTimeout(60000);
  await page.clock.setFixedTime(instant);
  await offlineRates(page);
  await settle(page, life(assertLocalDate('2026-06-18')), 'dark');
  // Switch to Open coast + Evening and verify elevated modules and forged tracker stay sound.
  await page.goto('/');
  await button(page, 'Art studio').click();
  await button(page, 'Open coast').click();
  await button(page, 'Evening').click();
  await button(page, 'Done').click();
  for (const path of [
    '/p/tasks',
    '/p/goals',
    '/p/journal',
    '/p/scripture',
    '/p/rhythm',
    '/forge',
  ]) {
    await page.goto(path);
    await expect(page.locator('.showcase')).toBeVisible();
    await sound(page);
  }
  // Install a Forge blueprint and verify the generated module inherits the Living Artwork shell.
  await page
    .getByRole('button', { name: /^Install blueprint/ })
    .first()
    .click();
  await expect(page.locator('.showcase')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-world', 'coast');
  await expect(page.locator('html')).toHaveAttribute('data-light', 'evening');
  await sound(page);
  // Open Inspector drawer from The River (via SPA navigation so session index is warm) and confirm Escape restores focus.
  await summon(page);
  await button(page, 'Tasks').click();
  await expect(page.getByRole('heading', { name: 'Tasks', level: 1 })).toBeVisible();
  await summon(page);
  await button(page, 'The River').click();
  const moment = page.locator('.moment .entry-name', { hasText: 'Call the dentist' }).first();
  await moment.click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByLabel('Item inspector')).toBeVisible();
  await sound(page);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(moment).toBeFocused();
  // On phone, Scripture opens directly as one verse reading page with the index toggle.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/p/scripture');
  await expect(page.getByRole('button', { name: /^Browse verses/ })).toBeVisible();
  await expect(page.locator('.manuscript')).toBeVisible();
  await sound(page);
});

test('Home reserves its ink ornaments for the gaps between widgets', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await offlineRates(page);
  await settle(page, life());
  await page.goto('/');
  await expect(page.locator('.tiles .ornaments')).toBeAttached();
  for (const width of [1440, 820]) {
    await page.setViewportSize({ width, height: 900 });
    await expect
      .poll(() =>
        page.locator('.tiles').evaluate((grid) => {
          const rooms = Array.from(grid.querySelectorAll('.tile'), (t) =>
            t.getBoundingClientRect(),
          );
          const cuts = Array.from(grid.querySelectorAll('.ornaments .cut'), (t) =>
            t.getBoundingClientRect(),
          );
          return (
            cuts.length > 0 &&
            cuts.every(
              (a) =>
                a.width > 0 &&
                rooms.every(
                  (b) =>
                    a.bottom <= b.top ||
                    a.top >= b.bottom ||
                    a.right <= b.left ||
                    a.left >= b.right,
                ),
            )
          );
        }),
      )
      .toBeTruthy();
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('.tiles .ornaments')).toHaveCount(0);
});
