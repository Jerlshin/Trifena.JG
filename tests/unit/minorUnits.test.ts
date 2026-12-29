import {
  addMoney,
  allocateSplit,
  convertWithRateMicros,
  createMoney,
  formatMinorToPlainDecimal,
  formatMoney,
  getCurrencyExponent,
  PRIMARY_DEFAULT_CURRENCIES,
  parseMajorToMinor,
  subtractMoney,
} from '@shared/money/minorUnits';
import { describe, expect, it } from 'vitest';

describe('shared/money/minorUnits (Refinement 2: Currency-Aware Integer Math)', () => {
  it('supports 0-, 2-, and 3-decimal ISO-4217 exponents without hardcoding /100', () => {
    expect(PRIMARY_DEFAULT_CURRENCIES).toEqual(['EUR', 'IDR', 'INR', 'USD']);
    expect(getCurrencyExponent('EUR')).toBe(2);
    expect(getCurrencyExponent('IDR')).toBe(2);
    expect(getCurrencyExponent('INR')).toBe(2);
    expect(getCurrencyExponent('USD')).toBe(2);
    expect(getCurrencyExponent('JPY')).toBe(0);
    expect(getCurrencyExponent('KRW')).toBe(0);
    expect(getCurrencyExponent('KWD')).toBe(3);
    expect(getCurrencyExponent('BHD')).toBe(3);
  });

  it('parses decimal strings into exact integer minorUnits immune to IEEE-754 float bugs', () => {
    // Classic JS float bug: 19.99 * 100 === 1998.9999999999998
    const eur = parseMajorToMinor('19.99', 'EUR');
    expect(eur).toEqual({ minorUnits: 1999, currency: 'EUR', exponent: 2 });
    expect(formatMinorToPlainDecimal(eur)).toBe('19.99');

    const jpy = parseMajorToMinor('1500', 'JPY');
    expect(jpy).toEqual({ minorUnits: 1500, currency: 'JPY', exponent: 0 });
    expect(formatMinorToPlainDecimal(jpy)).toBe('1500');
    expect(() => parseMajorToMinor('1500.5', 'JPY')).toThrow(RangeError);

    const kwd = parseMajorToMinor('12.345', 'KWD');
    expect(kwd).toEqual({ minorUnits: 12345, currency: 'KWD', exponent: 3 });
    expect(formatMinorToPlainDecimal(kwd)).toBe('12.345');

    const idr = parseMajorToMinor('150000', 'IDR');
    expect(idr).toEqual({ minorUnits: 15000000, currency: 'IDR', exponent: 2 });
    expect(formatMoney(eur, 'en-US')).toContain('19.99');
    expect(formatMoney(jpy, 'en-US')).toContain('1,500');
    expect(formatMoney(kwd, 'en-US')).toContain('12.345');
  });

  it('adds and subtracts strictly within matching currencies', () => {
    const a = parseMajorToMinor('12.50', 'EUR');
    const b = parseMajorToMinor('4.75', 'EUR');
    expect(addMoney(a, b).minorUnits).toBe(1725);
    expect(subtractMoney(a, b).minorUnits).toBe(775);
    expect(() => addMoney(a, parseMajorToMinor('10.00', 'USD'))).toThrow(RangeError);
  });

  it('allocates splits via deterministic largest-remainder so shares ALWAYS sum to parent total', () => {
    // €10.00 split equally 3 ways -> 334, 333, 333 cents = 1000 exact!
    const totalEur = createMoney(1000, 'EUR');
    const equal3 = allocateSplit(totalEur, [1, 1, 1]);
    expect(equal3.map((m) => m.minorUnits)).toEqual([334, 333, 333]);
    expect(equal3.reduce((s, m) => s + m.minorUnits, 0)).toBe(1000);

    // ¥100 split 3 ways -> 34, 33, 33 yen = 100 exact!
    const jpySplit = allocateSplit(createMoney(100, 'JPY'), [1, 1, 1]);
    expect(jpySplit.map((m) => m.minorUnits)).toEqual([34, 33, 33]);

    // Weighted split 70/30 on 1.000 KWD (1000 fils) -> 700, 300
    const kwdSplit = allocateSplit(createMoney(1000, 'KWD'), [70, 30]);
    expect(kwdSplit.map((m) => m.minorUnits)).toEqual([700, 300]);
  });

  it('converts across differing currency exponents using integer micro-rates', () => {
    // €4.50 -> INR at 90.425000 INR/EUR => 406.9125 -> ₹406.91 (40691 paise)
    const eurCoffee = parseMajorToMinor('4.50', 'EUR');
    const inrConverted = convertWithRateMicros(eurCoffee, 'INR', 90_425_000);
    expect(inrConverted).toEqual({ minorUnits: 40691, currency: 'INR', exponent: 2 });

    // €10.00 (2dp) -> JPY (0dp) at 165.500000 JPY/EUR => ¥1655 (1655 minorUnits)
    const jpyConverted = convertWithRateMicros(
      parseMajorToMinor('10.00', 'EUR'),
      'JPY',
      165_500_000,
    );
    expect(jpyConverted).toEqual({ minorUnits: 1655, currency: 'JPY', exponent: 0 });

    // €10.00 (2dp) -> KWD (3dp) at 0.334500 KWD/EUR => 3.345 KWD (3345 fils)
    const kwdConverted = convertWithRateMicros(parseMajorToMinor('10.00', 'EUR'), 'KWD', 334_500);
    expect(kwdConverted).toEqual({ minorUnits: 3345, currency: 'KWD', exponent: 3 });

    // €10.00 -> IDR at 17250.000000 IDR/EUR => Rp 172,500.00 (17250000 sen)
    const idrConverted = convertWithRateMicros(
      parseMajorToMinor('10.00', 'EUR'),
      'IDR',
      17_250_000_000,
    );
    expect(idrConverted).toEqual({ minorUnits: 17_250_000, currency: 'IDR', exponent: 2 });
  });
});
