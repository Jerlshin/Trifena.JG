import { expect, type Page, test } from '@playwright/test';
import { assertLocalDate } from '@shared/dates/localDate';
import { fullLife } from '../fullLife';
import { lookUp, sound, summon } from './look';
import { life, offlineRates, settle, zone } from './seed';

test.use({ timezoneId: zone, locale: 'en-GB', reducedMotion: 'reduce' });
const instant = '2026-06-18T09:30:00.000Z';
const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' });
const nav = (page: Page) => page.locator('.dock');
const bar = (page: Page) => page.locator('.horizon');
const viewports = [
  [1440, 900],
  [820, 1180],
  [390, 844],
] as const;
const lights = [
  ['Morning', 'light'],
  ['Golden hour', 'light'],
  ['Evening', 'dark'],
  ['Night', 'dark'],
] as const;
/** Weeks of entries in the modules people begin with, and nothing in the others. */
const lived = () =>
  life(assertLocalDate('2026-06-18')).map(([id, row]) => [
    id,
    { ...row, createdAt: instant, updatedAt: instant },
  ]) as [string, unknown][];
async function enter(page: Page, docs: [string, unknown][], theme = 'light') {
  await page.clock.setFixedTime(new Date(instant));
  await offlineRates(page);
  await settle(page, docs, theme);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Welcome back/ })).toBeVisible();
}
const roll = (page: Page, y: number) => page.evaluate((top) => window.scrollTo(0, top), y);

for (const [width, height] of viewports)
  for (const [light, theme] of lights)
    test.describe(`${width} ${light}`, () => {
      const errors: string[] = [];
      async function open(page: Page, docs: [string, unknown][]) {
        errors.length = 0;
        page.on('pageerror', (e) => errors.push(e.message));
        await page.setViewportSize({ width, height });
        await enter(page, docs, theme);
        if (light !== 'Golden hour' && light !== 'Evening') return;
        await button(page, 'Art studio').click();
        await page.getByRole('tab', { name: 'Light', exact: true }).click();
        await button(page, light).click();
        await button(page, 'Done').click();
      }
      const picture = async (page: Page, label: string) => {
        // A mouse that rests near the dock would hold it open.
        await page.mouse.move(2, height / 2);
        await sound(page);
        await expect(page).toHaveScreenshot(
          `${width}-${light.toLowerCase().replace(' ', '-')}-${label}.png`,
          { animations: 'disabled', maxDiffPixelRatio: 0.0007 },
        );
      };
      test('Home, lived in', async ({ page }) => {
        await open(page, lived());
        await expect(page.locator('.tile[data-form="habits"] .stone')).toHaveCount(3);
        await expect(page.locator('.daily-verse')).toBeVisible();
        await expect(page.locator('.light-of-day')).toHaveText(light);
        const first = await page
          .locator('.tile')
          .evaluateAll((tiles) => tiles.slice(0, 4).map((t) => t.getAttribute('data-form')));
        expect(first).toEqual(['habits', 'tasks', 'journal', 'body']);
        const rings = await page
          .locator('.stone-face')
          .evaluateAll((faces) => faces.map((f) => f.getBoundingClientRect().top));
        expect(new Set(rings).size).toBe(1);
        await expect(page.locator('.stone-grace').first()).toHaveText('Grace');
        await picture(page, 'top');
        // Every widget is itself: no two of them share their outline and their ground.
        const looks = await page.locator('.tile').evaluateAll((tiles) =>
          tiles.map((t) => {
            const [own, inner] = [t, t.querySelector('.widget') ?? t].map((e) =>
              getComputedStyle(e),
            );
            return [
              t.getAttribute('data-form'),
              [own, inner]
                .map((s) => `${s?.borderRadius}${s?.backgroundImage}${s?.padding}`)
                .join(),
              getComputedStyle(t, '::after').content,
            ].join(' ');
          }),
        );
        expect(looks.length).toBeGreaterThan(6);
        expect(new Set(looks).size).toBe(looks.length);
        // No widget stands there with nothing in it.
        for (const words of await page.locator('.tile').allInnerTexts())
          expect(words.trim().split(/\s+/).length).toBeGreaterThan(3);
        await roll(page, 1_000_000);
        await expect(bar(page)).toHaveAttribute('data-tucked', 'true');
        await expect(page.getByRole('heading', { name: 'Quiet rooms' })).toBeInViewport();
        await picture(page, 'bank');
        expect(errors).toEqual([]);
      });
      test('Home, new', async ({ page }) => {
        await open(page, []);
        // Room for the picture, the instruments and the seeds, and no empty cards.
        await expect(page.locator('.blessing')).toBeVisible();
        await expect(page.locator('.seed').first()).toBeAttached();
        await expect(page.locator('.tile')).toHaveCount(4);
        await picture(page, 'new');
        expect(errors).toEqual([]);
      });
    });

test('a seed opens the first page of its room, and the room blooms on the canvas', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await enter(page, []);
  const seed = page.locator('.seed', { hasText: 'Habits' });
  await expect(seed).toBeVisible();
  await seed.focus();
  await page.keyboard.press('Enter');
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('Habit name').fill('Water the basil');
  await sheet.getByRole('button', { name: 'Save habit' }).click();
  const tile = page.locator('.tile[data-form="habits"]');
  await expect(tile).toHaveAttribute('data-bloom', 'true');
  await expect(tile).toBeInViewport();
  await expect(seed).toHaveCount(0);
  await tile.getByRole('button', { name: 'Check Water the basil' }).click();
  await expect(tile.getByRole('button', { name: 'Check Water the basil' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  // While someone arranges Home, the quiet ones are there as well.
  await expect(page.locator('.tile')).toHaveCount(6);
  await button(page, 'Customize').click();
  await expect(page.getByRole('heading', { name: 'Quiet rooms' })).toHaveCount(0);
  expect(await page.locator('.tile').count()).toBeGreaterThan(10);
  await sound(page);
});

test('a reference without a verse or reflection appears once with its edition and action', async ({
  page,
}) => {
  const docs = lived().flatMap(([path, row]): [string, unknown][] => {
    if (!path.includes('/modules/scripture/')) return [[path, row]];
    if (!path.endsWith('/v0')) return [];
    const verse = row as { payload: object };
    return [[path, { ...verse, payload: { ...verse.payload, body: ' ', text: '' } }]];
  });
  await enter(page, docs);
  const sky = page.locator('.daily-verse');
  await expect(sky.getByText('Sirach 2:1–6', { exact: true })).toHaveCount(1);
  await expect(sky).toContainText('RSV-2CE');
  await expect(sky.getByRole('button', { name: 'Reflect' })).toBeVisible();
});

test('a stone can rest for a day, and the day says so', async ({ page }) => {
  await enter(page, lived());
  const stone = page.locator('.stone', { hasText: 'Read before bed' });
  await stone.getByRole('button', { name: 'Rest today: Read before bed' }).click();
  await expect(stone).toHaveAttribute('data-state', 'rest');
  await expect(page.locator('.tide-line')).toContainText('1 resting');
  await stone.getByRole('button', { name: 'Rest today: Read before bed' }).click();
  await expect(stone).not.toHaveAttribute('data-state', 'rest');
});

for (const [width, height] of viewports)
  test(`the bars step back and come when they are called · ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await enter(page, lived());
    await expect(nav(page)).toHaveAttribute('data-low', 'false');
    await expect(bar(page)).toHaveAttribute('data-tucked', 'false');
    await roll(page, 600);
    await expect(nav(page)).toHaveAttribute('data-low', 'true');
    await expect(bar(page)).toHaveAttribute('data-tucked', 'true');
    // Gone means gone: no part of the bar is left over the page.
    await expect
      .poll(() =>
        page
          .locator('.horizon .island')
          .evaluateAll((all) => Math.max(...all.map((e) => e.getBoundingClientRect().bottom))),
      )
      .toBeLessThanOrEqual(0);
    // Up a little: the bar comes at once, the dock when the page rests.
    await roll(page, 480);
    await expect(bar(page)).toHaveAttribute('data-tucked', 'false');
    await expect(nav(page)).toHaveAttribute('data-low', 'false');
    await roll(page, 700);
    await expect(bar(page)).toHaveAttribute('data-tucked', 'true');
    // The ribbon and the thread call them with one tap each.
    await button(page, 'Show Horizon Bar').click();
    await expect(bar(page)).toHaveAttribute('data-tucked', 'false');
    await button(page, 'Show Living Dock').focus();
    await page.keyboard.press('Enter');
    await expect(nav(page)).toHaveAttribute('data-low', 'false');
    // Inside a room only the thread is left.
    await page.goto('/p/journal');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(nav(page)).toHaveAttribute('data-low', 'true');
    await expect(bar(page)).toHaveAttribute('data-tucked', 'false');
    await page.getByPlaceholder('Anything worth keeping').click();
    await expect(bar(page)).toHaveAttribute('data-tucked', 'true');
    await expect(nav(page)).toHaveAttribute('data-low', 'true');
    // A mouse at either edge is enough.
    await lookUp(page);
    await summon(page);
    await page.mouse.move(width / 2, height / 2);
    await expect(nav(page)).toHaveAttribute('data-low', 'true');
  });

for (const [width, height] of viewports)
  test(`Home keeps the grid and focus clear of both bars · ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await enter(page, lived());
    await expect(page.locator('.skeleton')).toHaveCount(0);
    await page.evaluate(() => document.fonts.ready);
    const grid = await page.locator('.tile').evaluateAll((tiles) =>
      tiles.slice(0, 4).map((t) => {
        const { top, left, width, right } = t.getBoundingClientRect();
        const arrow = t.querySelector('.way-in')?.getBoundingClientRect();
        if (!arrow) throw Error('Missing widget entrance');
        return [top, left, width, right - arrow.right, arrow.top - top];
      }),
    );
    for (const col of [2, 3, 4])
      expect(new Set(grid.map((row) => Math.round(row[col] ?? 0))).size).toBe(1);
    if (width >= 768) {
      expect(grid[0]?.[0]).toBe(grid[1]?.[0]);
      expect(grid[2]?.[0]).toBe(grid[3]?.[0]);
      expect(grid[0]?.[1]).toBe(grid[2]?.[1]);
      expect(grid[1]?.[1]).toBe(grid[3]?.[1]);
    }
    // Nothing but the bars themselves lies over the page: no band, fade or blur from side to side.
    const curtains = () =>
      page.evaluate(() =>
        [...document.querySelectorAll('.desk, .desk *')].flatMap((e) =>
          ['', '::before', '::after'].flatMap((part) => {
            const s = getComputedStyle(e, part || null);
            if (part && s.content === 'none') return [];
            const name = `${e.getAttribute('class')}${part}`;
            if (s.backdropFilter !== 'none') return [`blur: ${name}`];
            const over = part
              ? !!e.closest('.horizon, .dock, .dial') || s.position === 'fixed'
              : s.position === 'fixed' && !e.closest('.landscape');
            const painted =
              s.backgroundImage !== 'none' ||
              s.boxShadow !== 'none' ||
              !/^rgba\(.*, 0\)$/.test(s.backgroundColor);
            const wide = Number.parseFloat(s.width) > innerWidth * 0.9;
            return over && painted && wide ? [name] : [];
          }),
        ),
      );
    const grace = page.locator('.stone-grace').last();
    await expect(grace).toBeInViewport({ ratio: 1 });
    expect(
      await grace.evaluate((e) => {
        const r = e.getBoundingClientRect();
        return e.contains(document.elementFromPoint(r.left + r.width / 2, r.bottom - 1));
      }),
    ).toBe(true);
    expect(await curtains()).toEqual([]);
    await roll(page, 650);
    await expect(nav(page)).toHaveAttribute('data-low', 'true');
    expect(await curtains()).toEqual([]);
    await roll(page, 480);
    await expect(nav(page)).toHaveAttribute('data-low', 'false');
    expect(await curtains()).toEqual([]);
    await page.locator('.stone-face').first().focus();
    await page.keyboard.press('Tab');
    const focused = page.locator('.stone-name:focus');
    await expect(focused).toBeFocused();
    await expect
      .poll(() =>
        focused.evaluate((e) => {
          const r = e.getBoundingClientRect();
          return e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
        }),
      )
      .toBe(true);
  });

test('both bars can be reached with the keyboard alone', async ({ page }) => {
  await enter(page, lived());
  await page.goto('/p/notes');
  await expect(nav(page)).toHaveAttribute('data-low', 'true');
  await page.keyboard.press('Alt+l');
  await expect(nav(page)).toHaveAttribute('data-low', 'false');
  await expect(nav(page).locator(':focus')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(nav(page)).toHaveAttribute('data-low', 'true');
  // Tabbing into the low dock opens it, so focus never disappears.
  await nav(page).getByRole('button', { name: 'Tasks', exact: true }).focus();
  await expect(nav(page)).toHaveAttribute('data-low', 'false');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Tasks', level: 1 })).toBeVisible();
  await roll(page, 500);
  await page.keyboard.press('Alt+h');
  await expect(button(page, 'Pin Horizon Bar')).toBeVisible();
});

test('a press in the moment the dock opens goes nowhere by accident', async ({ page }) => {
  await enter(page, lived());
  await page.goto('/p/notes');
  await expect(nav(page)).toHaveAttribute('data-low', 'true');
  const { width = 0, height = 0 } = page.viewportSize() ?? {};
  await page.mouse.move(width / 2, height - 6);
  await page.mouse.down();
  await page.mouse.up();
  await expect(nav(page)).toHaveAttribute('data-low', 'false');
  expect(new URL(page.url()).pathname).toBe('/p/notes');
});

test('the room actions are out of reach while hidden, and one step away for every hand', async ({
  page,
  browser,
}) => {
  const petal = (p: Page) => p.locator('.petal');
  const arc = (p: Page) => p.getByRole('group', { name: 'Room actions' });
  await enter(page, lived());
  await page.goto('/p/tasks');
  await expect(nav(page)).toHaveAttribute('data-low', 'true');
  await expect(petal(page)).toHaveAttribute('inert', '');
  // A mouse near the dial.
  await page.locator('.orb').hover();
  await button(page, 'Room actions').click();
  await expect(arc(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await page.mouse.move(2, 300);
  // The keyboard: the larger button first, then this one.
  await page.locator('.orb').focus();
  await page.keyboard.press('Tab');
  await expect(petal(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(arc(page)).toBeVisible();
  await page.keyboard.press('Escape');

  // A finger: the dock brings it along, and touching it does not send both away.
  const phone = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
    timezoneId: zone,
    locale: 'en-GB',
    storageState: await page.context().storageState({ indexedDB: true }),
    baseURL: new URL(page.url()).origin,
  });
  const hand = await phone.newPage();
  await hand.clock.setFixedTime(new Date(instant));
  await offlineRates(hand);
  await hand.goto('/p/tasks');
  // Under a finger the dock stands open in a room, and the button beside it is there with it.
  await expect(nav(hand)).toHaveAttribute('data-low', 'false');
  await expect(petal(hand)).not.toHaveAttribute('inert');
  await hand.getByPlaceholder('Search tasks').tap();
  await expect(petal(hand)).toHaveAttribute('inert', '');
  await summon(hand);
  // It stays, and does not close again on the same tap.
  await hand.waitForTimeout(400);
  await expect(nav(hand)).toHaveAttribute('data-low', 'false');
  await button(hand, 'Room actions').tap();
  await expect(arc(hand)).toBeVisible();
  await phone.close();
});
test('someone who wants both to stay can have that', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await enter(page, lived());
  await button(page, 'Trifena Horizon menu').click();
  await button(page, 'Pin Horizon Bar').click();
  await page.keyboard.press('Escape');
  await button(page, 'Art studio').click();
  await page.getByRole('tab', { name: 'Controls', exact: true }).click();
  await button(page, 'Always open').click();
  await button(page, 'Done').click();
  await roll(page, 700);
  await expect(bar(page)).toHaveAttribute('data-tucked', 'false');
  await expect(nav(page)).toHaveAttribute('data-low', 'false');
  await page.goto('/p/tasks');
  await expect(page.getByRole('heading', { name: 'Tasks', level: 1 })).toBeVisible();
  await expect(nav(page)).toHaveAttribute('data-low', 'false');
});

/** Runs in the page: every control in sight whose middle lies under the dock, the dial or the ribbon. */
const covered = () =>
  [...document.querySelectorAll('main :is(button, input, textarea, select, a[href])')]
    // What lies in a closed list has a place on the page as well, but nobody can see or press it.
    .filter((e) => e.checkVisibility() && !e.matches(':disabled, .sr-only, [tabindex="-1"]'))
    .flatMap((e) => {
      const b = e.getBoundingClientRect();
      const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
      if (!b.width || y < 0 || y > innerHeight || x < 0 || x > innerWidth) return [];
      const over = document.elementFromPoint(x, y)?.closest('.dock, .dial, .ribbon');
      return over ? [`${e.textContent || e.getAttribute('aria-label')} < ${over.className}`] : [];
    });
const rooms =
  'habits tasks scripture goals journal notes money analytics rhythm people travel home library decisions body hearth';
for (const [width, height] of viewports)
  test(`nothing at the end of a room lies under the dock or the dial · ${width}`, async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height });
    await enter(page, fullLife());
    for (const path of ['/', ...rooms.split(' ').map((r) => `/p/${r}`)]) {
      await page.goto(path);
      await expect(page.locator('main h1').first()).toBeVisible();
      await expect(page.locator('.skeleton')).toHaveCount(0);
      await roll(page, 1_000_000);
      await expect(nav(page)).toHaveAttribute('data-low', 'true');
      // A long list hands out its rows as someone gets there, so the end may still move.
      await expect
        .poll(
          async () => {
            await roll(page, 1_000_000);
            return page.evaluate(covered);
          },
          { message: path },
        )
        .toEqual([]);
    }
  });

test('Low-Battery Mode and paper keep Home still, with everything on it', async ({ page }) => {
  await enter(page, lived());
  await expect(page.locator('.landscape')).toHaveAttribute('data-scroll', 'true');
  await button(page, 'Trifena Horizon menu').click();
  await page.getByRole('button', { name: /Low-Battery Mode/ }).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.landscape')).toHaveAttribute('data-still', 'true');
  await expect(page.locator('.tile')).not.toHaveCount(0);
  await sound(page);
});

test.describe('with motion', () => {
  test.use({ reducedMotion: 'no-preference' as never });
  test('only transforms and opacity move, on Home and in its bars', async ({ page }) => {
    await enter(page, lived());
    await button(page, 'Check Read before bed').click();
    await roll(page, 500);
    await page.waitForTimeout(120);
    await roll(page, 0);
    const moved = await page.evaluate(() => [
      ...new Set(
        document.getAnimations().flatMap((a) => {
          const frames = a.effect instanceof KeyframeEffect ? a.effect.getKeyframes() : [];
          return frames.flatMap((f) =>
            Object.keys(f).filter(
              (k) => !['offset', 'computedOffset', 'easing', 'composite'].includes(k),
            ),
          );
        }),
      ),
    ]);
    expect(moved.length).toBeGreaterThan(0);
    expect(moved.filter((p) => !['transform', 'opacity'].includes(p))).toEqual([]);
    // The weather over the picture is alive.
    const alive = await page
      .locator('.fogbanks > i, .ripple, .petals > i')
      .evaluateAll((all) => all.filter((e) => e.getAnimations().length).length);
    expect(alive).toBeGreaterThan(5);
  });
});
