import { expect, type Page, test } from '@playwright/test';
import { addDaysLocalDate as add, getTodayLocalDate } from '../../shared/dates/localDate';
import { scan, sound } from './look';
import { offlineRates, settle, uid, zone } from './seed';

test.use({ timezoneId: zone, locale: 'en-GB', reducedMotion: 'reduce' });
const phone = { width: 390, height: 844 };
const laptop = { width: 1440, height: 900 };
const today = getTodayLocalDate(zone);
const ago = (n: number) => add(today, -n);
type Doc = [string, unknown];
const root = `users/${uid}`;
const base = (id: string, made = `${ago(400)}T09:00:00.000Z`) => ({
  id,
  schemaVersion: 1,
  revision: 1,
  createdAt: made,
  updatedAt: made,
  deletedAt: null,
  deletedBy: null,
  purgeAfter: null,
});
const item = (id: string, payload: object, author = uid, at = root, made?: string): Doc => [
  `${at}/modules/home/items/${id}`,
  {
    ...base(id, made),
    author,
    shared: at !== root,
    cap: 'full_edit',
    payload: { body: '', tags: [], links: [], activity: {}, ...payload },
  },
];
/** A chore done once, some days ago. */
const chore = (id: string, room: string, title: string, every: number, since: number, more = {}) =>
  item(id, {
    kind: 'chore',
    title,
    room,
    cadenceDays: every,
    lastDone: ago(since),
    activity: { [ago(since)]: 1 },
    soon: add(ago(since), every),
    ...more,
  });
const about = (id: string, label: string) => ({
  targetPlugin: 'home',
  targetId: id,
  label,
  uri: `trifena://${root}/home/items/${id}`,
  relation: 'part_of',
});
const boiler = item('boiler', {
  kind: 'asset',
  title: 'Boiler',
  room: 'Boiler room',
  brand: 'Viessmann',
  model: 'Vitodens 200',
  serial: '7571-3320-0091',
  purchaseDate: ago(6 * 365 + 30),
  minor: 320_000,
  currency: 'EUR',
  shop: 'Haustechnik Kern',
  warrantyUntil: add(today, 40),
  soon: ago(20),
  manual: 'https://example.org/vitodens.pdf',
  parts: [{ id: 'p', name: 'Filter', code: 'F7' }],
});
const service = chore('service', 'Boiler room', 'Have the boiler serviced', 365, 380, {
  every: { n: 1, unit: 'year' },
  asset: about('boiler', 'Boiler'),
  mins: 60,
});
const repairs: Doc = [
  `${root}/modules/home/logs/${ago(500).slice(0, 4)}`,
  {
    ...base(ago(500).slice(0, 4)),
    marks: {
      [`boiler_${ago(500)}_a1`]: {
        by: uid,
        kind: 'repair',
        minor: 24_000,
        currency: 'EUR',
        line: 'New ignition',
      },
    },
  },
];
const house = (): Doc[] => [
  // Due 12 days ago in a rhythm of 60.
  chore('kettle', 'Kitchen', 'Descale the kettle', 60, 72),
  chore('fridge', 'Kitchen', 'Wipe out the fridge', 30, 4),
  chore('oven', 'Kitchen', 'Clean the oven', 90, 40),
  chore('sheets', 'Bedroom', 'Change the sheets', 14, 10),
  chore('windows', 'Bedroom', 'Wash the windows', 90, 20),
  chore('shower', 'Bathroom', 'Scrub the shower', 14, 1),
  chore('alarms', 'Hallway', 'Replace the smoke alarms', 1825, 1600, {
    every: { n: 5, unit: 'year' },
  }),
  item('gutters', {
    kind: 'chore',
    title: 'Clear the gutters',
    room: 'Roof',
    cadenceDays: 183,
    months: [4, 11],
    notYet: true,
    snoozeUntil: add(today, 100),
    soon: add(today, 100),
  }),
  service,
  boiler,
  item('bike', {
    kind: 'asset',
    title: 'Bicycle',
    room: 'Cellar',
    serial: 'WTU 118 K',
    warrantyUntil: ago(90),
  }),
  item('fan', { kind: 'asset', title: 'Extractor fan', room: 'Kitchen', brand: 'Miele' }),
  repairs,
];
const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' });
const tabs = (page: Page, name: string) => page.locator('main .tabs').getByRole('button', { name });
async function stored(page: Page, path: RegExp) {
  return page.evaluate(
    ([source]) =>
      (
        JSON.parse(localStorage.getItem('trifena.sandbox.documents') ?? '[]') as [
          string,
          Record<string, never>,
        ][]
      ).filter(([p]) => new RegExp(source ?? '').test(p)),
    [path.source],
  );
}
async function visit(page: Page, docs: Doc[], size = laptop, path = '/p/home') {
  await page.setViewportSize(size);
  await offlineRates(page);
  await settle(page, docs);
  await page.goto(path);
  // An open record hides the page behind it from assistive technology.
  await expect(page.locator('h1', { hasText: 'Upkeep' })).toBeVisible();
}

const chores = (page: Page) => page.locator('.page .chore');
const row = (page: Page, title: string) => chores(page).filter({ hasText: title });
/** What the history holds about one record. */
async function marks(page: Page, id: string, at = root) {
  const logs = await stored(page, new RegExp(`^${at}/modules/home/logs/`));
  return logs.flatMap(([, log]) =>
    Object.entries((log.marks ?? {}) as Record<string, object>)
      .filter(([key]) => key.startsWith(`${id}_`))
      .map(([, mark]) => mark),
  );
}
const payload = async (page: Page, id: string, at = root) =>
  (await stored(page, new RegExp(`^${at}/modules/home/items/${id}$`)))[0]?.[1].payload;

test('the next chore is done with one tap on a phone, and a slip is taken back', async ({
  page,
}) => {
  await visit(page, house(), phone);
  const next = page.getByRole('region', { name: 'Next up' });
  await expect(next).toContainText('Descale the kettle');
  await expect(next).toContainText('Ready for care, due 12 days ago');
  // The room that waits longest comes first.
  await expect(page.locator('.room h2').first()).toHaveText('Kitchen');
  await next.getByRole('button', { name: 'Done today' }).click();
  await expect(page.getByText('Done: Descale the kettle')).toBeVisible();
  await expect(next).toContainText('Have the boiler serviced');
  await expect(row(page, 'Descale the kettle')).toContainText('Done today, again in 60 days');
  await expect.poll(() => marks(page, 'kettle')).toEqual([{ by: uid, kind: 'done', was: ago(72) }]);
  await button(page, 'Undo').click();
  await expect(next).toContainText('Descale the kettle');
  await expect(next).toContainText('due 12 days ago');
  await expect.poll(() => marks(page, 'kettle')).toEqual([{ by: uid, gone: true }]);
  expect(await payload(page, 'kettle')).toMatchObject({
    lastDone: ago(72),
    activity: { [ago(72)]: 1 },
  });
});

test('a slip on a five-year chore can still be taken back the next time', async ({ page }) => {
  await visit(page, house());
  await page.getByRole('button', { name: /^Hallway/ }).click();
  await button(page, 'Done today: Replace the smoke alarms').click();
  await expect(row(page, 'Replace the smoke alarms')).toContainText('Done today, again on');
  await expect.poll(() => marks(page, 'alarms')).toHaveLength(1);
  await page.goto('/p/home/item/alarms');
  const record = page.getByRole('dialog', { name: 'Replace the smoke alarms' });
  await expect(record).toContainText('every 5 years');
  const history = record.getByRole('region', { name: 'History' });
  await expect(history.locator('.entry')).toHaveCount(2);
  await history.locator('.entry button').first().click();
  await history.getByRole('button', { name: 'Take it out of the history' }).click();
  await expect(history.locator('.entry')).toHaveCount(1);
  await expect(record).toContainText('Next on');
  await expect
    .poll(() => payload(page, 'alarms'))
    .toMatchObject({ lastDone: ago(1600), activity: { [ago(1600)]: 1 } });
});

test('a weekend of work goes by keyboard, with yesterday, minutes and a cost', async ({ page }) => {
  await visit(page, house());
  await page.keyboard.press('j');
  await expect(page.locator(':focus')).toContainText('Descale the kettle');
  await page.keyboard.press('j');
  await expect(page.locator(':focus')).toContainText('Wipe out the fridge');
  await page.keyboard.press('x');
  await expect(row(page, 'Wipe out the fridge')).toContainText('Done today');
  await page.keyboard.press('/');
  await expect(page.getByRole('searchbox', { name: 'Find a chore' })).toBeFocused();
  await page.keyboard.type('boiler');
  await expect(chores(page)).toHaveCount(1);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Escape');
  await page.locator('.chore .entry-name').first().focus();
  await page.keyboard.press('Enter');
  const record = page.getByRole('dialog', { name: 'Have the boiler serviced' });
  await record.getByRole('button', { name: 'Add a day, time or cost' }).press('Enter');
  await record.getByRole('button', { name: 'Yesterday' }).press('Enter');
  await record.getByLabel('Minutes').fill('45');
  await record.getByLabel('Cost').fill('eighty');
  await expect(record.getByText('Write an amount such as')).toBeVisible();
  await record.getByLabel('Cost').fill('120');
  await record.getByLabel('Note').fill('Kern came by');
  expect(await scan(page)).toEqual([]);
  await page.keyboard.press('Enter');
  await expect(record).toContainText('Next on');
  const history = record.getByRole('region', { name: 'History' });
  await expect(history).toContainText('45 min · Kern came by');
  await expect(history).toContainText('€120.00');
  await expect
    .poll(() => marks(page, 'service'))
    .toEqual([
      {
        by: uid,
        kind: 'done',
        mins: 45,
        minor: 12_000,
        currency: 'EUR',
        line: 'Kern came by',
        was: ago(380),
      },
    ]);
  // Put right: it was the day before, and it cost more.
  await history.locator('.entry button').first().press('Enter');
  await history.getByLabel('Day').fill(ago(2));
  await history.getByLabel('Cost').fill('140');
  await history.getByRole('button', { name: 'Save' }).press('Enter');
  await expect(history).toContainText('€140.00');
  await expect(history).not.toContainText('€120.00');
  await expect
    .poll(() => payload(page, 'service'))
    .toMatchObject({ lastDone: ago(2), cost: { minor: 14_000, currency: 'EUR', day: ago(2) } });

  // The asset it cares for knows it too: €3,200 to buy, €240 for a repair, €140 for this.
  await record.getByRole('button', { name: 'Boiler', exact: true }).press('Enter');
  const thing = page.getByRole('dialog', { name: 'Boiler' });
  const worth = thing.getByRole('region', { name: 'Repair or replace?' });
  await expect(worth).toContainText('€380.00');
  await expect(worth).toContainText('€3,580.00');
  await expect(worth).toContainText('12% of its price');
  await expect(worth).toContainText('6 years');
  const life = thing.getByRole('region', { name: 'Its life so far' });
  await expect(life.locator('.dated')).toHaveCount(5);
  await expect(life).toContainText('The warranty ends');
});

test('putting a chore off, leaving it out and planning around the year', async ({ page }) => {
  await visit(page, house(), phone);
  const next = page.getByRole('region', { name: 'Next up' });
  await next.getByRole('button', { name: 'Not now' }).click();
  const sheet = page.getByRole('dialog', { name: 'Not now: Descale the kettle' });
  expect(await scan(page)).toEqual([]);
  await sheet.getByRole('button', { name: /^Next week/ }).click();
  await expect(row(page, 'Descale the kettle')).toContainText('Put off until');
  await expect(next).toContainText('Have the boiler serviced');
  await next.getByRole('button', { name: 'Not now' }).click();
  await page.getByRole('button', { name: /^Leave it out this time/ }).click();
  await expect(next).toContainText('Everything is cared for');
  await expect.poll(() => marks(page, 'service')).toEqual([{ by: uid, kind: 'skip' }]);
  await button(page, 'Undo').last().click();
  await expect(next).toContainText('Have the boiler serviced');
});

test('a label opens the page of an asset, and paper shows labels only', async ({ page }) => {
  await visit(page, house(), phone, '/p/home/item/boiler');
  const record = page.getByRole('dialog', { name: 'Boiler' });
  // One tap after the camera.
  await record.getByRole('button', { name: 'Serviced today' }).click();
  await expect(record.getByText('Noted today')).toBeVisible();
  await expect.poll(() => marks(page, 'boiler')).toContainEqual({ by: uid, kind: 'done' });
  // A service of the asset is no chore, so no chore moves by itself.
  await expect(record.locator('.chore')).toContainText('Ready for care');
  await record.getByRole('button', { name: 'Print labels' }).click();
  const sheet = page.getByRole('dialog', { name: 'Labels' });
  await expect(sheet.getByRole('button', { name: 'Print 1 label' })).toBeVisible();
  await sheet.getByRole('button', { name: 'Choose all 3' }).click();
  await expect(sheet.getByRole('button', { name: 'Print 3 labels' })).toBeVisible();
  expect(await scan(page)).toEqual([]);
  await expect(page.locator('.labels')).toBeHidden();
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.labels > li')).toHaveCount(3);
  await expect(page.locator('.labels')).toBeVisible();
  const seen = (await page.locator('body').innerText()).replace(/\s+/g, ' ').trim();
  expect(seen).toBe('Bicycle Cellar Boiler Boiler room Extractor fan Kitchen');
  if (process.env.SHOTS)
    await page.pdf({ path: `${process.env.SHOTS}/home-labels.pdf`, format: 'A4' });
});

const circle = 'house';
const home = `circles/${circle}`;
const member = (
  id: string,
  label: string,
  role: 'owner' | 'editor',
  scope = 'full_edit',
  active = true,
): Doc => [
  `memberships/${circle}_${id}`,
  {
    ...base(`${circle}_${id}`),
    circle,
    uid: id,
    label,
    name: 'House',
    role,
    active,
    scopes: { home: scope },
    requestId: `r-${id}`,
    inviteHash: '',
    owner: role === 'owner' ? id : 'bea',
  },
];
const shared = (): Doc[] => [
  item(
    'bins',
    {
      kind: 'chore',
      title: 'Take out the bins',
      room: 'Hallway',
      cadenceDays: 7,
      lastDone: ago(8),
      activity: { [ago(8)]: 1 },
      // Dario moved out while it was his turn.
      turns: ['bea', 'dario', uid],
      turn: 'dario',
    },
    'bea',
    home,
  ),
  item('mower', { kind: 'asset', title: 'Lawn mower', room: 'Shed' }, 'bea', home),
];
const together = (scope?: string): Doc[] => [
  member('bea', 'Bea', 'owner'),
  member('dario', 'Dario', 'editor', 'full_edit', false),
  member(uid, 'You', 'editor', scope),
  ...shared(),
];

test('a helper marks a chore of someone else as done and changes nothing else', async ({
  page,
}) => {
  await visit(page, together('contribute'), phone, `/p/home/item/bins?in=${circle}`);
  const record = page.getByRole('dialog', { name: 'Take out the bins' });
  // The turn of someone who left goes to whoever comes after them.
  await expect(record).toContainText('your turn');
  await expect(record.getByRole('button', { name: 'Edit' })).toHaveCount(0);
  await record.getByRole('button', { name: 'Done today' }).click();
  await expect(record).toContainText('Bea’s turn');
  await expect
    .poll(() => payload(page, 'bins', home))
    .toMatchObject({ title: 'Take out the bins', lastDone: today, lastBy: uid, turn: 'bea' });
  await expect
    .poll(() => marks(page, 'bins', home))
    .toEqual([{ by: uid, kind: 'done', was: ago(8) }]);
  await expect(record.getByRole('region', { name: 'History' })).toContainText('You');
  await page.keyboard.press('Escape');
  await expect(page.locator('.chapter-head')).toContainText('House · Circle');
  await expect(sound(page)).resolves.toBeUndefined();
});

test('someone who may only look sees no button that would not work', async ({ page }) => {
  await visit(page, together('view_only'), laptop, `/p/home/item/bins?in=${circle}`);
  const record = page.getByRole('dialog', { name: 'Take out the bins' });
  await expect(record).toContainText('Ready for care, due 1 day ago');
  await expect(record.getByRole('button', { name: /Done|day|Not now|Edit/ })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(chores(page)).toHaveCount(1);
  await expect(page.getByRole('button', { name: /^Done|^Add/ })).toHaveCount(0);
  await tabs(page, 'Assets').click();
  await page.getByRole('button', { name: /Lawn mower/ }).click();
  await expect(
    page.getByRole('dialog').getByRole('button', { name: /Serviced|repair/ }),
  ).toHaveCount(0);
});

test('only the owner decides whether shares of the work are shown', async ({ page }) => {
  await visit(
    page,
    [member(uid, 'You', 'owner'), member('cleo', 'Cleo', 'editor'), ...shared()],
    laptop,
    `/p/home/item/bins?in=${circle}`,
  );
  await page.getByRole('dialog').getByRole('button', { name: 'Done today' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByText('How work is shared')).toHaveCount(0);
  await button(page, 'Sharing options').click();
  await page.getByRole('switch', { name: 'Show how work is shared' }).click();
  await page.keyboard.press('Escape');
  await page.getByText('How work is shared', { exact: true }).click();
  await expect(page.getByText('1 job was written down with a name')).toBeVisible();
  await expect(page.locator('.disclosure[open] li').filter({ hasText: 'Cleo' })).toContainText(
    '0 jobs',
  );
  await expect(sound(page)).resolves.toBeUndefined();
});

test('a label of a circle says nothing to someone who is not in it', async ({ page }) => {
  // The records are there, and this person has no membership.
  await page.setViewportSize(phone);
  await offlineRates(page);
  await settle(page, [member('bea', 'Bea', 'owner'), ...shared()]);
  await page.goto(`/p/home/item/mower?in=${circle}`);
  await expect(page.locator('h1')).toBeVisible();
  await expect(
    page.getByText('This address leads into a circle that this account is not part of.'),
  ).toBeVisible();
  await expect(sound(page)).resolves.toBeUndefined();
  await expect(page.locator('body')).not.toContainText('Lawn mower');
  await expect(page.locator('body')).not.toContainText('Shed');
});

test('an empty house offers a start, and parts that are off leave no trace', async ({ page }) => {
  await visit(page, [], phone);
  await expect(page.getByText('What should this home not forget?')).toBeVisible();
  await expect(sound(page)).resolves.toBeUndefined();
  await button(page, 'A flat').click();
  const sheet = page.getByRole('dialog', { name: 'Suggestions' });
  await sheet.getByRole('checkbox', { name: /Descale the kettle/ }).check();
  await sheet.getByRole('button', { name: 'A garden' }).click();
  await sheet.getByRole('checkbox').first().check();
  expect(await scan(page)).toEqual([]);
  await sheet.getByRole('button', { name: 'Add 2 chores' }).click();
  await expect(chores(page)).toHaveCount(2);
  // Nobody claims that they were done.
  await expect(row(page, 'Descale the kettle')).toContainText('Not yet done');
  await button(page, 'Undo').click();
  await expect(chores(page)).toHaveCount(0);

  await tabs(page, 'Assets').click();
  await expect(page.getByText('What would you want to know about this home')).toBeVisible();
  await expect(sound(page)).resolves.toBeUndefined();
  await button(page, 'Module options').click();
  await page.getByRole('switch', { name: /^Assets/ }).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('main .tabs')).toHaveCount(0);
  await button(page, 'Add chore').click();
  await expect(page.getByRole('dialog').locator('.tabs')).toHaveCount(0);
});

test('costs and labels leave no trace once they are off', async ({ page }) => {
  await visit(page, house());
  await button(page, 'Module options').click();
  await page.getByRole('switch', { name: 'Costs' }).click();
  await page.getByRole('switch', { name: 'Labels to print' }).click();
  await page.keyboard.press('Escape');
  await tabs(page, 'Assets').click();
  await expect(page.getByText('Cost by asset')).toHaveCount(0);
  await expect(button(page, 'Print labels')).toHaveCount(0);
  await page.getByRole('button', { name: /Vitodens/ }).click();
  const record = page.getByRole('dialog', { name: 'Boiler' });
  await expect(record.getByRole('region', { name: 'Repair or replace?' })).toBeVisible();
  await expect(record).not.toContainText('€');
  await expect(record.getByRole('region', { name: 'Label' })).toHaveCount(0);
  await record.getByRole('button', { name: 'Note a repair' }).click();
  await expect(record.getByLabel('Cost')).toHaveCount(0);
});

test('entries of earlier versions are asked about once', async ({ page }) => {
  const made = `${ago(30)}T09:00:00.000Z`;
  const old = (id: string, title: string) =>
    item(
      id,
      {
        kind: 'chore',
        title,
        room: 'Kitchen',
        cadenceDays: 14,
        lastDone: ago(30),
        activity: { [ago(30)]: 1 },
      },
      uid,
      root,
      made,
    );
  await visit(page, [old('a', 'Clean the filter'), old('b', 'Wipe the shelves')]);
  const ask = page.getByRole('region', { name: 'A question about earlier entries' });
  await expect(ask).toContainText('These 2 were added but never marked done. Is that right?');
  await expect(sound(page)).resolves.toBeUndefined();
  await ask.getByRole('button', { name: 'Right, not yet done' }).click();
  await expect(ask).toHaveCount(0);
  await expect(row(page, 'Clean the filter')).toContainText('Not yet done');
  await expect
    .poll(async () => (await payload(page, 'a')) as unknown)
    .toMatchObject({ notYet: true, activity: {} });
  await page.reload();
  await expect(chores(page)).toHaveCount(2);
  await expect(ask).toHaveCount(0);
});

test('two spellings of a room become one, and rooms take an order', async ({ page }) => {
  await visit(page, [
    ...house(),
    chore('tap', 'kitchen ', 'Descale the tap', 60, 10),
    chore('table', 'Dining room', 'Oil the table', 180, 10),
  ]);
  await expect(page.getByRole('button', { name: /^kitchen/i })).toHaveCount(1);
  await button(page, 'Rooms').click();
  const sheet = page.getByRole('dialog', { name: 'Rooms' });
  await expect(sheet.getByText('Also written “kitchen ”')).toBeVisible();
  expect(await scan(page)).toEqual([]);
  await button(page, 'Write it the same: Kitchen').click();
  await expect(sheet.getByText('Also written')).toHaveCount(0);
  await expect
    .poll(async () => (await payload(page, 'tap')) as unknown)
    .toMatchObject({ room: 'Kitchen' });
  // A room that takes the name of another one joins it.
  await button(page, 'Rename Dining room').click();
  await sheet.getByLabel('New name of Dining room').fill('kitchen');
  await page.keyboard.press('Enter');
  await expect
    .poll(async () => (await payload(page, 'table')) as unknown)
    .toMatchObject({ room: 'Kitchen' });
  await expect(button(page, 'Rename Dining room')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: /^Dining room/ })).toHaveCount(0);
});

test('a chore is written down for an asset, in certain months', async ({ page }) => {
  await visit(page, house(), laptop, '/p/home/item/boiler');
  await button(page, 'Add a chore for it').click();
  const form = page.getByRole('dialog', { name: 'Add to Upkeep' });
  await form.getByLabel('Upkeep or chore').fill('Bleed the radiators');
  await expect(form.getByLabel('Belongs to')).toHaveValue('boiler');
  await form.getByLabel('How often').selectOption('In certain months');
  await form.getByRole('button', { name: 'October' }).click();
  await expect(form.getByRole('status')).toContainText('Each October.');
  expect(await scan(page)).toEqual([]);
  await form.getByRole('button', { name: 'Save chore' }).click();
  await expect(form).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: 'Boiler' }).locator('.chore')).toHaveCount(2);
});

test('a form changes the rhythm and leaves the last time to the history', async ({ page }) => {
  await visit(page, house(), laptop, '/p/home/item/kettle');
  await button(page, 'Edit').click();
  const form = page.getByRole('dialog', { name: 'Descale the kettle' });
  await expect(form.getByLabel('Last done')).toHaveCount(0);
  await expect(form.getByRole('status')).toContainText('puts that right');
  await form.getByLabel('Every').fill('90');
  await expect(form.getByRole('status')).toContainText('Next in 18 days');
  expect(await scan(page)).toEqual([]);
  await form.getByRole('button', { name: 'Save chore' }).click();
  await expect(form.getByText('Next in 18 days')).toBeVisible();
  await expect
    .poll(async () => (await payload(page, 'kettle')) as unknown)
    .toMatchObject({ cadenceDays: 90, lastDone: ago(72), activity: { [ago(72)]: 1 } });
});

test('an unknown address and a search without a hit are explained', async ({ page }) => {
  await visit(page, house(), laptop, '/p/home/item/nowhere');
  await expect(page.getByText('This record is no longer here.')).toBeVisible();
  await page.getByRole('searchbox', { name: 'Find a chore' }).fill('submarine');
  await expect(page.getByText('No chore has “submarine” in it.')).toBeVisible();
  await expect(sound(page)).resolves.toBeUndefined();
  await button(page, 'Show all rooms').click();
  await expect(chores(page)).not.toHaveCount(0);
});

test('a cost goes to Money once, and both pages count it once', async ({ page }) => {
  const wallet: Doc = [
    `${root}/modules/money/items/bank`,
    {
      ...base('bank'),
      author: uid,
      shared: false,
      cap: 'full_edit',
      payload: {
        kind: 'wallet',
        title: 'Everyday',
        type: 'Bank',
        currency: 'EUR',
        archived: false,
      },
    },
  ];
  await visit(page, [...house(), wallet], laptop, '/p/home/item/service');
  const record = page.getByRole('dialog', { name: 'Have the boiler serviced' });
  await record.getByRole('button', { name: 'Add a day, time or cost' }).click();
  await record.getByLabel('Cost').fill('120');
  await record.getByLabel('Note').fill('Kern came by');
  await record.getByRole('button', { name: 'Mark as done' }).click();
  await record.getByRole('button', { name: 'Add to Money: Kern came by' }).click();
  const capture = page.getByRole('dialog').filter({ hasText: 'Save expense' });
  await expect(capture.getByLabel('Amount', { exact: true })).toHaveValue('120.00');
  await capture.getByRole('button', { name: 'Save expense' }).click();
  await expect(capture).toHaveCount(0);
  const history = record.getByRole('region', { name: 'History' });
  await expect(history).toContainText('€120.00 in Money');
  await expect(record.getByRole('button', { name: /Add to Money/ })).toHaveCount(0);
  // Also after a new start, when only the address is known.
  await page.goto('/p/home/item/boiler');
  const thing = page.getByRole('dialog', { name: 'Boiler' });
  const worth = thing.getByRole('region', { name: 'Repair or replace?' });
  await expect(worth).toContainText('€360.00');
  await expect(worth).toContainText('€3,560.00');
  await expect(thing.getByRole('region', { name: 'Its life so far' })).toContainText(
    '€120.00 in Money',
  );
  await expect(thing.getByRole('button', { name: 'Add to Money: Kern came by' })).toHaveCount(0);
});

test('a few jobs become one task, and one gets a time', async ({ page }) => {
  await visit(page, house());
  await button(page, 'Plan a few jobs').click();
  const sheet = page.getByRole('dialog', { name: 'Plan a few jobs' });
  await sheet.getByRole('checkbox', { name: /Descale the kettle/ }).check();
  await sheet.getByRole('checkbox', { name: /Have the boiler serviced/ }).check();
  await expect(sheet.getByRole('status')).toContainText('2 jobs chosen, about 60 min');
  expect(await scan(page)).toEqual([]);
  await sheet.getByRole('button', { name: 'Add to Tasks' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Add task' }).click();
  const tasks = async () =>
    (await stored(page, /modules\/tasks\/items/)).map(([, d]) => d.payload) as unknown[];
  await expect.poll(tasks).toEqual([
    expect.objectContaining({
      title: 'Around the house',
      links: [
        expect.objectContaining({ targetId: 'kettle' }),
        expect.objectContaining({ targetId: 'service' }),
      ],
    }),
  ]);
  await page.goto('/p/home/item/gutters');
  await page.getByRole('dialog').getByRole('button', { name: 'Set a time for it' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /^Save/ }).click();
  const events = async () =>
    (await stored(page, /modules\/rhythm\/items/)).map(([, d]) => d.payload) as unknown[];
  await expect.poll(events).toEqual([
    expect.objectContaining({
      title: 'Clear the gutters',
      links: [expect.objectContaining({ targetId: 'gutters' })],
    }),
  ]);
});

test('work done without a connection is kept and sent', async ({ page, context }) => {
  await visit(page, house(), phone);
  await context.setOffline(true);
  await page
    .getByRole('region', { name: 'Next up' })
    .getByRole('button', { name: 'Done today' })
    .click();
  await expect(row(page, 'Descale the kettle')).toContainText('Done today');
  await context.setOffline(false);
  await page.reload();
  await expect(row(page, 'Descale the kettle')).toContainText('Done today');
  await expect.poll(() => marks(page, 'kettle')).toHaveLength(1);
});

test('the dashboard shows what is next and takes it as done', async ({ page }) => {
  await visit(page, house());
  await page.goto('/');
  const widget = page.locator('.widget').filter({ hasText: 'Upkeep' });
  await expect(widget.getByRole('heading', { name: 'Next around the house' })).toBeVisible();
  await expect(widget).toContainText('Boiler: warranty until');
  await button(page, 'Done today: Descale the kettle').click();
  await expect(widget).toContainText('Have the boiler serviced');
  await button(page, 'Undo').click();
  await expect(widget).toContainText('Descale the kettle');
});

for (const theme of ['light', 'dark'] as const)
  test(`every view is sound in ${theme}`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    await page.setViewportSize(phone);
    await offlineRates(page);
    await settle(page, house(), theme);
    const look = async (name: string, dialog = false) => {
      if (dialog) expect.soft(await scan(page), name).toEqual([]);
      else await expect.soft(sound(page), name).resolves.toBeUndefined();
      if (process.env.SHOTS)
        await page.screenshot({
          path: `${process.env.SHOTS}/home-${name}-${theme}.png`,
          fullPage: !dialog,
        });
    };
    for (const size of [phone, { width: 820, height: 1180 }, laptop]) {
      await page.setViewportSize(size);
      await page.goto('/p/home');
      await expect(page.getByRole('region', { name: 'Next up' })).toBeVisible();
      await look(`${size.width}-upkeep`);
      await tabs(page, 'Assets').click();
      await page.getByText('Cost by asset').click();
      // The bar of the app folds while a page moves under it.
      await page.evaluate(() => window.scrollTo(0, 0));
      await look(`${size.width}-assets`);
      await page.goto('/p/home/item/boiler');
      await expect(page.getByRole('dialog', { name: 'Boiler' })).toBeVisible();
      await look(`${size.width}-boiler`, true);
      await page.goto('/p/home/item/service');
      await expect(page.getByRole('dialog', { name: 'Have the boiler serviced' })).toBeVisible();
      await look(`${size.width}-service`, true);
    }
  });
