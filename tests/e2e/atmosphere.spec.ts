import { expect, type Page, test } from '@playwright/test';
import { assertLocalDate } from '@shared/dates/localDate';
import { screens, sound, summon } from './look';
import { life, offlineRates, onboard, settle, zone } from './seed';

test.use({ timezoneId: zone, locale: 'en-GB', reducedMotion: 'reduce' });
const instant = new Date('2026-06-18T09:30:00Z');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const subject = (page: Page, name: string) => page.getByRole('tab', { name, exact: true });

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
    await subject(page, 'Light').click();
    await button(page, theme === 'light' ? 'Golden hour' : 'Evening').click();
    for (const [name, label] of [
      ['Feel', 'studio-feel'],
      ['Scenery', 'studio-scenery'],
      ['Art', 'studio'],
    ] as const) {
      await subject(page, name).click();
      await picture(label);
    }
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
    if (/\/art\/(natural\/|painting\/)?coast-/.test(request.url())) coast.push(request.url());
  });
  await page.goto('/');
  await button(page, 'Coast').waitFor();
  expect(coast).toEqual([]);
  await button(page, 'Coast').click();
  await expect.poll(() => coast.length).toBeGreaterThan(0);
  await button(page, 'Evening').click();
  await button(page, 'Painting').click();
  await page.getByRole('button', { name: /Continue/ }).click();
  const html = page.locator('html');
  await button(page, 'Choose modules').waitFor();
  await expect(html).toHaveAttribute('data-world', 'coast');
  await expect(html).toHaveAttribute('data-light', 'evening');
  await expect(html).toHaveAttribute('data-art', 'painting');
  await button(page, 'Choose modules').click();
  await button(page, 'Review & launch').click();
  await button(page, 'Open my dashboard').click();
  await button(page, 'Art studio').click();
  for (const [name, choices] of [
    ['Art', ['Soft wash']],
    ['Light', ['Auto']],
    ['Feel', ['Smooth', 'Compact', 'Done']],
  ] as const) {
    await subject(page, name).click();
    for (const choice of choices) await button(page, choice).click();
  }
  await page.reload();
  await expect(page.locator('.tiles')).toBeVisible();
  for (const [attr, value] of Object.entries({
    light: 'morning',
    world: 'coast',
    art: 'painting',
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

test('every part of the scenery has its own switch, and the choices survive a restart', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(instant);
  await offlineRates(page);
  await settle(page, life(assertLocalDate('2026-06-18')));
  await page.goto('/');
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-art', 'natural');
  await expect(html).toHaveAttribute('data-world', 'river');
  for (const layer of [
    '.near-bank',
    '.fogbanks > i',
    '.flock',
    '.petals > i',
    '.ripple',
    '.ornaments',
  ])
    await expect(page.locator(layer).first(), layer).toBeVisible();
  await expect(page.locator('.midland')).toHaveCSS('background-image', /river-morning-path/);
  await page.goto('/settings');
  const main = page.locator('main');
  const scenery = main.getByRole('tabpanel', { name: 'Scenery', exact: true });
  const restore = scenery.getByRole('button', { name: 'Restore scenery' });
  await main.getByRole('button', { name: 'Artistic', exact: true }).click();
  await subject(page, 'Scenery').click();
  await expect(restore).toBeHidden();
  const switches = scenery.getByRole('switch');
  await expect(switches).toHaveCount(10);
  for (let i = 0; i < 10; i++) await switches.nth(i).click();
  await scenery.getByRole('button', { name: 'Slower', exact: true }).click();
  // The hours of the light appear when it follows the clock. It is 11:30 in Berlin.
  await subject(page, 'Light').click();
  await main.getByRole('button', { name: 'Auto', exact: true }).click();
  await expect(html).toHaveAttribute('data-light', 'morning');
  await main.getByLabel('Golden hour begins').selectOption('12:00');
  await expect(main.getByText(/golden hour at 12:00/)).toBeVisible();
  await sound(page);
  await page.clock.setFixedTime(new Date('2026-06-18T10:30:00Z'));
  await page.goto('/');
  await expect(page.locator('.tiles')).toBeVisible();
  await expect(html).toHaveAttribute('data-light', 'golden');
  await expect(html).toHaveAttribute('data-art', 'artistic');
  await expect(html).toHaveAttribute('data-pace', 'slow');
  for (const layer of [
    '.near-bank',
    '.fogbanks > i',
    '.flock',
    '.petals > i',
    '.ripple',
    '.tile > .cut',
  ])
    await expect(page.locator(layer).first(), layer).toBeHidden();
  await expect(page.locator('.midland')).toHaveCSS('background-image', 'none');
  await expect(page.locator('.ornaments')).toHaveCount(0);
  await sound(page);
  await page.goto('/settings');
  await subject(page, 'Scenery').click();
  await restore.click();
  await expect(html).toHaveAttribute('data-hide', '');
  await expect(html).toHaveAttribute('data-pace', 'flowing');
  // Restoring the scenery leaves the chosen style alone.
  await expect(html).toHaveAttribute('data-art', 'artistic');
  await expect(restore).toBeHidden();
});

test('every part of the feel follows the art until someone mixes their own', async ({ page }) => {
  await page.clock.setFixedTime(instant);
  await offlineRates(page);
  await settle(page, life(assertLocalDate('2026-06-18')));
  await page.goto('/settings');
  const html = page.locator('html');
  const main = page.locator('main');
  const feel = async (colour: string, texture: string, frame: string) => {
    await expect(html).toHaveAttribute('data-colour', colour);
    await expect(html).toHaveAttribute('data-texture', texture);
    await expect(html).toHaveAttribute('data-frame', frame);
  };
  const answer = (question: string, name: string) =>
    main.getByRole('group', { name: question }).getByRole('button', { name, exact: true });
  await feel('natural', 'natural', 'natural');
  const plain = await main.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await button(page, 'Artistic').click();
  await feel('artistic', 'artistic', 'artistic');
  expect(await main.evaluate(() => getComputedStyle(document.body).backgroundColor)).not.toBe(
    plain,
  );
  await subject(page, 'Feel').click();
  await answer('Colours', 'Painting').click();
  await answer('Texture', 'Washi').click();
  await answer('Frames', 'Brushed').click();
  await feel('painting', 'natural', 'painting');
  await sound(page);
  await page.reload();
  await feel('painting', 'natural', 'painting');
  await expect(html).toHaveAttribute('data-art', 'artistic');
  await subject(page, 'Feel').click();
  await main.getByRole('tabpanel').getByRole('button', { name: 'Match art' }).last().waitFor();
  // The way back stands beside the title, above the three rows that carry the same words.
  await page.locator('.studio-panel > header').getByRole('button', { name: 'Match art' }).click();
  await feel('artistic', 'artistic', 'artistic');
  await page.reload();
  await feel('artistic', 'artistic', 'artistic');
});

test('the accent goes along with the place until someone picks their own', async ({ page }) => {
  await onboard(page);
  const html = page.locator('html');
  await button(page, 'Art studio').click();
  await button(page, 'River valley').click();
  await subject(page, 'Feel').click();
  await button(page, 'Forest Sage').click();
  await subject(page, 'Art').click();
  await button(page, 'Open coast').click();
  await expect(html).toHaveAttribute('data-accent', 'slate');
  await subject(page, 'Feel').click();
  await button(page, 'Warm Ochre').click();
  await subject(page, 'Art').click();
  await button(page, 'Love letter').click();
  await expect(html).toHaveAttribute('data-accent', 'ochre');
});

test('all three worlds and all four lights keep the dashboard readable', async ({ page }) => {
  test.setTimeout(60000);
  await onboard(page);
  for (const world of ['Love letter', 'River valley', 'Open coast'])
    for (const light of ['Morning', 'Golden hour', 'Evening', 'Night']) {
      await button(page, 'Art studio').click();
      await button(page, world).click();
      await subject(page, 'Light').click();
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
  await subject(page, 'Light').click();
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
