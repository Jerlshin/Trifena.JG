import { allocateSplit, createMoney } from './money/minorUnits.js';

/** A person's own middle range. `n` says how many values stand behind it. */
export interface Usual {
  low: number;
  mid: number;
  high: number;
  n: number;
}

const inOrder = (values: readonly number[]) => values.filter(Number.isFinite).sort((a, b) => a - b);

/**
 * The value below which a share `q` of the values lies, drawn evenly between neighbours (the way
 * spreadsheets do it). The values must be sorted. Null when there are none.
 */
export function quantile(sorted: readonly number[], q: number): number | null {
  const at = Math.min(1, Math.max(0, q)) * (sorted.length - 1);
  const low = sorted[Math.floor(at)];
  const high = sorted[Math.ceil(at)];
  if (low === undefined || high === undefined) return null;
  return low + (high - low) * (at - Math.floor(at));
}

export function median(values: readonly number[]): number | null {
  return quantile(inOrder(values), 0.5);
}

/** The middle half of the values. The caller decides from `n` whether that is enough to speak of. */
export function usual(values: readonly number[]): Usual | null {
  const sorted = inOrder(values);
  const [low, mid, high] = [0.25, 0.5, 0.75].map((q) => quantile(sorted, q));
  if (low == null || mid == null || high == null) return null;
  return { low, mid, high, n: sorted.length };
}

export function mean(values: readonly number[]): number | null {
  const known = values.filter(Number.isFinite);
  return known.length ? known.reduce((sum, v) => sum + v, 0) / known.length : null;
}

/**
 * Splits a whole number by weights so that the parts add up to it exactly. The largest remainders
 * get what is left over, earlier ones first. Without any weight there is nothing to share by, and
 * every part is 0.
 */
export function apportion(total: number, weights: readonly number[]): number[] {
  if (weights.every((w) => w === 0)) return weights.map(() => 0);
  // The ledger already has this sum. The currency only carries the number.
  return allocateSplit(createMoney(total, 'EUR'), weights).map((share) => share.minorUnits);
}
