import { z } from 'zod';
import {
  createMoney,
  getCurrencyExponent,
  ISO_4217_CURRENCIES,
  type MoneyAmount,
} from './minorUnits.js';

/**
 * Exchange rates as integers.
 *
 * A micro-rate is "units per one unit, times 1,000,000". Weak-to-strong pairs (IDR to EUR is about
 * 0.00005) keep only two digits at that scale, so a snapshot stores whichever direction is >= 1
 * and records that it is inverted. Conversion stays exact BigInt arithmetic either way.
 */
export const FX_BASE = 'EUR';
const MICROS = 1_000_000;

export interface FxSnapshot {
  fxRateMicros: number;
  inverted: boolean;
  fxDate: string;
  fxSource: string;
}
export interface FxTable {
  /** UTC day this table was cached under. */
  date: string;
  /** Publication day reported by the source. */
  asOf: string;
  source: string;
  /** Units of each currency per 1 EUR, in micros. */
  rates: Record<string, number>;
}

/** Integer division that rounds halves away from zero. */
function half(numerator: bigint, denominator: bigint) {
  return (numerator + denominator / 2n) / denominator;
}
export function sameCurrency(day: string): FxSnapshot {
  return { fxRateMicros: MICROS, inverted: false, fxDate: day, fxSource: 'identity' };
}
export function snapshotRate(table: FxTable, from: string, to: string): FxSnapshot | null {
  if (from === to) return sameCurrency(table.asOf);
  const a = table.rates[from];
  const b = table.rates[to];
  if (!a || !b) return null;
  const inverted = b < a;
  const [top, bottom] = inverted ? [a, b] : [b, a];
  return {
    fxRateMicros: Number(half(BigInt(top) * BigInt(MICROS), BigInt(bottom))),
    inverted,
    fxDate: table.asOf,
    fxSource: table.source,
  };
}
/** A rate typed by a person, for example "1 EUR = 19694.42 IDR". */
export function manualRate(text: string, inverted: boolean, day: string): FxSnapshot | null {
  const match = /^(\d{1,9})(?:[.,](\d{1,6}))?$/.exec(text.trim());
  if (!match) return null;
  const fxRateMicros = Number(`${match[1]}${(match[2] ?? '').padEnd(6, '0')}`);
  return fxRateMicros > 0 ? { fxRateMicros, inverted, fxDate: day, fxSource: 'manual' } : null;
}
/** The rate a statement actually used, worked out from both amounts. */
export function impliedRate(from: MoneyAmount, to: MoneyAmount, day: string): FxSnapshot | null {
  const a = BigInt(Math.abs(from.minorUnits)) * 10n ** BigInt(to.exponent);
  const b = BigInt(Math.abs(to.minorUnits)) * 10n ** BigInt(from.exponent);
  if (!a || !b) return null;
  const inverted = b < a;
  const [top, bottom] = inverted ? [a, b] : [b, a];
  const fxRateMicros = Number(half(top * BigInt(MICROS), bottom));
  return { fxRateMicros, inverted, fxDate: day, fxSource: 'statement' };
}
export function applyFx(amount: MoneyAmount, to: string, snap: FxSnapshot): MoneyAmount {
  if (!Number.isSafeInteger(snap.fxRateMicros) || snap.fxRateMicros <= 0)
    throw new RangeError('Exchange rate must be a positive integer');
  let numerator =
    BigInt(Math.abs(amount.minorUnits)) * BigInt(snap.inverted ? MICROS : snap.fxRateMicros);
  let denominator = BigInt(snap.inverted ? snap.fxRateMicros : MICROS);
  numerator *= 10n ** BigInt(getCurrencyExponent(to));
  denominator *= 10n ** BigInt(amount.exponent);
  const value = Number(half(numerator, denominator));
  if (!Number.isSafeInteger(value)) throw new RangeError('Converted amount is out of range');
  return createMoney(value === 0 ? 0 : amount.minorUnits < 0 ? -value : value, to);
}
export function describeRate(snap: FxSnapshot, from: string, to: string) {
  const digits = String(snap.fxRateMicros).padStart(7, '0');
  const fraction = digits.slice(-6).replace(/0+$/, '');
  const rate = `${digits.slice(0, -6)}${fraction ? `.${fraction}` : ''}`;
  return snap.inverted ? `1 ${to} = ${rate} ${from}` : `1 ${from} = ${rate} ${to}`;
}

const codes = Object.keys(ISO_4217_CURRENCIES);
function table(date: string, asOf: string, source: string, read: (code: string) => unknown) {
  const rates: Record<string, number> = {};
  for (const code of codes) {
    const value = code === FX_BASE ? 1 : read(code);
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0)
      throw new RangeError(`Missing rate for ${code}`);
    rates[code] = Math.max(1, Math.round(value * MICROS));
  }
  return { date, asOf, source, rates } satisfies FxTable;
}
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export function readFrankfurter(raw: unknown, date: string): FxTable {
  const rows = z
    .array(z.object({ date: day, base: z.literal(FX_BASE), quote: z.string(), rate: z.number() }))
    .min(codes.length - 1)
    .parse(raw);
  const byCode = new Map(rows.map((r) => [r.quote, r]));
  const asOf =
    codes
      .map((code) => byCode.get(code)?.date ?? '')
      .sort()
      .at(-1) ?? '';
  return table(date, asOf, 'frankfurter', (code) => byCode.get(code)?.rate);
}
export function readCurrencyApi(raw: unknown, date: string): FxTable {
  const body = z.object({ date: day, eur: z.record(z.number()) }).parse(raw);
  return table(date, body.date, 'currency-api', (code) => body.eur[code.toLowerCase()]);
}
export const FxTableSchema = z.object({
  date: day,
  asOf: day,
  source: z.string().max(40),
  rates: z
    .record(z.number().int().positive())
    .refine((r) => codes.every((c) => c in r) && r[FX_BASE] === MICROS),
});
/** A shared cache is writable by any signed-in person, so distrust a table that jumps. */
export function plausible(next: FxTable, known: FxTable | null) {
  if (!known) return true;
  return codes.every((code) => {
    const a = next.rates[code] ?? 0;
    const b = known.rates[code] ?? 0;
    return a * 4 >= b * 3 && a * 3 <= b * 4;
  });
}
