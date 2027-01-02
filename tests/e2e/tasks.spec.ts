import { expect, type Page, test } from '@playwright/test';
import { addDaysLocalDate as add, assertLocalDate } from '@shared/dates/localDate';
import { scan } from './look';
import { company, offlineRates, settle, uid, zone } from './seed';

test.use({ timezoneId: zone, locale: 'en-GB', reducedMotion: 'reduce' });
// A Thursday.
const today = assertLocalDate('2026-06-18');
const instant = new Date('2026-06-18T07:30:00.000Z');
const phone = { width: 390, height: 844 };
const laptop = { width: 1440, height: 900 };
const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' });
const main = (page: Page) => page.locator('main');
const notices = (page: Page) => page.getByRole('status');

type Fields = Record<string, unknown> & { title: string };
/** A task as this version writes it, or an older one when fields are left out. */
function task(id: string, fields: Fields, root = `users/${uid}`, author = uid): [string, unknown] {
  return [
    `${root}/modules/tasks/items/${id}`,
    {
      id,
      schemaVersion: 1,
      createdAt: '2026-06-01T09:00:00.000Z',
      updatedAt: '2026-06-01T09:00:00.000Z',
      revision: 1,
      deletedAt: null,
      deletedBy: null,
      purgeAfter: null,
      author,
      shared: root.startsWith('circles'),
      cap: 'full_edit',
      payload: {
        tags: [],
        due: null,
        priority: 'normal',
        rank: 0,
        stage: 'Inbox',
        repeat: 'Never',
        assignee: '',
        links: [],
        subtasks: [],
        activity: {},
        ...fields,
      },
    },
  ];
}
async function arrive(page: Page, docs: [string, unknown][], theme = 'light', size = phone) {
  await page.setViewportSize(size);
  await page.clock.setFixedTime(instant);
  await page.emulateMedia({ colorScheme: theme as 'light', reducedMotion: 'reduce' });
  await offlineRates(page);
  await settle(page, docs, theme);
}
const stored = (page: Page, id: string) =>
  page.evaluate((name) => {
    const rows = JSON.parse(localStorage.getItem('trifena.sandbox.documents') ?? '[]') as [
      string,
      { payload: Record<string, unknown> },
    ][];
    return rows.find(([path]) => path.endsWith(`/tasks/items/${name}`))?.[1].payload;
  }, id);
const some = [
  task('bank', { title: 'Write to the bank', due: today, estimateMins: 40 }),
  task('bulbs', { title: 'Buy bulbs', due: add(today, -2), tags: ['home'] }),
  task('attic', { title: 'Clear the attic', project: 'House', section: 'Top floor' }),
  task('paint', { title: 'Paint the door', project: 'House', stage: 'Done', doneOn: today }),
  task('report', { title: 'Read the report', due: add(today, 3), estimateMins: 90 }),
  task('water', { title: 'Water the plants', due: today, repeat: 'Daily', estimateMins: 5 }),
];

test('the daily loop on a phone: say it, finish it, take it back, move it on', async ({ page }) => {
  await arrive(page, some);
  await page.goto('/p/tasks');
  // Typing and Enter, without a single tap on anything else.
  const field = page.getByLabel('New task', { exact: true });
  await field.fill('call bank fri 10:00 #admin');
  const chips = page.locator('.task-compose .pill');
  await expect(chips).toHaveText(['Tomorrow 10:00', '#admin']);
  await field.press('Enter');
  await expect(field).toHaveValue('');
  await expect(field).toBeFocused();
  await expect(page.locator('.task-said')).toHaveText('Added for Tomorrow.');
  await field.fill('buy sun cream');
  await expect(chips).toHaveCount(0);
  await field.press('Enter');
  await expect(button(page, 'buy sun cream')).toBeVisible();
  // The field never leaves the reach of a thumb.
  const box = await field.boundingBox();
  expect(box && box.y > 600 && box.y + box.height < 770).toBe(true);

  await button(page, 'Today').click();
  // One tap.
  await button(page, 'Complete Write to the bank').click();
  await expect(button(page, 'Complete Write to the bank')).toHaveCount(0);
  await expect(main(page).getByText('1 task finished today.')).toBeVisible();
  // One tap more takes it back, with the day it was finished on.
  await button(page, 'Undo').click();
  await expect(button(page, 'Complete Write to the bank')).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(() => stored(page, 'bank')).toMatchObject({ stage: 'Inbox', activity: {} });

  // A pull to the left and one tap.
  const row = page.locator('[data-task="bank"] .entry');
  const at = await row.boundingBox();
  if (!at) throw new Error('The row is not on screen');
  const touch = (type: string, x: number) =>
    row.dispatchEvent(type, {
      pointerType: 'touch',
      isPrimary: true,
      pointerId: 7,
      clientX: x,
      clientY: at.y + 20,
      bubbles: true,
    });
  await touch('pointerdown', 300);
  for (const x of [280, 250, 220, 200]) await touch('pointermove', x);
  await touch('pointerup', 200);
  const sheet = page.getByRole('dialog', { name: 'Write to the bank' });
  await sheet.getByRole('button', { name: 'Tomorrow' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(button(page, 'Complete Write to the bank')).toHaveCount(0);
  await expect.poll(() => stored(page, 'bank')).toMatchObject({ due: '2026-06-19' });
});

test('a repeating task goes on from today, however late it was', async ({ page }) => {
  await arrive(page, [
    task('pills', { title: 'Vitamins', due: add(today, -10), repeat: 'Daily' }),
    task('rent', { title: 'Rent', due: '2026-05-31', repeat: 'Monthly', anchor: 31 }),
  ]);
  await page.goto('/p/tasks');
  await button(page, 'Complete Vitamins').click();
  await expect(notices(page).filter({ hasText: 'Next on Tomorrow' })).toBeVisible();
  await expect
    .poll(() => stored(page, 'pills'))
    .toMatchObject({
      due: '2026-06-19',
      stage: 'Inbox',
      activity: { [today]: 1 },
    });
  await button(page, 'Complete Rent').click();
  await expect.poll(() => stored(page, 'rent')).toMatchObject({ due: '2026-06-30', anchor: 31 });
  await button(page, 'Logbook').click();
  await expect(main(page).getByText('2 tasks finished in the last 30 days')).toBeVisible();
  await expect(button(page, /^Vitamins/)).toBeVisible();
});

test('plan today by keys alone, with the edge of the day beside it', async ({ page }) => {
  await arrive(page, some, 'light', laptop);
  await page.goto('/p/tasks');
  await button(page, 'Plan today').first().click();
  await expect(page.getByRole('heading', { name: 'Plan today' })).toBeFocused();
  await expect(page.locator('.finding')).toContainText('45 min planned');
  // Past the lantern beside the heading, and the way back.
  await page.keyboard.press('Tab');
  await expect(button(page, 'About planning today')).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(button(page, /^Buy bulbs/)).toBeFocused();
  await page.keyboard.press('t');
  const sheet = page.getByRole('region', { name: 'Today’s sheet' });
  await expect(sheet.getByText('Buy bulbs')).toBeVisible();
  // The next candidate has the focus, so the same key works again.
  await expect(button(page, /^Read the report/)).toBeFocused();
  await page.keyboard.press('j');
  await expect(button(page, /^Clear the attic/)).toBeFocused();
  await page.keyboard.press('k');
  await page.keyboard.press('t');
  await expect(sheet.getByText('Read the report')).toBeVisible();
  // Planned for today, and still due when it was.
  await expect.poll(() => stored(page, 'report')).toMatchObject({ due: '2026-06-21', from: today });
  await expect(page.locator('.finding')).toContainText('2 h 15 planned');
  await expect(button(page, /^Clear the attic/)).toBeFocused();
  await page.keyboard.type('300');
  await page.keyboard.press('Enter');
  await page.keyboard.press('t');
  await expect(page.locator('.finding')).toContainText('about 1 h 15 more than today holds');
  await expect(page.getByRole('meter', { name: 'How full today is' })).toHaveAttribute(
    'aria-valuetext',
    'planned 7 h 15, free hours 6 h',
  );
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'Due today' })).toBeVisible();
});

test('the ends of an upright gauge keep their places when nothing is planned', async ({ page }) => {
  await arrive(page, [], 'light', laptop);
  await page.goto('/p/tasks?view=plan');
  const [value, end] = [page.locator('.gauge-scale > strong'), page.locator('.gauge-ends > span')];
  const [low, high] = await Promise.all([value.boundingBox(), end.last().boundingBox()]);
  expect(low && high && high.y + high.height < low.y).toBe(true);
});

test('beside the list, an open task keeps its words, and Escape goes back to the row', async ({
  page,
}) => {
  await arrive(page, some, 'light', laptop);
  await page.goto('/p/tasks');
  const row = page.locator('[data-task="bank"] .entry-name');
  const pane = page.getByRole('region', { name: 'Task details' });
  await row.focus();
  await page.keyboard.press('Enter');
  await expect(pane.getByRole('heading', { name: 'Task details' })).toBeFocused();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await pane.getByLabel('Title', { exact: true }).fill('Write to the old bank');
  await pane.getByLabel('Subtask', { exact: true }).fill('Find the number');
  await page.keyboard.press('Enter');
  // Another row takes its place, and nothing typed is lost.
  await page.locator('[data-task="bulbs"] .entry-name').click();
  await expect(pane.getByLabel('Title', { exact: true })).toHaveValue('Buy bulbs');
  await expect(row).toContainText('Write to the old bank');
  await row.click();
  await page.keyboard.press('Escape');
  await expect(pane).toHaveCount(0);
  await expect(row).toBeFocused();
  // Steps are ticked where the task stands.
  await button(page, '0 of 1 steps of Write to the old bank').click();
  await page.getByLabel('Find the number').check();
  await expect(button(page, '1 of 1 steps of Write to the old bank')).toBeVisible();
});

test('of a repeating task one date moves, or the whole rhythm', async ({ page }) => {
  await arrive(
    page,
    [task('bins', { title: 'Bins', due: today, repeat: 'Weekly' })],
    'light',
    laptop,
  );
  await page.goto('/p/tasks/item/bins');
  const pane = page.getByRole('region', { name: 'Task details' });
  await pane.getByLabel('Due', { exact: true }).fill('2026-06-20');
  await expect(pane.getByText('This task repeats. What moves to Sat 20 Jun?')).toBeVisible();
  await expect(pane.getByLabel('Only this once')).toBeChecked();
  await button(page, 'Save task').click();
  await expect
    .poll(() => stored(page, 'bins'))
    .toMatchObject({
      due: '2026-06-20',
      moved: { from: today, to: '2026-06-20' },
    });
  await page.goto('/p/tasks/item/bins');
  await pane.getByLabel('Repeat').selectOption({ label: 'Something else…' });
  await pane.getByLabel('Every').fill('3');
  await pane.getByLabel('Unit').selectOption('day');
  await pane.getByLabel('Count from the day I finish it').check();
  await button(page, 'Save task').click();
  await expect
    .poll(() => stored(page, 'bins'))
    .toMatchObject({
      every: { n: 3, unit: 'day', after: true },
      repeat: 'Daily',
    });
});

test('several at once, with one way back', async ({ page }) => {
  const rows = Array.from({ length: 5 }, (_, i) =>
    task(`n${i}`, { title: `Errand ${i}`, due: today, rank: i }),
  );
  await arrive(page, rows, 'light', laptop);
  await page.goto('/p/tasks');
  const name = (i: number) => page.locator(`[data-task="n${i}"] .entry-name`);
  await name(1).click({ modifiers: ['Shift'] });
  await name(3).click({ modifiers: ['Shift'] });
  const bar = page.getByRole('region', { name: 'Chosen tasks' });
  await expect(bar).toContainText('3 tasks chosen');
  await bar.getByLabel('Move chosen tasks to').selectOption({ label: 'Tomorrow' });
  await expect(page.locator('[data-task]')).toHaveCount(2);
  await button(page, 'Undo').click();
  await expect(page.locator('[data-task]')).toHaveCount(5);
  await name(0).click({ modifiers: ['Shift'] });
  await bar.getByRole('button', { name: 'Finish' }).click();
  await expect(name(0)).toHaveCount(0);
  await name(1).click({ modifiers: ['Shift'] });
  await page.keyboard.press('Escape');
  await expect(bar).toHaveCount(0);
});

test('filters live in the address, and say what they hide', async ({ page }) => {
  await arrive(page, some, 'light', laptop);
  await page.goto('/p/tasks');
  await button(page, /^House/).click();
  await expect(page).toHaveURL(/project=House/);
  await expect(page.getByRole('heading', { name: 'House' })).toBeVisible();
  await expect(main(page).getByText('1 of 2 finished')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Top floor' })).toBeVisible();
  // What is typed on the page of a project belongs to it.
  await page.getByLabel('New task', { exact: true }).fill('Oil the hinges');
  await page.keyboard.press('Enter');
  await expect(main(page).getByText('1 of 3 finished')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'House' })).toBeVisible();
  await button(page, 'Rename').click();
  await page.getByLabel('New project name').fill('Our house');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Our house' })).toBeVisible();
  await expect(main(page).getByText('1 of 3 finished')).toBeVisible();

  await button(page, 'Remove filter Our house').click();
  await page.getByLabel('Search tasks').fill('paint');
  await expect(main(page).getByText('1 task found, 1 of them finished.')).toBeVisible();
  await page.getByLabel('Search tasks').fill('nothing like it');
  await expect(page.getByRole('heading', { name: 'Nothing matches these filters.' })).toBeVisible();
  expect(await scan(page)).toEqual([]);
  await button(page, 'Clear filters').click();
  await expect(page.getByLabel('Search tasks')).toHaveValue('');
  await expect(page.getByRole('heading', { name: 'Due today' })).toBeVisible();
});

test('a task can wait for someone, and comes back on its day', async ({ page }) => {
  await arrive(page, some);
  await page.goto('/p/tasks');
  await button(page, 'More for Write to the bank').click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('Waiting for').fill('Sam');
  await sheet.getByLabel('Look again on').fill('2026-06-22');
  await button(page, 'Let it wait').click();
  await expect(button(page, 'Complete Write to the bank')).toHaveCount(0);
  await page.goto('/p/tasks?only=waiting');
  await expect(page.locator('[data-task="bank"]')).toContainText('Waiting for Sam');
  await page.clock.setFixedTime(new Date('2026-06-22T07:30:00.000Z'));
  await page.goto('/p/tasks');
  await expect(button(page, 'Complete Write to the bank')).toBeVisible();
});

test('focus counts from the clock, through a reload and a locked screen', async ({ page }) => {
  await arrive(page, some);
  await page.goto('/p/tasks');
  await button(page, 'More for Write to the bank').click();
  await button(page, 'Start focus').click();
  await expect(page.getByRole('heading', { name: 'Write to the bank' })).toBeFocused();
  await button(page, 'Start 40 min').click();
  await page.clock.setFixedTime(new Date(instant.getTime() + 25 * 60_000));
  await page.reload();
  const running = page.getByRole('region', { name: 'Focus is running' });
  await expect(running).toContainText('Write to the bank');
  await running.getByRole('button', { name: 'Open focus' }).click();
  await expect(page.getByRole('timer')).toHaveText('15:00');
  await page.clock.setFixedTime(new Date(instant.getTime() + 42 * 60_000));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(main(page).getByText('40 min are over. Stop here, or stay a little.')).toBeVisible();
  await button(page, 'Stop and add 42 min').click();
  await expect(running).toHaveCount(0);
  await expect.poll(() => stored(page, 'bank')).toMatchObject({ spent: { [today]: 42 } });
});

test('someone who was given a task can finish it, and nothing else', async ({ page }) => {
  const circle = company(today).map(([path, doc]) => {
    if (!path.endsWith(`garden_${uid}`)) return [path, doc] as [string, unknown];
    const member = doc as unknown as { scopes: Record<string, string> };
    const scopes = { ...member.scopes, tasks: 'contribute' };
    return [path, { ...doc, role: 'editor', scopes }] as [string, unknown];
  });
  const root = 'circles/garden';
  await arrive(page, [
    ...circle,
    task('mine', { title: 'Mow the lawn', due: today, assignee: uid }, root, 'Bea'),
    task('hers', { title: 'Order gravel', due: today, assignee: 'Bea' }, root, 'Bea'),
  ]);
  await page.goto('/p/tasks');
  await button(page, /Switch space/).click();
  await button(page, /Garden · Circle/).click();
  // On a phone, what was given to someone comes first.
  await expect(button(page, 'Complete Mow the lawn')).toBeEnabled();
  await expect(button(page, 'Complete Order gravel')).toHaveCount(0);
  await button(page, 'Remove filter Mine').click();
  await expect(button(page, 'Complete Order gravel')).toBeDisabled();
  await page.locator('[data-task="mine"] .entry-name').click();
  await expect(page.getByRole('dialog').getByLabel('Title', { exact: true })).toHaveCount(0);
  await page.getByRole('dialog').getByRole('button', { name: 'Finish' }).click();
  await page.keyboard.press('Escape');
  await expect
    .poll(() => stored(page, 'mine'))
    .toMatchObject({ stage: 'Done', doneOn: today, doneBy: uid });
  await button(page, 'Logbook').click();
  await expect(page.locator('.dated .entry')).toContainText('by You');
});

test('four hundred tasks: the dashboard says the truth', async ({ page }) => {
  const dueOf = (i: number) => (i === 377 ? today : i % 3 ? add(today, 2 + (i % 40)) : null);
  const many = Array.from({ length: 400 }, (_, i) =>
    task(`t${String(i).padStart(3, '0')}`, {
      title: `Task ${i}`,
      due: dueOf(i),
      soon: dueOf(i) ?? undefined,
      stage: i % 7 === 5 ? 'Done' : 'Inbox',
    }),
  );
  await arrive(page, many, 'light', laptop);
  await page.goto('/');
  const tile = page.locator('.tile', { has: page.getByText('Today’s Top Focus') });
  await expect(tile.locator('.task-link')).toHaveCount(1);
  await expect(tile).toContainText('Task 377');
  await tile.getByRole('button', { name: 'Complete Task 377' }).click();
  await expect(tile.getByText('Nothing due. The sheet is yours.')).toBeVisible();
});

test('what is switched off leaves no trace', async ({ page }) => {
  await arrive(page, some, 'light', laptop);
  await page.goto('/p/tasks');
  await expect(button(page, 'Board')).toBeVisible();
  await button(page, 'Module options').click();
  for (const name of ['Projects', 'Plan today', 'Estimates', 'Board', 'Focus', 'Logbook'])
    await page.getByRole('dialog').getByRole('switch', { name }).click();
  await page.keyboard.press('Escape');
  for (const name of ['Board', 'Logbook', 'Plan today', 'Start focus'])
    await expect(button(page, name)).toHaveCount(0);
  await expect(main(page).getByText('40 min')).toHaveCount(0);
  await expect(button(page, /^House/)).toHaveCount(0);
  await page.goto('/p/tasks?view=board&project=House');
  await expect(page.getByRole('heading', { name: 'Due today' })).toBeVisible();
  await page.getByLabel('New task', { exact: true }).fill('sand the table /house 30m');
  await expect(page.locator('.task-compose .pill')).toHaveCount(0);
});

for (const theme of ['light', 'dark'] as const)
  test(`every page of the desk is accessible, ${theme}`, async ({ page }) => {
    test.setTimeout(90_000);
    await arrive(page, some, theme);
    const look = async (url: string, there: string | RegExp) => {
      await page.goto(url);
      await expect(main(page).getByText(there).first()).toBeVisible();
      expect(await scan(page), url).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
    };
    for (const size of [phone, laptop]) {
      await page.setViewportSize(size);
      await look('/p/tasks', 'Write to the bank');
      await look('/p/tasks?view=upcoming', 'Read the report');
      await look('/p/tasks?view=board', 'Clear the attic');
      await look('/p/tasks?view=logbook', 'Paint the door');
      await look('/p/tasks?view=plan', 'Buy bulbs');
      await look('/p/tasks?project=House', 'Top floor');
      await page.goto('/p/tasks/item/bank');
      await expect(page.getByLabel('Title', { exact: true })).toHaveValue('Write to the bank');
      expect(await scan(page), 'an open task').toEqual([]);
      await page.goto('/p/tasks');
      await button(page, 'More for Write to the bank').click();
      expect(await scan(page), 'the menu of a row').toEqual([]);
      await button(page, 'Start focus').click();
      expect(await scan(page), 'focus').toEqual([]);
    }
  });
test('an empty desk says so', async ({ page }) => {
  await arrive(page, []);
  await page.goto('/p/tasks');
  await expect(
    page.getByRole('heading', { name: 'Nothing due. The sheet is yours.' }),
  ).toBeVisible();
  await expect(button(page, 'Plan today')).toBeVisible();
  expect(await scan(page)).toEqual([]);
  await button(page, 'Logbook').click();
  await expect(page.getByRole('heading', { name: 'A fresh logbook.' })).toBeVisible();
});
