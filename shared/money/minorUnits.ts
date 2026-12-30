/**
 * Currency-aware integer minor-unit arithmetic (ZERO floating-point math!).
 *
 * INVARIANT (Refinement 2 & AGENTS.md §2.3):
 * - NEVER use floating-point dollars/euros (e.g. 12.34) for calculations or storage.
 * - NEVER hardcode `/ 100`! Always look up the ISO-4217 minor-unit exponent
 *   (0, 2, or 3 decimals) and format via Intl.NumberFormat.
 * - Split allocations use deterministic largest-remainder distribution so shares
 *   ALWAYS sum identically to the parent transaction's minorUnits.
 */

export type CurrencyExponent = 0 | 2 | 3;

export interface CurrencyMeta {
  code: string;
  name: string;
  exponent: CurrencyExponent;
}

/** Explicit ISO-4217 minor-unit exponent registry covering 0-, 2-, and 3-decimal currencies. */
export const ISO_4217_CURRENCIES: Record<string, CurrencyMeta> = {
  // Primary default currencies highlighted across presets & tests
  EUR: { code: 'EUR', name: 'Euro', exponent: 2 },
  IDR: { code: 'IDR', name: 'Indonesian Rupiah', exponent: 2 },
  INR: { code: 'INR', name: 'Indian Rupee', exponent: 2 },
  USD: { code: 'USD', name: 'US Dollar', exponent: 2 },

  // Major 2-decimal currencies
  GBP: { code: 'GBP', name: 'British Pound', exponent: 2 },
  CHF: { code: 'CHF', name: 'Swiss Franc', exponent: 2 },
  SGD: { code: 'SGD', name: 'Singapore Dollar', exponent: 2 },
  AUD: { code: 'AUD', name: 'Australian Dollar', exponent: 2 },
  CAD: { code: 'CAD', name: 'Canadian Dollar', exponent: 2 },
  NZD: { code: 'NZD', name: 'New Zealand Dollar', exponent: 2 },
  MYR: { code: 'MYR', name: 'Malaysian Ringgit', exponent: 2 },
  THB: { code: 'THB', name: 'Thai Baht', exponent: 2 },
  PHP: { code: 'PHP', name: 'Philippine Peso', exponent: 2 },
  AED: { code: 'AED', name: 'UAE Dirham', exponent: 2 },
  SAR: { code: 'SAR', name: 'Saudi Riyal', exponent: 2 },
  SEK: { code: 'SEK', name: 'Swedish Krona', exponent: 2 },
  NOK: { code: 'NOK', name: 'Norwegian Krone', exponent: 2 },
  DKK: { code: 'DKK', name: 'Danish Krone', exponent: 2 },
  PLN: { code: 'PLN', name: 'Polish Zloty', exponent: 2 },
  BRL: { code: 'BRL', name: 'Brazilian Real', exponent: 2 },
  MXN: { code: 'MXN', name: 'Mexican Peso', exponent: 2 },
  ZAR: { code: 'ZAR', name: 'South African Rand', exponent: 2 },

  // 0-decimal ISO-4217 currencies
  JPY: { code: 'JPY', name: 'Japanese Yen', exponent: 0 },
  KRW: { code: 'KRW', name: 'South Korean Won', exponent: 0 },
  VND: { code: 'VND', name: 'Vietnamese Dong', exponent: 0 },
  CLP: { code: 'CLP', name: 'Chilean Peso', exponent: 0 },
  ISK: { code: 'ISK', name: 'Icelandic Króna', exponent: 0 },

  // 3-decimal ISO-4217 currencies
  KWD: { code: 'KWD', name: 'Kuwaiti Dinar', exponent: 3 },
  BHD: { code: 'BHD', name: 'Bahraini Dinar', exponent: 3 },
  OMR: { code: 'OMR', name: 'Omani Rial', exponent: 3 },
  JOD: { code: 'JOD', name: 'Jordanian Dinar', exponent: 3 },
  TND: { code: 'TND', name: 'Tunisian Dinar', exponent: 3 },
};

export const PRIMARY_DEFAULT_CURRENCIES = ['EUR', 'IDR', 'INR', 'USD'] as const;

export interface MoneyAmount {
  minorUnits: number;
  currency: string;
  exponent: CurrencyExponent;
}

export function getCurrencyMeta(currencyCode: string): CurrencyMeta {
  const normalized = currencyCode.trim().toUpperCase();
  const meta = ISO_4217_CURRENCIES[normalized];
  if (!meta) {
    throw new RangeError(`Unsupported ISO-4217 currency code: "${currencyCode}"`);
  }
  return meta;
}

export function getCurrencyExponent(currencyCode: string): CurrencyExponent {
  return getCurrencyMeta(currencyCode).exponent;
}

export function createMoney(minorUnits: number, currencyCode: string): MoneyAmount {
  if (!Number.isSafeInteger(minorUnits)) {
    throw new RangeError(`minorUnits must be a safe integer, received: ${minorUnits}`);
  }
  const meta = getCurrencyMeta(currencyCode);
  return {
    minorUnits,
    currency: meta.code,
    exponent: meta.exponent,
  };
}

/**
 * Parses a decimal string (e.g. "19.99", "-1500", "1.250") into integer minorUnits
 * using pure string digit manipulation — completely immune to IEEE-754 float errors.
 */
export function parseMajorToMinor(rawInput: string, currencyCode: string): MoneyAmount {
  const meta = getCurrencyMeta(currencyCode);
  const cleaned = rawInput.trim().replace(/[,\s_]/g, '');
  const match = /^([+-])?(\d+)(?:\.(\d+))?$/.exec(cleaned);
  if (!match) {
    throw new RangeError(`Invalid monetary amount "${rawInput}" for ${meta.code}`);
  }

  const sign = match[1] === '-' ? -1 : 1;
  const wholePart = match[2] ?? '0';
  const fracPart = match[3] ?? '';

  if (fracPart.length > meta.exponent) {
    throw new RangeError(
      `Amount "${rawInput}" exceeds ${meta.code}'s max decimal precision (${meta.exponent})`,
    );
  }

  const paddedFrac = fracPart.padEnd(meta.exponent, '0');
  const combinedDigits = `${wholePart}${paddedFrac}`;
  const unsignedMinor = Number(combinedDigits);
  if (!Number.isSafeInteger(unsignedMinor)) {
    throw new RangeError(`Amount "${rawInput}" exceeds safe integer bounds`);
  }

  const signedMinor = unsignedMinor === 0 ? 0 : sign * unsignedMinor;
  return createMoney(signedMinor, meta.code);
}

/**
 * Converts integer minorUnits into an exact decimal string without float division.
 */
export function formatMinorToPlainDecimal(amount: MoneyAmount): string {
  const sign = amount.minorUnits < 0 ? '-' : '';
  const absDigits = String(Math.abs(amount.minorUnits));
  if (amount.exponent === 0) {
    return `${sign}${absDigits}`;
  }
  const padded = absDigits.padStart(amount.exponent + 1, '0');
  const splitIdx = padded.length - amount.exponent;
  return `${sign}${padded.slice(0, splitIdx)}.${padded.slice(splitIdx)}`;
}

/**
 * Formats MoneyAmount for display using Intl.NumberFormat with the currency's exact exponent.
 */
/** Currencies whose official decimals nobody uses in daily life, so whole amounts drop them. */
const unusedDecimals = new Set(['IDR']);
export function formatMoney(amount: MoneyAmount, locale = 'en-US'): string {
  const meta = getCurrencyMeta(amount.currency);
  if (amount.exponent !== meta.exponent) {
    throw new RangeError(
      `Exponent mismatch for ${meta.code}: got ${amount.exponent}, expected ${meta.exponent}`,
    );
  }

  const formatter = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: meta.code,
    minimumFractionDigits: meta.exponent,
    maximumFractionDigits: meta.exponent,
    ...(unusedDecimals.has(meta.code) && { trailingZeroDisplay: 'stripIfInteger' }),
  });

  // An exact decimal string keeps every digit. Older engines coerce it to the same number.
  return formatter.format(formatMinorToPlainDecimal(amount) as unknown as number);
}

/** Short form for chart axes, for example "€1.2K". Never use it for a stored or exact figure. */
export function formatMoneyCompact(amount: MoneyAmount, locale = 'en-US'): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: amount.currency,
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(formatMinorToPlainDecimal(amount) as unknown as number);
}

/**
 * Reads what a person types. Accepts either decimal mark ("12,50" and "12.50"), grouping
 * ("1.250,00" and "1,250.00") and simple sums ("12.50 + 4"). A lone separator followed by exactly
 * three digits is grouping unless the currency itself uses three decimals.
 */
export function parseAmountInput(raw: string, currencyCode: string): MoneyAmount {
  const { exponent } = getCurrencyMeta(currencyCode);
  // Refused below, because guessing at an amount is worse than asking again.
  const unclear = '?';
  const parts = raw.split('+').map((part) => {
    const text = part.trim().replace(/[\s_'’]/g, '');
    const at = Math.max(text.lastIndexOf('.'), text.lastIndexOf(','));
    if (at < 0) return text;
    const mark = text[at] ?? '';
    const whole = text.slice(0, at);
    const tail = text.slice(at + 1);
    // Groups of three, or of two before the last three as in 1,00,000.
    const grouped = (value: string) => /^\d{1,3}(?:([.,])\d{2,3}(?:\1\d{2,3})*)?$/.test(value);
    const digits = whole.replace(/[.,]/g, '');
    if (/[.,]/.test(whole) && !whole.includes(mark))
      // Two different marks: the last one is the decimal point.
      return grouped(whole) ? `${digits}.${tail}` : unclear;
    const several = whole.includes(mark);
    if (tail.length === 3 && grouped(whole) && whole && (several || exponent !== 3))
      return digits + tail;
    return several ? unclear : `${whole || '0'}.${tail}`;
  });
  return parts
    .map((part) => parseMajorToMinor(part.replace(/\.$/, ''), currencyCode))
    .reduce(addMoney);
}

export function addMoney(a: MoneyAmount, b: MoneyAmount): MoneyAmount {
  if (a.currency !== b.currency || a.exponent !== b.exponent) {
    throw new RangeError(`Cannot add different currencies: ${a.currency} and ${b.currency}`);
  }
  return createMoney(a.minorUnits + b.minorUnits, a.currency);
}

export function subtractMoney(a: MoneyAmount, b: MoneyAmount): MoneyAmount {
  if (a.currency !== b.currency || a.exponent !== b.exponent) {
    throw new RangeError(`Cannot subtract different currencies: ${a.currency} and ${b.currency}`);
  }
  return createMoney(a.minorUnits - b.minorUnits, a.currency);
}

/**
 * Deterministic largest-remainder split allocation.
 * Guarantees that returned minorUnits ALWAYS sum identically to total.minorUnits.
 * Ties break deterministically by lowest index.
 */
export function allocateSplit(total: MoneyAmount, weights: readonly number[]): MoneyAmount[] {
  if (weights.length === 0) {
    throw new RangeError('allocateSplit requires at least one weight');
  }
  for (const w of weights) {
    if (!Number.isSafeInteger(w) || w < 0) {
      throw new RangeError(`Split weights must be non-negative safe integers, got: ${w}`);
    }
  }
  const weightSum = weights.reduce((acc, w) => acc + w, 0);
  if (weightSum <= 0) {
    throw new RangeError('Sum of split weights must be > 0');
  }

  const sign = total.minorUnits < 0 ? -1 : 1;
  const absTotal = BigInt(Math.abs(total.minorUnits));
  const bigWeightSum = BigInt(weightSum);

  const items = weights.map((weight, index) => {
    const numerator = absTotal * BigInt(weight);
    const floorShare = numerator / bigWeightSum;
    const remainder = numerator % bigWeightSum;
    return { index, floorShare, remainder };
  });

  const distributed = items.reduce((acc, item) => acc + item.floorShare, 0n);
  const leftover = Number(absTotal - distributed);

  const byRemainderDesc = [...items].sort((a, b) => {
    if (b.remainder !== a.remainder) return b.remainder > a.remainder ? 1 : -1;
    return a.index - b.index;
  });

  const finalShares = items.map((i) => i.floorShare);
  for (let i = 0; i < leftover; i += 1) {
    const winner = byRemainderDesc[i];
    if (winner) {
      finalShares[winner.index] = (finalShares[winner.index] ?? 0n) + 1n;
    }
  }

  return finalShares.map((share) => {
    const asNumber = Number(share);
    return createMoney(asNumber === 0 ? 0 : sign * asNumber, total.currency);
  });
}

/**
 * Converts a MoneyAmount into targetCurrency using an integer FX micro-rate
 * (fxRateMicros = major target units per 1 major source unit, scaled by 1_000_000).
 *
 * Properly adjusts across differing ISO-4217 currency exponents (e.g. EUR(2) -> JPY(0),
 * EUR(2) -> KWD(3), EUR(2) -> IDR(2)) using BigInt half-away-from-zero rounding.
 */
export function convertWithRateMicros(
  amount: MoneyAmount,
  targetCurrency: string,
  fxRateMicros: number,
): MoneyAmount {
  if (!Number.isSafeInteger(fxRateMicros) || fxRateMicros <= 0) {
    throw new RangeError(`fxRateMicros must be a positive safe integer, got: ${fxRateMicros}`);
  }
  const targetMeta = getCurrencyMeta(targetCurrency);

  const sign = amount.minorUnits < 0 ? -1 : 1;
  const absMinor = BigInt(Math.abs(amount.minorUnits));
  const rate = BigInt(fxRateMicros);
  const expDiff = targetMeta.exponent - amount.exponent;

  let numerator = absMinor * rate;
  let denominator = 1_000_000n;

  if (expDiff > 0) {
    numerator *= 10n ** BigInt(expDiff);
  } else if (expDiff < 0) {
    denominator *= 10n ** BigInt(-expDiff);
  }

  // Half-away-from-zero integer rounding
  const rounded = (numerator + denominator / 2n) / denominator;
  const asNumber = Number(rounded);
  if (!Number.isSafeInteger(asNumber)) {
    throw new RangeError('Converted monetary amount exceeds safe integer bounds');
  }
  return createMoney(asNumber === 0 ? 0 : sign * asNumber, targetMeta.code);
}
