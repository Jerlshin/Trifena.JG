import type { Change } from '@core/data/documents';
import { makeItem } from '@core/data/item';
import { createDefaultPluginRegistry } from '@core/plugins/catalog';
import { expect, type Page, test } from '@playwright/test';
import { type Entry, posting } from '@plugins/money/engine';
import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  getTodayLocalDate,
  shiftMonth,
} from '@shared/dates/localDate';
import { sameCurrency, snapshotRate } from '@shared/money/fx';
import type { BaseDocument } from '@shared/schemas/base';
import { rates } from '../life';
import { screens, sound } from './look';
import { company, offlineRates, settle, uid, zone } from './seed';

test.use({ timezoneId: zone, locale: 'en-GB', reducedMotion: 'reduce' });
const root = `users/${uid}`;
const liveDay = getTodayLocalDate(zone);
const schema = createDefaultPluginRegistry().getById('money')?.payloadSchema;

/** Applies commits one after another, as the store does, so months and balances add up. */
function store(changes: Change[]): [string, BaseDocument][] {
  const docs = new Map<string, BaseDocument & { marks?: Record<string, unknown> }>();
  for (const { path, data, mergeKey, add: more } of changes) {
    const at = more || mergeKey ? `${path.replace(/\/[^/]+$/, '')}/${data.id}` : path;
    const old = docs.get(at);
    const next = structuredClone(data) as BaseDocument & { marks?: Record<string, unknown> };
    if (mergeKey) next.marks = { ...old?.marks, ...next.marks };
    if (more) {
      const sums = { ...(old?.marks as Record<string, number> | undefined) };
      for (const [k, v] of Object.entries(more)) sums[k] = (sums[k] ?? 0) + v;
      next.marks = sums;
    }
    docs.set(at, next);
  }
  return [...docs];
}
const record = (id: string, payload: object): Change => {
  // The app hides what it cannot read, so a typo here must fail loudly instead.
  schema?.parse(payload);
  const stamp = `${add(liveDay, -300)}T09:00:00.000Z`;
  return {
    path: `${root}/modules/money/items/${id}`,
    data: { ...makeItem(uid, payload), id, createdAt: stamp, updatedAt: stamp } as BaseDocument,
  };
};
const entry = (
  day: Day,
  title: string,
  category: string,
  amount: number,
  more: Partial<Entry> = {},
): Entry => ({
  kind: amount < 0 ? 'expense' : 'income',
  day,
  tz: zone,
  at: `${day}T10:00:00.000Z`,
  by: uid,
  title,
  category,
  wallet: 'bank',
  amount,
  currency: 'EUR',
  home: 'EUR',
  homeAmount: amount,
  fx: sameCurrency(day),
  ...more,
});
const wallet = (title: string, type: string, more: object = {}) => ({
  kind: 'wallet',
  title,
  type,
  currency: 'EUR',
  archived: false,
  ...more,
});
/** Nine months of someone with a salary, a loan, a trip and three budgets. */
function months(today = liveDay): [string, BaseDocument][] {
  const month = today.slice(0, 7);
  const all: Change[] = [
    record('bank', wallet('Everyday', 'Bank', { rank: 0, keep: 20_000 })),
    record('cash', wallet('Pocket', 'Cash', { rank: 1 })),
    record('pot', wallet('Savings', 'Savings', { rank: 2 })),
    record('loan', wallet('Car loan', 'Liability', { rank: 3, signed: true })),
    record('usd', wallet('Dollars', 'Bank', { rank: 4, currency: 'USD' })),
    record('rent', {
      kind: 'bill',
      title: 'Rent',
      category: 'Home',
      currency: 'EUR',
      amount: 72_000,
      wallet: 'bank',
      every: 'Monthly',
      due: add(today, 2),
      anchor: Number(add(today, 2).slice(8)),
      active: true,
    }),
    record('stream', {
      kind: 'bill',
      title: 'Streaming',
      category: 'Subscriptions',
      currency: 'EUR',
      amount: 1299,
      wallet: 'bank',
      every: 'Monthly',
      due: add(today, 9),
      anchor: Number(add(today, 9).slice(8)),
      active: true,
      notice: 5,
    }),
    record('gym', {
      kind: 'bill',
      title: 'Climbing hall',
      category: 'Fun',
      currency: 'EUR',
      amount: 1800,
      wallet: 'bank',
      every: 'Weekly',
      due: add(today, 1),
      anchor: 1,
      active: true,
      about: true,
    }),
    record('salary', {
      kind: 'payday',
      title: 'Salary',
      category: 'Salary',
      currency: 'EUR',
      amount: 215_000,
      wallet: 'bank',
      every: 'Monthly',
      due: add(today, 12),
      anchor: Number(add(today, 12).slice(8)),
      active: true,
    }),
    record('food', {
      kind: 'budget',
      title: 'Groceries',
      category: 'Groceries',
      currency: 'EUR',
      limit: 32_000,
    }),
    record('fun', {
      kind: 'plan',
      title: 'Occasional spending',
      category: '',
      group: 'Occasional',
      currency: 'EUR',
      limit: 15_000,
      carry: true,
    }),
    record('trip', {
      kind: 'plan',
      title: '#lisbon',
      category: '',
      tag: 'lisbon',
      per: 'Year',
      currency: 'EUR',
      limit: 60_000,
    }),
  ];
  let n = 0;
  const post = (e: Entry, id = `t${String(++n).padStart(4, '0')}`) => {
    if (e.day <= today) all.push(...posting(root, id, e));
    return id;
  };
  const start = `${shiftMonth(month, -8)}-01` as Day;
  post(entry(start, 'Opening balance', '', 180_000, { kind: 'opening' }));
  post(entry(start, 'Opening balance', '', 12_000, { kind: 'opening', wallet: 'cash' }));
  post(entry(start, 'Opening balance', '', 400_000, { kind: 'opening', wallet: 'pot' }));
  post(entry(start, 'Opening balance', '', -500_000, { kind: 'opening', wallet: 'loan' }));
  const usd = snapshotRate(rates, 'USD', 'EUR') ?? sameCurrency(start);
  post(
    entry(start, 'Opening balance', '', 30_000, {
      kind: 'opening',
      wallet: 'usd',
      currency: 'USD',
      homeAmount: 26_000,
      fx: usd,
    }),
  );
  for (let i = 0; i <= 8; i++) {
    const m = shiftMonth(month, i - 8);
    const on = (day: number) => `${m}-${String(day).padStart(2, '0')}` as Day;
    post(entry(on(1), 'Salary', 'Salary', 215_000));
    post(entry(on(2), 'Rent', 'Home', i < 5 ? -69_000 : -72_000, { bill: 'rent' }));
    post(entry(on(3), 'Streaming', 'Subscriptions', -1299, { bill: 'stream' }));
    post(
      entry(on(4), 'Loan payment', '', -25_000, {
        kind: 'transfer',
        toWallet: 'loan',
        toAmount: 25_000,
        toCurrency: 'EUR',
      }),
    );
    for (const day of [2, 6, 9, 13, 16, 20, 23, 27])
      post(entry(on(day), 'Market', 'Groceries', -(2600 + ((i * 7 + day) % 9) * 180)));
    for (const day of [5, 12, 19, 26])
      post(
        entry(on(day), 'Lunch', 'Eating out', -(1100 + ((i + day) % 5) * 90), { wallet: 'cash' }),
      );
    post(entry(on(8), 'Tram ticket', 'Transport', -2900));
  }
  const trip = `${shiftMonth(month, -1)}-15` as Day;
  post(entry(trip, 'Hotel in Lisbon', 'Travel', -24_000, { tags: ['lisbon'], note: 'Two nights' }));
  post(entry(trip, 'Museum', 'Fun', -1800, { tags: ['lisbon'] }));
  const today_ = post(entry(today, 'Coffee with Sam', 'Eating out', -450, { wallet: 'cash' }));
  post(entry(today, 'Shoes returned', 'Gifts', 3900), 'refund');
  expect(today_).toBeTruthy();
  return store(all);
}
const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' });
const documents = (page: Page) =>
  page.evaluate(
    () =>
      JSON.parse(localStorage.getItem('trifena.sandbox.documents') ?? '[]') as [string, never][],
  );
const posted = async (page: Page) =>
  (await documents(page)).filter(([path]) => path.startsWith(`${root}/transactions/`)).length;
async function start(page: Page, theme: 'light' | 'dark' = 'light', docs = months()) {
  await offlineRates(page);
  await settle(page, docs, theme);
  await page.goto('/p/money');
  await expect(page.getByRole('heading', { name: 'Money', level: 1 })).toBeVisible();
}

test('an expense on a phone: open, type, save, and a way back', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await start(page);
  await expect(page.locator('.balance')).toBeVisible();
  const before = await posted(page);
  let taps = 0;
  const tap = async (name: string) => {
    taps++;
    await button(page, name).click();
  };
  await tap('New entry');
  const sheet = page.getByRole('dialog', { name: 'New entry' });
  // The number pad is there at once. Nothing else has to be touched.
  const amount = sheet.getByLabel('Amount', { exact: true });
  await expect(amount).toBeFocused();
  await expect(amount).toHaveAttribute('inputmode', 'decimal');
  await page.keyboard.type('4,20');
  await expect(button(page, 'Save expense')).toBeInViewport();
  await tap('Save expense');
  expect(taps).toBe(2);
  await expect(sheet).toHaveCount(0);
  await expect(page.getByText('€4.20').first()).toBeVisible();
  await expect.poll(() => posted(page)).toBe(before + 1);
  await button(page, 'Undo').click();
  // Taking back is an entry of its own. Nothing is ever removed from a ledger.
  await expect.poll(() => posted(page)).toBe(before + 2);
});
test('the month on a laptop, by keyboard alone', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  // Rent posts on the second. Open the statement after it has landed, even on the first.
  const month = liveDay.slice(0, 7);
  const midMonth = new Date(`${month}-15T10:00:00Z`);
  await page.clock.setFixedTime(midMonth);
  await start(page, 'light', months(getTodayLocalDate(zone, midMonth)));
  const press = async (name: string | RegExp) => {
    await button(page, name).first().focus();
    await page.keyboard.press('Enter');
  };
  await press('Fixed costs');
  const lines = page.getByRole('dialog', { name: /Fixed costs/ });
  await expect(lines.getByRole('button', { name: /Rent/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(lines).toHaveCount(0);
  // Focus comes back to the line, so reading can go on from there.
  await expect(button(page, 'Fixed costs')).toBeFocused();
  await press('New entry');
  await page.keyboard.type('12.50 + 4');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('€16.50').first()).toBeVisible();
  // Earlier months are one choice away, and their lines add up in the same order.
  const before = shiftMonth(month, -1);
  await page.getByLabel('Statement month').selectOption(before);
  const table = page.getByRole('table', { name: /Statement for/ });
  await expect(table.getByRole('row', { name: /Money in/ })).toContainText('€2,150.00');
});
test('nothing yet asks one question', async ({ page }) => {
  await start(page, 'light', []);
  await expect(page.getByRole('heading', { name: 'Where is your money today?' })).toBeVisible();
  await sound(page);
});
test('a search, a search without a match, and records opened by their address', async ({
  page,
}) => {
  await start(page);
  await button(page, 'Activity').click();
  const search = page.getByLabel('Search every entry');
  await search.fill('#lisbon');
  await expect(page.getByRole('table', { name: 'Transaction activity' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Hotel in Lisbon' })).toBeVisible();
  await search.fill('zeppelin');
  await expect(page.getByText(/Nothing|No entr/).first()).toBeVisible();
  await sound(page);
  await page.goto('/p/money/item/food');
  await expect(page.getByRole('dialog', { name: /Groceries/ })).toBeVisible();
  await page.goto('/p/money/item/rent');
  await expect(page.getByRole('dialog', { name: /Rent/ })).toBeVisible();
  await page.goto('/p/money/item/refund');
  await expect(page.getByRole('dialog', { name: /Shoes returned/ })).toBeVisible();
  await page.goto('/p/money/item/gone');
  await expect(page.getByRole('dialog', { name: 'Not here any more' })).toBeVisible();
});
test('a bank statement is read here, shown first and never counted twice', async ({ page }) => {
  await start(page);
  const outside: string[] = [];
  page.on('request', (r) => {
    if (r.method() !== 'GET' || /Bakery|Seaside/.test(r.url())) outside.push(r.url());
  });
  const day = (n: number) => add(liveDay, -n).split('-').reverse().join('.');
  const file = {
    name: 'statement.csv',
    mimeType: 'text/csv',
    // Two equal rows on one day are two coffees. Windows still writes umlauts its own way.
    buffer: Buffer.from(
      [
        'Buchungstag;Verwendungszweck;Betrag',
        `${day(20)};Café am See;-3,20`,
        `${day(20)};Café am See;-3,20`,
        `${day(21)};Seaside hotel;-1.240,00`,
        `${day(22)};Refund train;18,90`,
        'Total;;-1.227,50',
      ].join('\r\n'),
      'latin1',
    ),
  };
  const before = await posted(page);
  await button(page, 'Activity').click();
  await button(page, 'Bring in a bank statement').click();
  await page.getByLabel('CSV file').setInputFiles(file);
  const rows = page.locator('.entry');
  await expect(rows.filter({ hasText: 'Café am See' })).toHaveCount(2);
  await expect(page.getByText('4 new', { exact: false })).toBeVisible();
  await expect(rows.filter({ hasText: 'Seaside hotel' })).toContainText('€1,240.00');
  await sound(page);
  // Nothing is written before someone has said so.
  expect(await posted(page)).toBe(before);
  await button(page, 'Add 4 entries').click();
  await expect(page.getByText(/4 entries added to Everyday/)).toBeVisible();
  await expect.poll(() => posted(page)).toBe(before + 4);
  await button(page, 'Done').click();
  await button(page, 'Bring in a bank statement').click();
  await page.getByLabel('CSV file').setInputFiles(file);
  await expect(page.getByText('4 already here', { exact: false })).toBeVisible();
  await expect(button(page, 'Add 0 entries')).toBeDisabled();
  expect(await posted(page)).toBe(before + 4);
  expect(outside).toEqual([]);
});
test('amounts can be covered everywhere at once, also on the dashboard', async ({ page }) => {
  await start(page);
  await button(page, 'Hide amounts').click();
  const naked = /[€$]\s?\d|\d[.,]\d{2}(?!\d)/;
  await expect(page.locator('.balance .hero')).toHaveText('••••');
  for (const tab of ['Overview', 'Activity', 'Wallets', 'Budgets', 'Bills']) {
    await button(page, tab).click();
    expect([tab, naked.exec((await page.locator('main').innerText()) ?? '')?.[0]]).toEqual([
      tab,
      undefined,
    ]);
  }
  await page.goto('/');
  await expect(button(page, 'Open money').first()).toBeVisible();
  for (const tile of await page.locator('.widget').filter({ hasText: 'Money' }).all())
    expect(naked.exec(await tile.innerText())?.[0]).toBeUndefined();
});
test('a part that is turned off leaves nothing behind', async ({ page }) => {
  await start(page);
  await button(page, 'Module options').click();
  await page.getByRole('switch', { name: /Bills/ }).click();
  await page.keyboard.press('Escape');
  await expect(button(page, 'Bills')).toHaveCount(0);
  await expect(page.getByText('Climbing hall')).toHaveCount(0);
  await expect(button(page, 'Budgets')).toBeVisible();
});
for (const { width, height, theme } of screens)
  test(`money is sound at ${width} ${theme}`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await start(page, theme);
    await expect(page.locator('.balance')).toBeVisible();
    const look = async (name: string) => {
      await sound(page);
      if (process.env.SHOTS)
        await page.screenshot({
          path: `${process.env.SHOTS}/${width}-${theme}-${name}.png`,
          fullPage: true,
        });
    };
    for (const tab of ['Overview', 'Activity', 'Wallets', 'Budgets', 'Bills']) {
      await button(page, tab).click();
      await look(tab);
    }
    // One question at a time reaches past this month.
    await button(page, 'Overview').click();
    const longer = page.getByRole('region', { name: 'The longer view' });
    for (const lens of ['Net worth', 'In and out', 'Months of cover']) {
      await button(page, lens).click();
      await expect(longer.getByRole('figure')).toHaveCount(1);
      await look(`longer-${lens.replaceAll(' ', '-')}`);
    }
    await button(page, 'Wallets').click();
    await button(page, 'Check now').click();
    await expect(page.getByText(/add up|match/i).first()).toBeVisible();
    await look('books');
    await button(page, 'New entry').click();
    await expect(page.getByRole('dialog', { name: 'New entry' })).toBeVisible();
    await look('expense');
    await page.getByRole('dialog').getByRole('button', { name: 'Transfer' }).click();
    await look('entry');
    await page.keyboard.press('Escape');
    for (const id of ['food', 'rent', 'loan', 'refund']) {
      await page.goto(`/p/money/item/${id}`);
      await expect(page.getByRole('dialog')).toBeVisible();
      await look(`record-${id}`);
    }
    expect(errors).toEqual([]);
  });

for (const { width, height, theme } of screens)
  test(`settling up is sound at ${width} ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    await offlineRates(page);
    await settle(page, company(), theme);
    await page.goto('/p/money');
    await button(page, /Switch space/).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /Garden/ })
      .click();
    await button(page, 'Splits').click();
    await expect(button(page, /Mark paid/)).toHaveCount(2);
    await sound(page);
    if (process.env.SHOTS)
      await page.screenshot({
        path: `${process.env.SHOTS}/${width}-${theme}-Splits.png`,
        fullPage: true,
      });
  });
