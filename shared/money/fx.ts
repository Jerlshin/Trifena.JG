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
/**
 * Static sanity anchor rates (units per 1 EUR, in micros) for all 32 supported ISO-4217 currencies.
 * Used when a brand-new device has no localStorage history so a malicious first-writer cannot poison
 * non-default currencies in `/fxRates/{day}`. Wide bands (0.25x..4x, or 0.15x..6x for volatile pairs)
 * absorb years of real FX movement while blocking absurd values like JPY=1 or GBP=999999999.
 */
export const REFERENCE_EUR_RATES_MICROS: Record<string, number> = {
  EUR: 1_000_000,
  USD: 1_080_000,
  IDR: 17_500_000_000,
  INR: 92_000_000,
  GBP: 850_000,
  CHF: 950_000,
  SGD: 1_450_000,
  AUD: 1_650_000,
  CAD: 1_500_000,
  NZD: 1_800_000,
  MYR: 4_800_000,
  THB: 37_500_000,
  PHP: 62_000_000,
  AED: 3_970_000,
  SAR: 4_050_000,
  SEK: 11_400_000,
  NOK: 11_600_000,
  DKK: 7_460_000,
  PLN: 4_300_000,
  BRL: 6_100_000,
  MXN: 21_500_000,
  ZAR: 19_800_000,
  JPY: 165_000_000,
  KRW: 1_500_000_000,
  VND: 27_500_000_000,
  CLP: 1_020_000_000,
  ISK: 150_000_000,
  KWD: 332_000,
  BHD: 407_000,
  OMR: 416_000,
  JOD: 766_000,
  TND: 3_400_000,
};

/** Checks every supported currency against wide reference bands even on a brand-new device. */
export function withinReferenceBands(next: FxTable): boolean {
  return codes.every((code) => {
    const val = next.rates[code] ?? 0;
    const ref = REFERENCE_EUR_RATES_MICROS[code];
    if (!ref || val <= 0) return false;
    if (code === FX_BASE) return val === MICROS;
    return val * 5 >= ref && val <= ref * 5;
  });
}

/** A shared cache is writable by any signed-in person, so distrust a table that jumps or fails bands. */
export function plausible(next: FxTable, known: FxTable | null) {
  if (!withinReferenceBands(next)) return false;
  if (!known) return true;
  return codes.every((code) => {
    const a = next.rates[code] ?? 0;
    const b = known.rates[code] ?? 0;
    return a * 4 >= b * 3 && a * 3 <= b * 4;
  });
}
