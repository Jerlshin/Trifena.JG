import { cashShort, cash as exact } from '@core/ui/cash';
import { createMoney, formatMinorToPlainDecimal } from '@shared/money/minorUnits';
import { useSyncExternalStore } from 'react';

const store = 'trifena.money.hidden';
const dots = '••••';
let hidden = false;
try {
  hidden = localStorage.getItem(store) === '1';
} catch {
  // Without storage the choice holds until the app closes.
}
const listeners = new Set<() => void>();
const follow = (tell: () => void) => {
  listeners.add(tell);
  return () => listeners.delete(tell);
};
/** Whether amounts are covered on this device, for someone looking over a shoulder. */
export const covered = () => hidden;
export function hideAmounts(next: boolean) {
  hidden = next;
  try {
    localStorage.setItem(store, next ? '1' : '');
  } catch {
    // See above.
  }
  for (const tell of [...listeners]) tell();
}
/** Every view that shows an amount calls this, so all of them change together. */
export const useCovered = () => useSyncExternalStore(follow, covered);

/** An amount for the screen, or dots of one length, so not even its size shows. */
export const cash = (minorUnits: number, currency: string) =>
  hidden ? dots : exact(minorUnits, currency);
export const short = (minorUnits: number, currency: string) =>
  hidden ? '' : cashShort(minorUnits, currency);
/** In whole units, for "about €310". */
export function about(minorUnits: number, currency: string) {
  if (hidden) return dots;
  const locale = typeof navigator === 'undefined' ? 'en-GB' : navigator.language || 'en-GB';
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
    // An exact decimal string keeps every digit. Older engines coerce it to the same number.
  }).format(formatMinorToPlainDecimal(createMoney(minorUnits, currency)) as unknown as number);
}
export const percent = (part: number, whole: number) =>
  hidden || whole <= 0 ? '' : `${Math.round((part * 100) / whole)}%`;
