import { MemoryDocuments } from '@adapters/memory/documents';
import { change, collect } from '@core/data/documents';
import { makeItem } from '@core/data/items';
import { createDefaultPluginRegistry } from '@core/plugins/catalog';
import type { SpaceContext } from '@core/plugins/types';
import { entriesOf, type MonthDoc } from '@plugins/money/engine';
import * as rates from '@plugins/money/rates';
import { UserPreferencesSchema } from '@shared/schemas/base';
import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
async function capture() {
  const repo = new MemoryDocuments();
  const ctx: SpaceContext = {
    repo,
    spaceType: 'personal',
    spaceId: 'a',
    viewerUid: 'a',
    effectiveScope: 'full_edit',
    readOnly: false,
    currency: 'USD',
    timezone: 'Asia/Kolkata',
  };
  await repo.write([
    change(
      'users/a/modules/money/items',
      makeItem('a', {
        kind: 'wallet',
        title: 'Wallet',
        currency: 'USD',
        archived: false,
        type: 'Cash',
      }),
    ),
  ]);
  const post = (await createDefaultPluginRegistry().getById('money')?.omnibox?.())?.commit;
  if (!post) throw new Error('Missing Money capture');
  return {
    ctx,
    post,
    read: async () => entriesOf(await collect<MonthDoc>(repo, 'users/a/ledgerMonths')),
  };
}
it('quick capture posts on the local day without fetching rates for a domestic expense', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-31T19:00:00Z'));
  const load = vi.spyOn(rates, 'loadRates').mockResolvedValue(null);
  const { ctx, post, read } = await capture();
  await post(ctx, { currency: 'USD', minorUnits: 1234 });
  expect(await read()).toMatchObject([
    { day: '2027-01-01', amount: -1234, homeAmount: -1234, tz: 'Asia/Kolkata' },
  ]);
  expect(load).not.toHaveBeenCalled();
});
it('a missing rate on either currency leg never silently becomes parity', async () => {
  vi.spyOn(rates, 'loadRates').mockResolvedValue(null);
  const { ctx, post, read } = await capture();
  const refused = { ok: false, why: expect.stringContaining('exchange rate') };
  expect(await post(ctx, { currency: 'EUR', minorUnits: 1200 })).toEqual(refused);
  expect(await post({ ...ctx, currency: 'INR' }, { currency: 'USD', minorUnits: 1200 })).toEqual(
    refused,
  );
  expect(await read()).toEqual([]);
});
it('older preferences remain valid and the new optical controls have bounded values', () => {
  const prefs = UserPreferencesSchema.pick({
    glass: true,
    immersion: true,
    leftHand: true,
    horizonPinned: true,
  });
  expect(prefs.parse({})).toEqual({});
  const choices = { glass: 'light', immersion: 0, leftHand: true, horizonPinned: false };
  expect(prefs.parse(choices)).toEqual(choices);
  for (const immersion of [-1, 0.5, 101])
    expect(prefs.safeParse({ immersion }).success).toBe(false);
});

it('never posts personal quick expenses in a circle or a shared profile', async () => {
  const { ctx, post, read } = await capture();
  for (const other of [
    { ...ctx, spaceType: 'circle' as const },
    { ...ctx, spaceId: 'other' },
    { ...ctx, readOnly: true },
  ]) {
    expect(await post(other, { currency: 'USD', minorUnits: 1000 })).toEqual({
      ok: false,
      why: expect.stringContaining('own ledger'),
    });
  }
  expect(await read()).toEqual([]);
});
