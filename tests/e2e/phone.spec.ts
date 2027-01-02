import { mkdirSync } from 'node:fs';
import { test as base, expect, type Locator, type Page } from '@playwright/test';
import { assertLocalDate } from '@shared/dates/localDate';
import { household } from '../household';
import { company } from '../life';
import { scan } from './look';
import { life, offlineRates, settle, zone } from './seed';

/**
 * Trifena as a thumb meets it: real touches on a phone, in Chromium and in the engine of an iPhone.
 * Every other suite presses with a mouse, and a mouse keeps the focus where Safari takes it away.
 */
const phone = { width: 390, height: 844 };
/** What is left of that phone above an open keyboard. */
const writing = { width: 390, height: 470 };
const instant = '2026-06-18T09:30:00.000Z';
// The clock stands still here, and a spring that waits for it would never end.
const settings = {
  ...{ viewport: phone, hasTouch: true, isMobile: true, timezoneId: zone, locale: 'en-GB' },
  reducedMotion: 'reduce',
} as const;
const modules =
  'habits tasks notes money scripture goals journal analytics rhythm body people travel home library decisions hearth'.split(
    ' ',
  );

/** A lived-in account is arranged once for each worker and handed to every test as it was. */
const test = base.extend<object, { lived: string }>({
  lived: [
    async ({ browser }, use, info) => {
      const address = info.project.use.baseURL;
      const context = await browser.newContext({ ...settings, baseURL: address });
      const page = await context.newPage();
      await page.clock.setFixedTime(new Date(instant));
      await offlineRates(page);
      const day = assertLocalDate('2026-06-18');
      await settle(page, [...life(day), ...household(day), ...company(day)]);
      await page.goto('/');
      await expect(page.getByRole('heading', { name: /Welcome back/ })).toBeVisible();
      mkdirSync(info.project.outputDir, { recursive: true });
      const path = `${info.project.outputDir}/lived-${info.workerIndex}.json`;
      await context.storageState({ path, indexedDB: true });
      await context.close();
      await use(path);
    },
    { scope: 'worker', timeout: 90_000 },
  ],
  storageState: ({ lived }, use) => use(lived),
  page: async ({ page }, use) => {
    const broken: string[] = [];
    page.on('pageerror', (e) => broken.push(e.message));
    await page.clock.setFixedTime(new Date(instant));
    await offlineRates(page);
    await use(page);
    expect(broken).toEqual([]);
  },
});
test.use(settings);

const dock = (page: Page) => page.locator('.dock');
const sheet = (page: Page) => page.getByRole('dialog');
const news = (page: Page) => page.locator('.notifications > div').last();
const button = (from: Page | Locator, name: string | RegExp) =>
  from.getByRole('button', { name, exact: typeof name === 'string' });
async function visit(page: Page, path: string) {
  // WebKit gives up a visit when the page before it still notes its place in the history.
  await page.goto(path).catch(() => page.goto(path));
  await expect(page.locator('main h1').first()).toBeVisible();
  await expect(page.locator('.skeleton')).toHaveCount(0);
}
/** A finger on the middle of something, without asking first whether anything lies over it. */
async function touch(page: Page, target: Locator) {
  const box = await target.boundingBox();
  if (!box) throw Error(`Nothing to touch: ${target}`);
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
}
const scroll = (page: Page, y: number) => page.evaluate((top) => window.scrollTo(0, top), y);

test('every button of the dock answers the first touch, from every kind of page', async ({
  page,
}) => {
  const places: [string, RegExp][] = [
    ['Home', /\/$/],
    ['Habits', /\/p\/habits$/],
    ['Tasks', /\/p\/tasks$/],
  ];
  for (const from of ['/', '/p/notes', '/river', '/settings']) {
    for (const [name, address] of places) {
      await visit(page, from);
      await expect(dock(page)).toHaveAttribute('data-low', 'false');
      await touch(page, button(dock(page), name));
      await expect(page).toHaveURL(address);
      await expect(page.locator('main h1').first()).toBeVisible();
    }
    await visit(page, from);
    await touch(page, button(dock(page), 'Almanac'));
    await expect(sheet(page)).toBeVisible();
  }
});

test('the dock leaves while someone reads on and is back with the first move up', async ({
  page,
}) => {
  await visit(page, '/river');
  await scroll(page, 900);
  await expect(dock(page)).toHaveAttribute('data-low', 'true');
  // The thread that stays is wide enough for a thumb, and what it opens can be pressed at once.
  const thread = button(page, 'Show Living Dock');
  expect((await thread.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await touch(page, thread);
  await expect(dock(page)).toHaveAttribute('data-low', 'false');
  await page.waitForTimeout(400);
  await touch(page, button(dock(page), 'Tasks'));
  await expect(page).toHaveURL(/\/p\/tasks$/);

  await visit(page, '/river');
  await scroll(page, 900);
  await expect(dock(page)).toHaveAttribute('data-low', 'true');
  await scroll(page, 800);
  await expect(dock(page)).toHaveAttribute('data-low', 'false');
  await expect(page.locator('.horizon')).toHaveAttribute('data-tucked', 'false');
  // Writing sends it away, and it returns by itself when the writing is done.
  await visit(page, '/p/people');
  await page.getByPlaceholder('Search by name or group').tap();
  await expect(dock(page)).toHaveAttribute('data-low', 'true');
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await expect(dock(page)).toHaveAttribute('data-low', 'false');
});

test('signing in ends at Home, whatever page the welcome stood on', async ({ page }) => {
  const enter = async (from: string) => {
    await visit(page, '/');
    // The session ends here while everything this person keeps stays where it is.
    await page.evaluate(() => {
      localStorage.removeItem('trifena.sandbox.auth.v1');
      localStorage.removeItem('trifena.boot.v1');
    });
    await page.goto('/healthz');
    await page.goto(from);
    await expect(page.getByRole('heading', { name: /gently held/ })).toBeVisible();
    await button(page, 'Start your space').scrollIntoViewIfNeeded();
    await button(page, 'Start your space').tap();
  };
  for (const from of ['/', '/#ownership', '/p/money', '/settings/trash', '/no-such-page']) {
    await enter(from);
    await expect(page.getByRole('heading', { name: /Welcome back/ })).toBeVisible();
    await expect(page).toHaveURL(/127\.0\.0\.1:\d+\/$/);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await expect(dock(page)).toHaveAttribute('data-low', 'false');
  }
  // An invitation is the one thing that must survive the way in.
  await enter('/#invite=ABCD-EFGH-JKLM');
  await expect(page).toHaveURL(/\/connections#invite=/);
});

test('search takes the cursor on one tap and files what was typed', async ({ page }) => {
  await visit(page, '/');
  await page.locator('.orb').tap();
  const line = page.getByPlaceholder('Jump to a module or action…');
  await expect(line).toBeFocused();
  await page.keyboard.type('call the plumber tomorrow !high');
  await page.setViewportSize(writing);
  // The window ends above the keyboard, so its last row can be reached.
  const box = await sheet(page).boundingBox();
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(writing.height);
  await page.getByRole('option', { name: /Capture “/ }).tap();
  await button(sheet(page), 'Save').tap();
  await expect(news(page)).toContainText('Saved to Tasks');
  await button(news(page), 'Undo').tap();
  await page.setViewportSize(phone);
  await visit(page, '/p/tasks');
  await button(page.locator('.tabs'), 'Upcoming').tap();
  await expect(page.getByText('call the plumber')).toHaveCount(0);
});

const forms: [module: string, open: string, tab?: string][] = [
  ['habits', 'New habit'],
  ['money', 'New entry'],
  ['money', 'New bill', 'Bills'],
  ['money', 'New budget', 'Budgets'],
  ['money', 'New wallet', 'Wallets'],
  ['goals', 'New goal'],
  ['rhythm', 'New event'],
  ['people', 'Add person'],
  ['travel', 'New trip'],
  ['home', 'Add chore'],
  ['library', 'Add work'],
  ['decisions', 'New question'],
  ['hearth', 'Add groceries'],
  ['scripture', 'Keep a verse'],
];
test('with the keyboard open every form still shows its field and the way to save', async ({
  page,
}) => {
  test.setTimeout(90_000);
  for (const [module, open, tab] of forms) {
    await page.setViewportSize(phone);
    await visit(page, `/p/${module}`);
    if (tab) await button(page.locator('.tabs').first(), tab).tap();
    await button(page.locator('main'), open).first().tap();
    await expect(sheet(page)).toBeVisible();
    await page.setViewportSize(writing);
    const field = sheet(page).locator('input:not([type=checkbox], [type=date]), textarea').first();
    await field.tap();
    await expect(field, open).toBeInViewport({ ratio: 1 });
    const save = sheet(page).locator('[type=submit]').last();
    await expect(save, open).toBeInViewport({ ratio: 1 });
    // The page behind stays where it was, and nothing in the sheet reaches past its edge.
    expect(
      await sheet(page).evaluate((e) =>
        [e, ...e.querySelectorAll('.sheet')].every((s) => s.scrollWidth <= s.clientWidth + 1),
      ),
      open,
    ).toBe(true);
  }
});

/** Everything in sight that is too small for a thumb, or that Safari would zoom into. */
const fiddly = () => {
  const found: string[] = [];
  const main = document.querySelector('main');
  // Measured is how far a touch still counts, which is often more than what is drawn.
  for (const e of document.querySelectorAll('.dock, .dial, .horizon, .ribbon'))
    (e as HTMLElement).style.visibility = 'hidden';
  for (const e of main?.querySelectorAll<HTMLInputElement>(
    'button, a[href], summary, input, select, textarea',
  ) ?? []) {
    if (!e.getBoundingClientRect().width || e.disabled || e.closest('[inert], .sr-only')) continue;
    const name = `${e.ariaLabel || e.textContent || e.name}`.trim().slice(0, 30);
    const typed = e.matches(
      'select, textarea, input:not([type=checkbox], [type=radio], [type=range], [type=file])',
    );
    if (typed && Number.parseFloat(getComputedStyle(e).fontSize) < 16) found.push(`zooms: ${name}`);
    // A week or a month has seven columns on any phone. Their days are tall instead of wide.
    if (e.matches('.day-cell, .day-key, .month-page > *, [type=range]')) continue;
    const box = (e.matches('[type=checkbox], [type=radio]') && e.closest('label')) || e;
    box.scrollIntoView({ block: 'center', inline: 'nearest' });
    const { left, top, width, height } = box.getBoundingClientRect();
    const [x, y] = [left + width / 2, top + height / 2];
    const hit = (dx: number, dy: number) => box.contains(document.elementFromPoint(x + dx, y + dy));
    if (!hit(0, 0)) continue;
    const reach = (dx: number, dy: number) => {
      let n = 0;
      while (n < 22 && hit(dx * (n + 1), dy * (n + 1))) n++;
      return n;
    };
    const [wide, high] = [reach(1, 0) + reach(-1, 0) + 1, reach(0, 1) + reach(0, -1) + 1];
    if (wide < 42 || high < 42) found.push(`${wide}×${high}: ${name}`);
  }
  if (document.documentElement.scrollWidth > innerWidth) found.push('wider than the phone');
  return found;
};
const pages = [
  ...['/', '/river', '/forge', '/rituals', '/connections', '/plugins', '/settings'],
  ...['/settings/account', '/settings/backup', '/settings/trash'],
  ...modules.map((m) => `/p/${m}`),
];
for (const [part, paths] of [
  ['the shell', pages.slice(0, 10)],
  ['the first eight rooms', pages.slice(10, 18)],
  ['the other eight rooms', pages.slice(18)],
] as const)
  test(`nothing is too small to press or wider than the phone · ${part}`, async ({ page }) => {
    test.setTimeout(90_000);
    for (const path of paths) {
      await visit(page, path);
      expect(await page.evaluate(fiddly), path).toEqual([]);
    }
  });

test('a task goes through its whole life, and a circle never sees it', async ({ page }) => {
  await visit(page, '/p/tasks');
  const line = page.locator('main form input').last();
  await line.fill('Mend the gate today');
  await button(page.locator('main'), 'Add task').tap();
  const row = page.locator('main').getByText('Mend the gate', { exact: true });
  await expect(row).toBeVisible();
  await row.tap();
  await sheet(page).getByLabel('Title').fill('Mend the garden gate');
  await button(sheet(page), 'Save task').tap();
  await expect(sheet(page)).toHaveCount(0);
  const changed = page.locator('main').getByText('Mend the garden gate', { exact: true });
  await expect(changed).toBeVisible();
  // Done and not done after all.
  await button(page.locator('main'), /^(Complete|Finish|Done).*Mend the garden gate/).tap();
  await button(news(page), 'Undo').tap();
  await expect(changed).toBeVisible();

  await button(page, /^Switch space/).tap();
  await button(sheet(page), /Garden/).tap();
  await expect(page.locator('.scope').first()).toContainText('Garden');
  await expect(changed).toHaveCount(0);
  await button(page, 'Return to Mine').tap();
  await expect(changed).toBeVisible();

  await changed.tap();
  await button(sheet(page), 'Move to Trash').tap();
  await expect(changed).toHaveCount(0);
  await button(news(page), 'Undo').tap();
  await expect(changed).toBeVisible();
  await changed.tap();
  await button(sheet(page), 'Move to Trash').tap();
  await visit(page, '/settings/trash');
  await expect(page.getByText('Mend the garden gate')).toBeVisible();
  await button(page.locator('main'), 'Restore Mend the garden gate').tap();
  await visit(page, '/p/tasks');
  await expect(changed).toBeVisible();
});

/** One new record in a module: how it is opened, what it asks for, and where its name appears. */
const makes: Record<string, [open: string, fill: (form: Locator) => Promise<void>, edit?: false]> =
  {
    habits: ['New habit', (f) => f.getByLabel('Habit name').fill('Zebra lamp')],
    rhythm: ['New event', (f) => f.getByLabel('Title').fill('Zebra lamp')],
    people: ['Add person', (f) => f.getByLabel('Name', { exact: true }).fill('Zebra lamp')],
    home: ['Add chore', (f) => f.getByLabel('Upkeep or chore').fill('Zebra lamp')],
    library: ['Add work', (f) => f.getByLabel('Title').fill('Zebra lamp')],
  };
for (const [module, [open, fill]] of Object.entries(makes))
  test(`${module}: make one, open it, throw it away and take that back`, async ({ page }) => {
    await visit(page, `/p/${module}`);
    await button(page.locator('main'), open).first().tap();
    await fill(sheet(page));
    await sheet(page).locator('[type=submit]').last().tap();
    await expect(sheet(page)).toHaveCount(0);
    const main = page.locator('main');
    // The wheel of habits says the name as well, in its title and in its spoken label.
    const made = (
      module === 'habits' ? button(main, /^Zebra lamp/) : main.getByText('Zebra lamp')
    ).first();
    await expect(made).toBeVisible();
    await made.tap();
    await expect(sheet(page).getByRole('heading', { name: 'Zebra lamp' })).toBeVisible();
    await button(sheet(page), 'Move to Trash').tap();
    await expect(sheet(page)).toHaveCount(0);
    await expect(page.locator('main').getByText('Zebra lamp')).toHaveCount(0);
    await button(news(page), 'Undo').tap();
    await expect(made).toBeVisible();
  });
test('an expense is posted, found and reversed', async ({ page }) => {
  await visit(page, '/p/money');
  await button(page, 'New entry').tap();
  await sheet(page).getByLabel('Amount').fill('12.50');
  await sheet(page).getByLabel('What for').fill('Zebra lamp');
  await button(sheet(page), 'Save expense').tap();
  await expect(sheet(page)).toHaveCount(0);
  const entry = page.locator('main').getByText('Zebra lamp').first();
  await entry.tap();
  await button(sheet(page), 'Undo entry').tap();
  await expect(sheet(page)).toHaveCount(0);
  await expect(page.locator('main').getByText('Zebra lamp')).toHaveCount(0);
});

test('scenes, the Almanac, a module of one’s own and the Draft Shelf work by thumb', async ({
  page,
}) => {
  await visit(page, '/');
  await button(page.locator('main'), 'Scenes').tap();
  // The word on each choice stands on one line.
  const use = sheet(page).locator('.list-button > .pill').first();
  expect((await use.boundingBox())?.width).toBeGreaterThan((await use.boundingBox())?.height ?? 0);
  await sheet(page).locator('.list-button').first().tap();
  await expect(news(page)).toContainText('Morning Sanctuary');
  await expect(button(page.locator('main'), 'Morning Sanctuary')).toBeVisible();

  await touch(page, button(dock(page), 'Almanac'));
  await button(sheet(page), 'Trifena Forge').tap();
  await button(page, /^Install blueprint/)
    .first()
    .tap();
  await expect(page).toHaveURL(/\/p\/custom_/);
  await button(page, 'Log entry').tap();
  await expect(sheet(page)).toBeVisible();

  await visit(page, '/p/habits');
  await button(page, 'New habit').tap();
  await sheet(page).getByLabel('Habit name').fill('Half a thought');
  await button(sheet(page), 'Keep on Draft Shelf').tap();
  await expect(sheet(page)).toHaveCount(0);
  await button(dock(page), /^Draft Shelf/).tap();
  await expect(sheet(page).getByLabel('Habit name')).toHaveValue('Half a thought');
});

test('what is picked is not crossed out, and a phone is not told about keys', async ({ page }) => {
  await visit(page, '/p/habits');
  await button(page.locator('main'), 'Take a break').tap();
  const picked = sheet(page).locator('.tick-row > input:checked + span').first();
  await expect(picked).toBeVisible();
  await expect(picked).toHaveCSS('text-decoration-line', 'none');
  await button(sheet(page), 'Close take a break').tap();
  await scroll(page, 0);
  await button(page, 'Trifena Horizon menu').tap();
  await expect(page.locator('.sky-menu')).toBeVisible();
  await expect(page.locator('.sky-menu kbd').first()).toBeHidden();
});

test('a phone page and a long open sheet pass WCAG 2.1 AA', async ({ page }) => {
  await visit(page, '/p/habits');
  expect(await scan(page)).toEqual([]);
  await button(page.locator('main'), 'New habit').tap();
  await expect(sheet(page)).toBeVisible();
  await page.waitForTimeout(500);
  expect(await scan(page)).toEqual([]);
  // Wherever someone is in it, the sheet can be closed and saved.
  await sheet(page)
    .locator('.sheet')
    .evaluate((e) => e.scrollTo(0, e.scrollHeight / 2));
  await expect(button(sheet(page), 'Close new habit')).toBeInViewport({ ratio: 1 });
  await expect(sheet(page).locator('[type=submit]').last()).toBeInViewport({ ratio: 1 });
});

test('answers in Settings and the studio stand side by side, each on one line', async ({
  page,
}) => {
  // Safari once gave the name of a question no column, and every answer fell into a narrow strip.
  const crooked = (root: string) =>
    page.locator(root).evaluate((area) => {
      const found: string[] = [];
      for (const track of area.querySelectorAll('.segments')) {
        const pane = track.parentElement?.getBoundingClientRect().width ?? 0;
        const row = track.closest('.choice')?.getBoundingClientRect().width ?? 0;
        if (pane < row * 0.55) found.push(`strip: ${track.textContent}`);
        const name = track.parentElement?.textContent?.slice(0, 30);
        if (track.getBoundingClientRect().width < pane - 1) found.push(`narrow: ${name}`);
        if (track.scrollWidth > track.clientWidth) found.push(`spills: ${name}`);
        for (const word of track.querySelectorAll('button > span')) {
          const line = Number.parseFloat(getComputedStyle(word).lineHeight);
          const box = word.getBoundingClientRect();
          const key = word.parentElement?.getBoundingClientRect();
          if (box.height > line * 1.5) found.push(`broken: ${word.textContent}`);
          if (key && box.width > key.width) found.push(`cut: ${word.textContent}`);
        }
        const rows = new Set(
          [...track.children].map((b) => Math.round(b.getBoundingClientRect().top)),
        );
        // Every row holds at least two answers, apart from an odd one left over.
        if (rows.size > Math.ceil(track.children.length / 2)) found.push(`stacked: ${name}`);
      }
      return found;
    });
  await visit(page, '/settings');
  await page.getByRole('tab', { name: 'Feel', exact: true }).tap();
  await button(page, '108%').tap();
  for (const [width, height] of [
    [1440, 900],
    [1100, 800],
    [820, 1180],
    [390, 844],
    [320, 700],
  ] as const) {
    await page.setViewportSize({ width, height });
    for (const path of ['/settings', '/settings/backup']) {
      await visit(page, path);
      await expect(page.locator('.segments').first()).toBeVisible();
      expect(await crooked('main'), `${path} ${width}`).toEqual([]);
      if (path === '/settings')
        for (const name of ['Feel', 'Scenery', 'Controls', 'Dashboard', 'Region']) {
          await page.getByRole('tab', { name, exact: true }).tap();
          expect(await crooked('main'), `${name} ${width}`).toEqual([]);
        }
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        `${path} ${width}`,
      ).toBe(true);
    }
    await button(page, 'Art studio').tap();
    await expect(sheet(page).locator('.segments').first()).toBeVisible();
    for (const name of ['Art', 'Scenery', 'Controls', 'Feel']) {
      await sheet(page).getByRole('tab', { name, exact: true }).tap();
      expect(await crooked('[role="dialog"] .studio'), `studio ${name} ${width}`).toEqual([]);
    }
    // The way out is in view before anyone scrolls.
    await expect(button(sheet(page), 'Done')).toBeInViewport({ ratio: 1 });
    await button(sheet(page), 'Done').tap();
    await expect(sheet(page)).toHaveCount(0);
  }
});

test('a tip opens under a thumb, gives way to the page again, and stays away when it is unwanted', async ({
  page,
}) => {
  await visit(page, '/p/habits');
  const lamp = button(page, 'About Habits');
  // The lantern is small, and the place that answers a finger is not.
  const reach = await lamp.evaluate((e) => {
    const box = e.getBoundingClientRect();
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    return [-19, 19].every((d) =>
      [document.elementFromPoint(x + d, y), document.elementFromPoint(x, y + d)].every(
        (hit) => hit && e.contains(hit),
      ),
    );
  });
  expect(reach).toBe(true);
  await lamp.tap();
  const tip = page.getByRole('dialog', { name: 'Habits', exact: true });
  await expect(tip).toContainText('Only you');
  await expect(tip).toBeInViewport({ ratio: 1 });
  expect(await scan(page)).toEqual([]);
  await tip.getByRole('button', { name: /^Close/ }).tap();
  await expect(tip).toHaveCount(0);
  await expect(lamp).toBeFocused();

  // On a tablet it stands beside the lantern, and a tap on the page puts it away.
  await page.setViewportSize({ width: 820, height: 1180 });
  await lamp.tap();
  await expect(tip).toBeInViewport({ ratio: 1 });
  expect((await tip.boundingBox())?.width).toBeLessThan(440);
  await page.getByRole('heading', { level: 1 }).tap();
  await expect(tip).toHaveCount(0);

  await page.setViewportSize(phone);
  await visit(page, '/settings');
  await page.getByRole('tab', { name: 'Controls', exact: true }).tap();
  await page.getByRole('main').getByRole('switch', { name: 'Tips', exact: true }).tap();
  await expect(page.locator('.lamp')).toHaveCount(0);
  await visit(page, '/p/habits');
  await expect(page.locator('.lamp')).toHaveCount(0);
});
