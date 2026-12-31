import { expect, type Page, test } from '@playwright/test';
import { addDaysLocalDate as add, getTodayLocalDate } from '@shared/dates/localDate';
import { makeItem } from '../../src/core/data/item';
import { fullLife } from '../fullLife';
import { sound } from './look';
import { life, offlineRates, settle, uid, zone } from './seed';

test.use({ timezoneId: zone, locale: 'en-GB', reducedMotion: 'reduce' });
const own = 'users/local-sandbox-owner';
const today = getTodayLocalDate(zone);
const stamp = `${today}T06:00:00.000Z`;
const meta = (id: string) => ({
  id,
  schemaVersion: 1,
  createdAt: stamp,
  updatedAt: stamp,
  deletedAt: null,
  deletedBy: null,
  purgeAfter: null,
  revision: 1,
});
/** Twelve weeks in which nights are longer on the days with more movement. */
function planted(): [string, unknown][] {
  const months = new Map<string, Record<string, unknown>>();
  for (let i = 1; i <= 90; i++) {
    const day = add(today, -i);
    const step = (i * 7) % 5;
    const marks = months.get(day.slice(0, 7)) ?? {};
    marks[day] = { sleepHours: 6 + step / 2, moveMins: 10 + step * 9 };
    months.set(day.slice(0, 7), marks);
  }
  return [...months].map(([id, marks]) => [`${own}/bodyRollups/${id}`, { ...meta(id), marks }]);
}
const kept = (page: Page) =>
  page.evaluate(
    (path) =>
      (
        JSON.parse(localStorage.getItem('trifena.sandbox.documents') ?? '[]') as [
          string,
          { payload?: { kind?: string } },
        ][]
      )
        .filter(([name]) => name.startsWith(path))
        .map(([, doc]) => doc.payload?.kind),
    `${own}/modules/analytics/items/`,
  );
const open = async (page: Page, docs: [string, unknown][], theme: 'light' | 'dark' = 'light') => {
  await offlineRates(page);
  await settle(page, docs, theme);
};
const tab = (page: Page, name: string) =>
  page.getByRole('main').getByRole('button', { name, exact: true });

test('a question on the phone: asked, answered, kept, opened by address, thrown away', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, planted());
  await page.goto('/p/analytics');
  const form = page.locator('.question-form');
  await form.getByLabel('Does this').selectOption({ label: 'Movement' });
  await form.getByLabel('go with this?').selectOption({ label: 'Sleep' });
  await form.getByRole('button', { name: 'Ask' }).click();
  const sheet = page.getByRole('dialog', { name: 'Does movement go with sleep?' });
  await expect(sheet.getByText('Seen in 84 days. Not a cause.')).toBeVisible();
  await expect(sheet.getByText(/^On days with more movement, sleep averaged/)).toBeVisible();
  await sound(page);
  await expect.poll(() => kept(page)).toContain('question');
  const id = await page.evaluate(
    () =>
      (
        JSON.parse(localStorage.getItem('trifena.sandbox.documents') ?? '[]') as [
          string,
          { id: string; payload?: { kind?: string } },
        ][]
      ).find(([, d]) => d.payload?.kind === 'question')?.[1].id,
  );
  await page.goto(`/p/analytics/item/${id}`);
  await expect(page.getByRole('dialog', { name: 'Does movement go with sleep?' })).toBeVisible();
  await page.getByRole('button', { name: 'Move to Trash' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Does movement go with sleep/ })).toHaveCount(0);
});
test('the week on a laptop, by keyboard, down to the records', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, [...life(), ...planted()]);
  await page.goto('/p/analytics');
  await tab(page, 'Weekly digest').press('Enter');
  const letter = page.locator('.weekly-letter');
  await expect(letter.getByText(/Sleep: .* a night/).first()).toBeVisible();
  const line = letter.getByLabel('A line of your own');
  await line.fill('Early nights, long walks.');
  await line.blur();
  await expect.poll(() => kept(page)).toContain('digest');
  const cell = page.getByRole('button', { name: /^Body & Care, |^Body.*, / }).first();
  await cell.focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  const behind = page.getByRole('dialog');
  await expect(behind.locator('.entry').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(behind).toHaveCount(0);
  await tab(page, 'Month').click();
  await expect(letter.getByText(/^From \d+ of \d+ weeks?/)).toBeVisible();
  await page.reload();
  await tab(page, 'Weekly digest').click();
  await expect(line).toHaveValue('Early nights, long walks.');
});
test('a pinned measure shows the goal that follows it', async ({ page }) => {
  const task = (id: string, activity: object) => ({
    ...{ title: id, body: '', notes: '', stage: 'Done', priority: 'Normal', due: null },
    ...{ tags: [], links: [], subtasks: [], repeat: 'None', activity },
  });
  const day = getTodayLocalDate(zone);
  const goal = {
    ...{ title: 'Thirty small things', body: '', tags: [], links: [], activity: {} },
    ...{ start: add(day, -30), due: add(day, 60), target: 90, unit: 'tasks', currency: '' },
    metric: { plugin: 'tasks', id: 'done', label: 'Tasks finished' },
    ...{ progress: { value: 0, asOf: '' }, milestones: [], state: 'Active' },
  };
  const at = (plugin: string, id: string, payload: object): [string, unknown] => [
    `users/${uid}/modules/${plugin}/items/${id}`,
    { ...makeItem(uid, payload), id },
  ];
  await open(page, [
    at('tasks', 'Sweep', task('Sweep', { [add(day, -2)]: 3, [add(day, -5)]: 1 })),
    at('goals', 'small', goal),
  ]);
  await page.goto('/p/analytics');
  await tab(page, 'Measures').click();
  await page.getByRole('combobox', { name: 'Show', exact: true }).selectOption('Tasks finished');
  const chart = page.getByRole('figure', { name: 'Tasks finished', exact: true });
  await expect(chart).toContainText('4 tasks in all');
  await expect(chart).not.toContainText('Thirty small things');
  await page.getByRole('button', { name: 'Pin', exact: true }).click();
  // Ninety in 91 days, so 30 or so a month.
  await expect(chart).toContainText('“Thirty small things” needs 30.1 a month');
});

test('the capture line opens a comparison and saves nothing', async ({ page }) => {
  await open(page, planted());
  await page.goto('/p/body');
  await expect(page.locator('h1').first()).toBeVisible();
  await page.waitForTimeout(500);
  await page.keyboard.press('n');
  await page.getByLabel('Universal quick capture').fill('insights movement and sleep');
  await expect(page.getByText('Nothing is saved')).toBeVisible();
  await page.getByLabel('Universal quick capture').press('Enter');
  await expect(page).toHaveURL(/\/p\/analytics$/);
  await expect(page.getByLabel('Compare with')).toHaveValue('body.sleep');
  await expect(page.getByText('Seen in 84 days. Not a cause.')).toBeVisible();
  expect(await kept(page)).not.toContain('question');
});
test('rooms that are not here yet are named and counted only when asked', async ({ page }) => {
  await open(page, fullLife());
  await page.goto('/p/analytics');
  const away = page.getByText(/^Not counted yet: .*Tasks/);
  await expect(away).toBeVisible();
  await page.getByRole('button', { name: /^Count (it|them) too$/ }).click();
  await expect(away).toHaveCount(0, { timeout: 15_000 });
});
for (const [device, width, height, theme] of [
  ['phone', 390, 844, 'light'],
  ['phone', 390, 844, 'dark'],
  ['tablet', 820, 1180, 'light'],
  ['tablet', 820, 1180, 'dark'],
  ['desktop', 1440, 900, 'light'],
  ['desktop', 1440, 900, 'dark'],
] as const)
  test(`every page is readable for everyone, ${device} ${theme}`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width, height });
    await open(page, [...life(), ...planted()], theme);
    await page.goto('/p/analytics');
    for (const name of ['Findings', 'Measures', 'Life areas', 'Weekly digest', 'Month', 'Year']) {
      await tab(page, name).click();
      await page.waitForTimeout(400);
      if (process.env.SHOTS)
        await page.screenshot({
          path: `${process.env.SHOTS}/${device}-${theme}-${name}.png`,
          fullPage: true,
        });
      await sound(page);
    }
  });
test('an account without anything says what it needs', async ({ page }) => {
  await open(page, []);
  await page.goto('/p/analytics');
  await expect(page.getByText('0 of 14 days so far.')).toBeVisible();
  await expect(page.getByText(/^Not counted yet/)).toHaveCount(0);
  await sound(page);
});
