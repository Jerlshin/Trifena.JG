import type { LocalDateString as Day } from '@shared/dates/localDate';
import { isValidLocalDate } from '@shared/dates/localDate';
import {
  createMoney,
  formatMinorToPlainDecimal,
  formatMoney,
  ISO_4217_CURRENCIES,
  type MoneyAmount,
  parseAmountInput,
  parseMajorToMinor,
} from '@shared/money/minorUnits';
import type { CustomField, CustomModuleDefinition } from '@shared/schemas/base';

export type Value = string | number | boolean;
export type Values = Record<string, Value>;

/** Which currency an amount field is written in. Older definitions carry none and follow the profile. */
export const currencyOf = (field: CustomField, fallback: string) =>
  field.unit && field.unit in ISO_4217_CURRENCIES ? field.unit : fallback;
/**
 * Amounts are saved as the plain decimal the person typed and become whole minor units here, so no
 * floating-point sum ever happens. A bare number is an entry from before that, in the units its
 * label promised.
 */
export function amount(field: CustomField, value: Value | undefined, fallback: string) {
  if (value === undefined || typeof value === 'boolean' || value === '') return null;
  const currency = currencyOf(field, fallback);
  try {
    if (typeof value === 'number' && field.label.includes('minor units'))
      return createMoney(value, currency);
    return parseMajorToMinor(String(value), currency);
  } catch {
    return null;
  }
}
/** An amount as it reads in a form, whichever way it was stored. */
export function written(field: CustomField, value: Value | undefined, fallback: string) {
  const money = typeof value === 'number' ? amount(field, value, fallback) : null;
  return money ? formatMinorToPlainDecimal(money) : String(value ?? '');
}
/** What someone typed, as the one form amounts are stored in. Nothing if it is not an amount. */
export function settled(field: CustomField, text: string, fallback: string) {
  try {
    return formatMinorToPlainDecimal(parseAmountInput(text, currencyOf(field, fallback)));
  } catch {
    return null;
  }
}
export const labelOf = (field: CustomField) => field.label.replace(/ \((minor units|1-5)\)$/, '');
/** What a field says in a sentence or a cell. Nothing entered reads as nothing, never as zero. */
export function shown(field: CustomField, value: Value | undefined, currency: string) {
  if (value === undefined || value === '') return null;
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (field.kind === 'currency') {
    const money: MoneyAmount | null = amount(field, value, currency);
    return money ? formatMoney(money) : String(value);
  }
  if (field.kind === 'scale') return `${value} of 5`;
  return field.unit ? `${value} ${field.unit}` : String(value);
}
const counts = (f: CustomField) => f.kind === 'number' || f.kind === 'scale';
/** The one number a module is followed by, if it has any. Money is shown entry by entry instead. */
export const measured = (def: Pick<CustomModuleDefinition, 'fields' | 'primaryMetricField'>) =>
  def.fields.find((f) => f.key === def.primaryMetricField && counts(f)) ?? def.fields.find(counts);
/** Ratings are averaged. Quantities add up. */
export function gather(field: CustomField, values: (Value | undefined)[]) {
  const numbers = values
    .filter((v) => v !== undefined && v !== '' && typeof v !== 'boolean')
    .map(Number)
    .filter(Number.isFinite);
  if (!numbers.length) return null;
  const total = numbers.reduce((a, b) => a + b, 0);
  return Math.round((field.kind === 'scale' ? total / numbers.length : total) * 100) / 100;
}
export function gatherByDay(
  field: CustomField,
  rows: { payload: { date?: string; values?: Values }; createdAt: string }[],
) {
  const days = new Map<Day, (Value | undefined)[]>();
  for (const row of rows) {
    const day = row.payload.date || row.createdAt.slice(0, 10);
    if (isValidLocalDate(day))
      days.set(day, [...(days.get(day) ?? []), row.payload.values?.[field.key]]);
  }
  return new Map(
    [...days].flatMap(([day, list]) => {
      const value = gather(field, list);
      return value === null ? [] : [[day, value] as const];
    }),
  );
}
/** Keys must be unique, or two fields with one name would overwrite each other in every entry. */
export function keyed(fields: CustomField[]): CustomField[] {
  const used = new Set<string>();
  return fields.map((field, i) => {
    const plain =
      field.label
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .replace(/^(?=\d)/, 'f_')
        .slice(0, 20) || `field_${i + 1}`;
    let key = plain;
    for (let n = 2; used.has(key); n++) key = `${plain}_${n}`;
    used.add(key);
    return { ...field, key };
  });
}
