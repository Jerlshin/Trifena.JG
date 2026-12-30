import { createMoney, formatMoney, formatMoneyCompact } from '@shared/money/minorUnits';

const locale = () => (typeof navigator === 'undefined' ? 'en-US' : navigator.language || 'en-US');
/** Formats integer minor units in the reader's own locale. */
export function cash(minorUnits: number, currency: string) {
  return formatMoney(createMoney(minorUnits, currency), locale());
}
export function cashShort(minorUnits: number, currency: string) {
  return formatMoneyCompact(createMoney(Math.round(minorUnits), currency), locale());
}
