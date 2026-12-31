import { parseAmountInput } from '@shared/money/minorUnits';
import type { Posted } from './engine';

export interface Names {
  wallet(id: string): string;
  person(uid: string): string;
  category(name: string): string;
}
const number = String.raw`(\d+(?:[.,]\d{1,3})?)`;
const compared = new RegExp(`^([<>]=?)${number}$`);
const span = new RegExp(String.raw`^${number}(?:-|–|\.\.)${number}$`);
const exact = new RegExp(`^${number}$`);
/** The same words as an amount of each currency. Null where that currency has no such amount. */
function reader(text: string) {
  const known = new Map<string, number | null>();
  return (currency: string) => {
    let units = known.get(currency);
    if (units === undefined) {
      try {
        units = parseAmountInput(text, currency).minorUnits;
      } catch {
        units = null;
      }
      known.set(currency, units);
    }
    return units;
  };
}
/** What an entry says it cost: in its wallet and, if that was another currency, on its receipt. */
const costs = (e: Posted, test: (units: number, currency: string) => boolean) =>
  test(Math.abs(e.amount), e.currency) ||
  (!!e.foreign && test(Math.abs(e.foreign.amount), e.foreign.currency));
/**
 * Every part of the line has to fit: words anywhere in the entry, #tags, and amounts such as 12.50,
 * >50 or 20-40. A whole number may also be part of a title. Amounts are only compared here.
 */
export function finder(query: string, names: Names): (e: Posted) => boolean {
  const parts = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const tests = parts.map((part): ((e: Posted, text: () => string) => boolean) => {
    const [, sign, limit] = compared.exec(part) ?? [];
    if (sign && limit) {
      const at = reader(limit);
      return (e) =>
        costs(e, (units, currency) => {
          const edge = at(currency);
          if (edge === null) return false;
          if (units === edge) return sign.endsWith('=');
          return sign.startsWith('>') ? units > edge : units < edge;
        });
    }
    const [, low, high] = span.exec(part) ?? [];
    if (low && high) {
      const [from, to] = [reader(low), reader(high)];
      return (e, text) =>
        costs(e, (units, currency) => {
          const [least, most] = [from(currency), to(currency)];
          return least !== null && most !== null && units >= least && units <= most;
        }) || text().includes(part);
    }
    if (part.startsWith('#') && part.length > 1)
      return (e) => !!e.tags?.some((t) => t.toLowerCase().startsWith(part.slice(1)));
    if (exact.test(part)) {
      const same = reader(part);
      return (e, text) =>
        costs(e, (units, currency) => units === same(currency)) || text().includes(part);
    }
    return (_, text) => text().includes(part);
  });
  return (e) => {
    let known: string | undefined;
    const text = () => {
      known ??= [
        e.title,
        e.note ?? '',
        ...(e.tags ?? []),
        e.category,
        names.category(e.category),
        e.kind === 'expense' && e.amount > 0 ? 'refund' : e.kind,
        e.wallet && names.wallet(e.wallet),
        e.toWallet && names.wallet(e.toWallet),
        names.person(e.by),
        e.split ? names.person(e.split.paidBy) : '',
        e.day,
      ]
        .join(' ')
        .toLowerCase();
      return known;
    };
    return tests.every((test) => test(e, text));
  };
}
