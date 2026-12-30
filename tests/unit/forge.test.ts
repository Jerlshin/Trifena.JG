import {
  amount,
  gather,
  gatherByDay,
  keyed,
  labelOf,
  measured,
  settled,
  shown,
  type Values,
  written,
} from '@core/forge/values';
import type { CustomField } from '@shared/schemas/base';
import { describe, expect, it } from 'vitest';

const field = (kind: CustomField['kind'], more: Partial<CustomField> = {}): CustomField => ({
  key: 'f',
  label: 'Field',
  kind,
  ...more,
});

describe('Forge values', () => {
  it('keeps money in whole minor units of its own currency and never adds it up as decimals', () => {
    const cost = field('currency', { unit: 'EUR' });
    expect(amount(cost, '12.35', 'USD')).toMatchObject({ minorUnits: 1235, currency: 'EUR' });
    expect(amount(field('currency', { unit: 'JPY' }), '1200', 'EUR')?.minorUnits).toBe(1200);
    expect(amount(field('currency', { unit: 'KWD' }), '1.234', 'EUR')?.minorUnits).toBe(1234);
    expect(amount(cost, 'about ten', 'EUR')).toBeNull();
    expect(shown(cost, '3.5', 'USD')).toMatch(/€\s?3\.50|3\.50\s?€/);
    const count = field('number', { key: 'shots' });
    expect(measured({ primaryMetricField: 'f', fields: [cost, count] })).toBe(count);
    expect(measured({ fields: [cost] })).toBeUndefined();
  });
  it('reads an entry from before currencies in the units its label promised', () => {
    const old = field('currency', { label: 'Price (minor units)' });
    expect(amount(old, 350, 'EUR')).toMatchObject({ minorUnits: 350, currency: 'EUR' });
    expect(labelOf(old)).toBe('Price');
    expect(written(old, 350, 'EUR')).toBe('3.50');
    expect(written(old, '4.', 'EUR')).toBe('4.');
  });
  it('stores an amount one way, however it was typed', () => {
    const cost = field('currency', { unit: 'EUR' });
    expect(settled(cost, '12,50', 'USD')).toBe('12.50');
    expect(settled(cost, '1.250', 'USD')).toBe('1250.00');
    expect(settled(cost, '12.50 + 4', 'USD')).toBe('16.50');
    expect(settled(cost, 'about ten', 'USD')).toBeNull();
  });
  it('averages a rating, sums a count and never invents a zero', () => {
    expect(gather(field('scale'), [4, 5, 3])).toBe(4);
    expect(gather(field('number'), [4, 5, 3])).toBe(12);
    expect(gather(field('number'), [18.25, '0.5'])).toBe(18.75);
    expect(gather(field('number'), [undefined, ''])).toBeNull();
    expect(shown(field('number'), undefined, 'EUR')).toBeNull();
    expect(shown(field('number'), '', 'EUR')).toBeNull();
    expect(shown(field('boolean'), false, 'EUR')).toBe('No');
  });
  it('keeps each day apart and leaves out days without an answer', () => {
    const row = (date: string, value?: number) => ({
      payload: { date, values: (value === undefined ? {} : { f: value }) as Values },
      createdAt: `${date}T08:00:00.000Z`,
    });
    const days = gatherByDay(field('number'), [
      row('2026-06-01', 2),
      row('2026-06-01', 3),
      row('2026-06-02'),
    ]);
    expect([...days]).toEqual([['2026-06-01', 5]]);
  });
  it('gives two fields with one name their own keys', () => {
    const keys = keyed([
      field('text', { label: 'Notes' }),
      field('text', { label: 'Notes' }),
      field('text', { label: '3rd shot' }),
      field('text', { label: '✿' }),
    ]).map((f) => f.key);
    expect(new Set(keys).size).toBe(4);
    for (const key of keys) expect(key).toMatch(/^[a-z][a-z0-9_]{0,23}$/);
  });
});
