import { MemoryDocuments } from '@adapters/memory/documents';
import { type Change, change } from '@core/data/documents';
import { type Item, makeItem } from '@core/data/item';
import { useShellStore } from '@core/state/shellStore';
import { Compose } from '@plugins/money/Compose';
import {
  type Balances,
  type Bill,
  type Entry,
  entriesOf,
  type MonthDoc,
  type Posted,
  posting,
  type Record_,
  standing,
} from '@plugins/money/engine';
import { hideAmounts } from '@plugins/money/figures';
import MoneyPage from '@plugins/money/Money';
import * as rates from '@plugins/money/rates';
import { type Money, useMoney } from '@plugins/money/useMoney';
import { Cashflow, Plans } from '@plugins/money/Widgets';
import { leftSource, leftWords, ordinal, paceWords, theDay } from '@plugins/money/words';
import type { LocalDateString as Day } from '@shared/dates/localDate';
import { sameCurrency } from '@shared/money/fx';
import { createMoney } from '@shared/money/minorUnits';
import type { WidgetSize } from '@shared/schemas/base';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { device, settle } from './mount';

const root = 'users/me';
const items = `${root}/modules/money/items`;
/** Refuses an entry that is there already, as the deployed rules do. */
class Rules extends MemoryDocuments {
  override async write(changes: Change[]) {
    for (const { path } of changes)
      if (/\/transactions\//.test(path) && (await this.read(path)))
        throw Error('permission-denied');
    await super.write(changes);
  }
}
let server: Rules;
const open: { close: () => Promise<unknown> }[] = [];
const entry = (day: Day, amount: number, patch: Partial<Entry> = {}): Entry => ({
  kind: amount < 0 ? 'expense' : 'income',
  day,
  tz: 'Europe/Berlin',
  at: `${day}T09:00:00.000Z`,
  by: 'me',
  title: 'Market',
  category: 'Groceries',
  wallet: 'bank',
  amount,
  currency: 'EUR',
  home: 'EUR',
  homeAmount: amount,
  fx: sameCurrency(day),
  ...patch,
});
const rent: Bill = {
  kind: 'bill',
  title: 'Rent',
  category: 'Home',
  currency: 'EUR',
  amount: 72_000,
  wallet: 'bank',
  every: 'Monthly',
  due: '2026-12-31',
  anchor: 31,
  active: true,
};
const keep = (id: string, payload: Record_) =>
  server.write([change(items, { ...makeItem('me', payload), id })]);
const ledger = async () => {
  const months = await server.page<MonthDoc>(`${root}/ledgerMonths`);
  const marks = (await server.read<Balances>(`${root}/ledgerBalances/current`))?.marks ?? {};
  return { live: standing(entriesOf(months)), all: entriesOf(months), marks };
};
/** A device that shows nothing but hands over the model a screen would work with. */
async function desk(reach: Parameters<typeof useMoney>[0] = 'page', settings: object = {}) {
  const here = await device(server, { settings: { money: { ...settings } } });
  open.push(here);
  let model: Money | undefined;
  const Probe = () => {
    model = useMoney(reach);
    return null;
  };
  await here.show(<Probe />);
  return {
    ...here,
    get model() {
      if (!model) throw Error('nothing mounted');
      return model;
    },
  };
}

beforeEach(async () => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-18T09:30:00.000Z'));
  vi.spyOn(rates, 'loadRates').mockResolvedValue(null);
  server = new Rules();
  await keep('bank', {
    kind: 'wallet',
    title: 'Everyday',
    type: 'Bank',
    currency: 'EUR',
    archived: false,
  });
  await keep('rent', rent);
  await keep('food', {
    kind: 'budget',
    title: 'Groceries',
    category: 'Groceries',
    currency: 'EUR',
    limit: 32_000,
  });
  await server.write(
    posting(root, 'o_bank', entry('2026-12-01', 100_000, { kind: 'opening', category: '' })),
  );
  await server.write(posting(root, 'market', entry('2026-12-11', -4000)));
});
afterEach(async () => {
  cleanup();
  hideAmounts(false);
  for (const each of open.splice(0)) await each.close();
  vi.useRealTimers();
  vi.restoreAllMocks();
});
const find = (model: Money, id: string) => model.entries.find((e) => e.id === id) as Posted;

describe('a ledger on two devices', () => {
  it('lets one correction win when two devices correct the same entry', async () => {
    const [phone, laptop] = [await desk(), await desk()];
    act(() => void phone.model.correct(find(phone.model, 'market'), entry('2026-12-11', -4500)));
    act(() => void laptop.model.correct(find(laptop.model, 'market'), entry('2026-12-11', -9000)));
    await settle(80);
    const { live, all, marks } = await ledger();
    expect(live.filter((e) => e.kind === 'expense').map((e) => e.amount)).toEqual([-4500]);
    expect(all.map((e) => e.id).sort()).toEqual(['c_market', 'market', 'o_bank', 'r_market']);
    expect(marks.bank).toBe(95_500);
  });
  it('keeps what both spent at the same moment', async () => {
    const [phone, laptop] = [await desk(), await desk()];
    act(() => void phone.model.commit('one', entry('2026-12-18', -1000)));
    act(() => void laptop.model.commit('two', entry('2026-12-18', -2000)));
    await settle(80);
    expect((await ledger()).marks.bank).toBe(93_000);
  });
});

describe('a bill', () => {
  it('is paid once from two devices, and undoing makes it due again', async () => {
    const phone = await desk();
    const payment = entry('2026-12-18', -72_000, { title: 'Rent', category: 'Home' });
    const paid = () => {
      const bill = phone.model.bills[0];
      if (!bill) throw Error('no bill');
      return phone.model.settle(bill, payment);
    };
    let id: string | undefined;
    act(() => {
      id = paid();
    });
    await settle(60);
    expect(id).toBe('b_rent_2026-12-31');
    // The 31st is remembered, also through February.
    expect(phone.model.bills[0]?.payload).toMatchObject({ due: '2027-01-31', paid: '2026-12-31' });
    expect(phone.model.balances.bank).toBe(24_000);
    act(() => phone.model.undo(find(phone.model, id as string)));
    await settle(60);
    expect(phone.model.bills[0]?.payload.due).toBe('2026-12-31');
    expect((await ledger()).marks.bank).toBe(96_000);
    act(() => {
      id = paid();
    });
    expect(id).toBe('b_rent_2026-12-31_2');
  });
});

describe('the first wallet', () => {
  it('is one commit with what is in it, and says when it cannot be', async () => {
    const phone = await desk();
    let problem: string | undefined;
    const open = (currency: string, minorUnits: number) =>
      act(() => {
        problem = phone.model.openWallet(
          { kind: 'wallet', title: 'Trip', type: 'Cash', currency, archived: false },
          createMoney(minorUnits, currency),
        );
      });
    open('IDR', 5_000_000);
    expect(problem).toMatch(/No exchange rate/);
    await settle(60);
    expect((await server.page(items)).length).toBe(3);
    open('EUR', 5000);
    expect(problem).toBeUndefined();
    await settle(60);
    const made = (await server.page<Item<Record_>>(items)).find((i) => i.payload.title === 'Trip');
    expect((await ledger()).all.map((e) => e.id)).toContain(`o_${made?.id}`);
  });
});

describe('the form for one entry', () => {
  it('needs an amount and nothing else, stores where it says and can be taken back', async () => {
    const here = await device(server);
    open.push(here);
    const done = vi.fn();
    const Form = () => <Compose model={useMoney('page')} done={done} />;
    await here.show(<Form />);
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '12,50' } });
    // It is a Friday morning again, so the wallet and the category of last Friday stand ready.
    expect(screen.getByRole('button', { name: /Everyday/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Groceries/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save expense' }));
    expect(done).toHaveBeenCalledOnce();
    await settle(60);
    const saved = (await ledger()).live[0];
    expect(saved).toMatchObject({ amount: -1250, wallet: 'bank', category: 'Groceries' });
    const toast = useShellStore.getState().toasts.at(-1);
    expect(toast?.message).toBe('Groceries · €12.50 · Everyday');
    act(() => toast?.onUndo?.());
    await settle(60);
    expect((await ledger()).marks.bank).toBe(96_000);
  });
});

describe('money on a dashboard', () => {
  const sizes: WidgetSize[] = ['1x1', '2x1', '2x2', '4x1', '4x2'];
  const text = async (Widget: typeof Cashflow, size: WidgetSize, settings: object = {}) => {
    const here = await device(server, { route: '/', settings: { money: { ...settings } } });
    open.push(here);
    const { container } = await here.show(<Widget size={size} />);
    await settle();
    return container.textContent ?? '';
  };
  it.each(sizes)('shows amounts at %s, and dots once they are hidden', async (size) => {
    for (const Widget of [Cashflow, Plans]) {
      expect(await text(Widget, size)).toMatch(/€/);
      cleanup();
      hideAmounts(true);
      const covered = await text(Widget, size);
      expect(covered).not.toMatch(/€|\d[.,]\d/);
      cleanup();
      hideAmounts(false);
    }
  });
  it('says what is left, with the bill taken off', async () => {
    // 960.00 in the bank and 720.00 of rent before the end of the month.
    expect(await text(Cashflow, '1x1')).toContain('€240.00');
  });
  it('leaves out what is turned off', async () => {
    const off = (...keys: string[]) => ({
      features: Object.fromEntries(keys.map((k) => [k, false])),
    });
    expect(await text(Plans, '2x2', off('bills'))).not.toContain('Rent');
    cleanup();
    expect(await text(Plans, '2x2', off('budgets'))).not.toContain('Groceries');
    cleanup();
    expect(await text(Cashflow, '1x1', off('runway'))).toContain('Spent in December');
    cleanup();
    expect(await text(Cashflow, '4x2', off('runway'))).not.toContain('Ahead');
    cleanup();
    // Without its bills a forecast would promise too much, so none is made.
    expect(await text(Cashflow, '4x2', off('bills'))).not.toMatch(/Ahead|Rent/);
  });
  it('leaves out turned off parts of the page as well', async () => {
    const page = async (features: object) => {
      const here = await device(server, { settings: { money: { features } } });
      open.push(here);
      const { container } = await here.show(<MoneyPage />);
      await settle(60);
      return container;
    };
    const all = await page({});
    for (const words of ['Bills', 'Budgets', 'The next 90 days', 'Months of cover', 'Left until'])
      expect(all.textContent).toContain(words);
    cleanup();
    const none = await page({ bills: false, budgets: false, runway: false, cover: false });
    for (const words of ['Bills', 'Budgets', 'The next 90 days', 'Months of cover', 'Left until'])
      expect(none.textContent).not.toContain(words);
  });
});

describe('what the figures say', () => {
  const left = {
    left: 24_000,
    until: '2026-12-31' as Day,
    days: 14,
    perDay: 1714,
    liquid: 96_000,
    keep: 0,
    due: 72_000,
    bills: [{}],
    missing: [],
  } as unknown as Parameters<typeof leftWords>[0];
  it('says how long money has to last, and what is short without blame', () => {
    expect(leftWords(left, 'EUR', '2026-12-18')).toBe('14 days to go, about €17.14 a day');
    expect(leftWords({ ...left, left: -500 }, 'EUR', '2026-12-18')).toBe(
      '€5.00 short before the month ends',
    );
    expect(leftSource(left, 'EUR')).toBe('€960.00 in bank and cash, minus €720.00 for 1 bill.');
  });
  it('names near days by number and others in full', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 31].map(ordinal).join(' ')).toBe(
      '1st 2nd 3rd 4th 11th 12th 13th 21st 22nd 31st',
    );
    expect(theDay('2026-12-28', '2026-12-18')).toBe('the 28th');
    expect(theDay('2027-01-28', '2026-12-18')).toBe('28 January');
  });
  it('compares the pace only with what is known', () => {
    const pace = { now: [1000, 3000], last: null, band: null, until: 2, months: 2 };
    expect(paceWords(pace as never, '2026-12', '2026-12-02', 'EUR')).toBe(
      '€30.00 by the 2nd. What is usual shows after three whole months.',
    );
    const band = [0, { low: 2000, mid: 2500, high: 3500 }];
    expect(paceWords({ ...pace, band } as never, '2026-11', '2026-12-02', 'EUR')).toBe(
      '€30.00 in November. Usually €20 to €35.',
    );
  });
});
