import type { LocalDateString as Day } from '@shared/dates/localDate';
import {
  applyFx,
  type FxSnapshot,
  type FxTable,
  sameCurrency,
  snapshotRate,
} from '@shared/money/fx';
import { createMoney, type MoneyAmount } from '@shared/money/minorUnits';
import type { Entry } from './engine';

type Purse = { id: string; currency: string };
export interface Draft {
  kind: Exclude<Entry['kind'], 'settlement'>;
  day: Day;
  title: string;
  category?: string;
  wallet: Purse;
  to?: Purse;
  /** What was paid, with its sign: below zero when it leaves the wallet. */
  amount: MoneyAmount;
  note?: string;
  tags?: string[];
}
export interface Teller {
  home: string;
  table: FxTable | null;
  stamp: Pick<Entry, 'by' | 'at' | 'tz'>;
}
/**
 * An entry ready to post, or null when a rate it needs is not known. A missing rate never counts as
 * one to one.
 */
export function entryFrom(draft: Draft, { home, table, stamp }: Teller): Entry | null {
  const { wallet, to, amount, day, kind } = draft;
  const rate = (from: string, into: string): FxSnapshot | null =>
    from === into ? sameCurrency(day) : table && snapshotRate(table, from, into);
  const paid = rate(amount.currency, wallet.currency);
  const fx = rate(wallet.currency, home);
  const across = to ? rate(wallet.currency, to.currency) : null;
  if (!paid || !fx || (to && !across)) return null;
  const abroad = amount.currency !== wallet.currency;
  const own = abroad ? applyFx(amount, wallet.currency, paid) : amount;
  const arrived =
    to && across
      ? applyFx(createMoney(-own.minorUnits, own.currency), to.currency, across).minorUnits
      : 0;
  if (!own.minorUnits || (to && !arrived)) return null;
  return {
    ...stamp,
    kind,
    day,
    title: draft.title.trim().slice(0, 140) || 'Entry',
    category: (draft.category ?? '').slice(0, 40),
    wallet: wallet.id,
    amount: own.minorUnits,
    currency: wallet.currency,
    ...(to ? { toWallet: to.id, toAmount: arrived, toCurrency: to.currency } : {}),
    home,
    homeAmount: applyFx(own, home, fx).minorUnits,
    fx,
    ...(abroad
      ? { foreign: { currency: amount.currency, amount: amount.minorUnits, fx: paid } }
      : {}),
    ...(draft.note?.trim() ? { note: draft.note.trim().slice(0, 400) } : {}),
    ...(draft.tags?.length ? { tags: draft.tags.slice(0, 10) } : {}),
  };
}

/** Where an entry came from is the last line of its memo, as a link that any app shows as text. */
const linked = /(?:^|\n)\[([^\]\n]*)\]\((trifena:\/\/[^)\s]+)\)\s*$/;
export function noteOf(note = ''): { text: string; from?: { label: string; uri: string } } {
  const [all, label = '', uri = ''] = linked.exec(note) ?? [];
  if (!all) return { text: note };
  return { text: note.slice(0, note.length - all.length).trim(), from: { label, uri } };
}
export function withSource(text: string, from?: { label: string; uri?: string }) {
  if (!from?.uri) return text.trim().slice(0, 400);
  const link = `[${from.label.replace(/[[\]\n]/g, ' ').slice(0, 80)}](${from.uri})`;
  return [text.trim().slice(0, 399 - link.length), link].filter(Boolean).join('\n');
}
