import { base, type Change } from '@core/data/documents';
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
import { offlineRates, settle, uid, zone } from './seed';

test.use({ timezoneId: zone, locale: 'en-GB', reducedMotion: 'reduce' });
const root = `users/${uid}`;
const today = getTodayLocalDate(zone);
const month = today.slice(0, 7);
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
  const stamp = `${add(today, -300)}T09:00:00.000Z`;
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
function months(): [string, BaseDocument][] {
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
void base;

if (process.env.SHOTS)
  for (const { width, height, theme } of screens.filter((s) => s.theme === 'light'))
    test(`look ${width}`, async ({ page }) => {
      test.setTimeout(90_000);
      await page.setViewportSize({ width, height });
      page.on('pageerror', (e) => console.log('ERR', e.message));
      await offlineRates(page);
      await settle(page, months(), theme);
      await page.goto('/p/money');
      await expect(page.locator('.balance')).toBeVisible();
      const shot = async (name: string) =>
        page.screenshot({ path: `${process.env.SHOTS}/${width}-${name}.png`, fullPage: true });
      await page.waitForTimeout(600);
      await shot('overview');
      for (const tab of ['Activity', 'Wallets', 'Budgets', 'Bills']) {
        await button(page, tab).click();
        await page.waitForTimeout(300);
        await shot(tab);
      }
      await button(page, 'New entry').click();
      await page.waitForTimeout(400);
      await shot('new');
    });
void sound;
void documents;
