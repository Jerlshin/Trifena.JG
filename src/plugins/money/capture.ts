import { put } from '@core/data/documents';
import type { Item } from '@core/data/item';
import { entityUri } from '@core/links/types';
import { readOnce, rootOf } from '@core/plugins/live';
import type {
  CaptureCandidate,
  CaptureContext,
  CommitResult,
  SpaceContext,
} from '@core/plugins/types';
import { cash } from '@core/ui/cash';
import {
  type Found,
  findClock,
  findDay,
  findMoney,
  findRepeat,
  findTags,
  without,
} from '@shared/capture';
import {
  formatLocalDate as format,
  getTodayLocalDate,
  isValidLocalDate,
  shiftMonth,
} from '@shared/dates/localDate';
import { createMoney } from '@shared/money/minorUnits';
import {
  entriesOf,
  type MonthDoc,
  type Posted,
  posting,
  reversal,
  reversalId,
  standing,
  type Wallet,
} from './engine';
import { guess } from './guess';
import { entryFrom } from './post';
import { loadRates } from './rates';

type Purse = Item<Wallet>;
export interface Line {
  kind: 'expense' | 'refund' | 'income' | 'transfer';
  title: string;
  minorUnits: number;
  currency: string;
  day?: string;
  tags: string[];
  category?: string;
  wallet?: string;
  to?: string;
}
const verbs =
  /^(spent|paid|expense|bought|got|received|earned|moved|transferred|refund(?:ed)?)\b:?\s+/i;
/** What stands behind the number when it came back or came in. Three emails do not. */
const back = /^\s*(?:refund(?:ed)?|back)\b/i;
const income = /^\s*(?:from|salary|wages?|pay|bonus|tips?|interest|cashback|gift|dividends?)\b/i;
const things =
  /^\s*(?:bills?|invoices?|times|items?|things?|people|friends|books?|tickets?|e?mails?|letters?|calls?|boxes)\b/i;
/** Lines that ask to do something later belong to Tasks, whatever they cost. */
const plans =
  /^(?:task|note|goal|event|decide|buy|book|pay|order|get|call|send|ask|check|return|cancel|renew|save|transfer|move|sell|find|plan|remind|bring|pick|compare)\b/i;

const capital = (text: string) => text.charAt(0).toLocaleUpperCase() + text.slice(1);
const words = (text: string) =>
  text
    .replace(/^(?:for|on|at|of|in|to)\s+/i, '')
    .replace(/\s+(?:for|on|at|of|in|from|to)$/i, '')
    .trim();
const plain = (text: string) => text.trim().toLowerCase();

/** The one open wallet a word means: its name, the start of it, or its kind when only one has it. */
function walletNamed(name: string, wallets: readonly Purse[]): Purse | undefined {
  const asked = plain(name).replace(/^(?:my|the)\s+/, '');
  if (!asked) return undefined;
  const only = (list: Purse[]) => (list.length === 1 ? list[0] : undefined);
  return (
    wallets.find((w) => plain(w.payload.title) === asked) ??
    only(wallets.filter((w) => plain(w.payload.title).startsWith(asked))) ??
    only(wallets.filter((w) => plain(w.payload.type) === asked))
  );
}
/** Reads a line without asking anyone. Null unless it clearly speaks about money that has moved. */
export function read(
  raw: string,
  { today, timezone: tz, currency, held }: CaptureContext,
): (Line & { wallets: readonly Purse[]; entries: Posted[] }) | null {
  const text = raw.trim();
  const verb = verbs.exec(text);
  const word = plain(verb?.[1] ?? '');
  const rest = text.slice(verb?.[0].length ?? 0);
  if (!verb && (plans.test(text) || text.includes('?'))) return null;
  let money = findMoney(rest, currency, { bare: !!verb });
  // "Bought 2 books for 30" counts first and names the price last.
  const price = word === 'bought' ? /\bfor\s+(?=\S+$)/i.exec(rest) : null;
  if (price) {
    const from = price.index + price[0].length;
    const named = findMoney(rest.slice(from), currency, { bare: true });
    if (named) money = { ...named, start: named.start + from, end: named.end + from };
  }
  if (!money || money.value.minorUnits <= 0) return null;
  const tags = findTags(rest);
  const day = findDay(rest, today, { past: true });
  // Nothing can be spent tomorrow. A line about it is a plan.
  if (day && day.value > today) return null;
  if (findRepeat(rest, today)) return null;
  const pieces: Found<unknown>[] = [money, ...tags, ...(day ? [day] : [])];
  const after = rest.slice(money.end);
  const sure = !/^[\d.,'’\s]+$/.test(money.text);
  // Where the amount stands once days and tags are out of the way.
  const first = !words(
    without(rest.slice(0, money.start), ...pieces.filter((p) => p.end <= money.start)),
  );
  const shifted = pieces
    .filter((p) => p.start >= money.end)
    .map((p) => ({ ...p, start: p.start - money.end, end: p.end - money.end }));
  const last = !words(without(after, ...shifted));
  if (!verb && (!(first || last) || findClock(rest) || /(?:^|\s)!/.test(rest))) return null;

  let kind: Line['kind'] = 'expense';
  if (/^(?:moved|transferred)$/.test(word)) kind = 'transfer';
  else if (word.startsWith('refund') || back.test(after)) kind = 'refund';
  else if (/^(?:got|received|earned)$/.test(word)) kind = 'income';
  if (verb && !sure) {
    // A bare number may count things: "bought 2 books", "got 3 emails", "paid the 2 invoices".
    if (things.test(after)) return null;
    const priced = /[.,]\d{1,2}$/.test(money.text) || last || /^\s*for\b/i.test(after);
    if (word === 'bought' && !priced) return null;
    if (/^(?:got|received)$/.test(word) && !back.test(after) && !income.test(after)) return null;
    if (!first && !last && !/^\s*(?:for|on|at|to|from)\b/i.test(after)) return null;
  }

  const wallets = ((held?.('modules/money/items') ?? []) as readonly Purse[]).filter(
    (w) => w.payload?.kind === 'wallet' && !w.payload.archived && !w.deletedAt,
  );
  const entries = standing(entriesOf((held?.('ledgerMonths') ?? []) as unknown as MonthDoc[]));
  const line = {
    kind,
    ...money.value,
    ...(day && day.value !== today ? { day: day.value } : {}),
    tags: tags.map((t) => t.value.toLowerCase()).slice(0, 10),
    wallets,
    entries,
  };
  const said = without(rest, ...pieces).trim();
  const at = new Date().toISOString();
  if (kind === 'transfer') {
    const [, from = '', to = ''] = /^(?:from\s+(.+?)\s+)?(?:in)?to\s+(.+)$/i.exec(said) ?? [];
    const target = walletNamed(to, wallets);
    const others = wallets.filter((w) => w !== target).map((w) => w.id);
    const source = from
      ? walletNamed(from, wallets)?.id
      : (guess(entries, others, { title: '', at, tz }).wallet ?? others[0]);
    // "Moved 3 boxes to the garage" names no wallet.
    if (!target || !source || source === target.id) return null;
    return { ...line, title: `To ${target.payload.title}`, to: target.id, wallet: source };
  }
  // "Lunch with card" names the wallet only when there is one like that.
  const [, before = '', tail = ''] = /^(.*?)\s*\b(?:from|with|by|in)\s+(\S.*)$/i.exec(said) ?? [];
  const named = tail ? walletNamed(tail, wallets) : undefined;
  let title = words(
    (named ? before : said).replace(kind === 'refund' ? /\b(?:refund(?:ed)?|back)\b/gi : /$^/, ''),
  );
  if (kind === 'income' || kind === 'refund') title = words(title.replace(/^from\s+/i, ''));
  const known = guess(
    entries,
    wallets.map((w) => w.id),
    {
      title,
      kind: kind === 'income' ? 'income' : 'expense',
      at,
      tz,
    },
  );
  const wallet = named?.id ?? known.wallet ?? wallets[0]?.id;
  return {
    ...line,
    title: capital(title).slice(0, 140),
    ...(wallet ? { wallet } : {}),
    ...(known.category && (title || known.by !== 'last') ? { category: known.category } : {}),
  };
}
const nameless = { expense: 'Expense', refund: 'Refund', income: 'Income', transfer: 'Transfer' };
const titleOf = ({ kind, title }: Pick<Line, 'kind' | 'title'>) =>
  title ? (kind === 'refund' ? `${title} refund` : title) : nameless[kind];

export function match(raw: string, ctx: CaptureContext): CaptureCandidate | null {
  // A shared cost needs to know who takes part, so a circle uses the form.
  if (ctx.spaceType !== 'personal') return null;
  const found = read(raw, ctx);
  if (!found) return null;
  const { wallets, entries: _, ...line } = found;
  const name = (id?: string) => wallets.find((w) => w.id === id)?.payload.title;
  const { kind, minorUnits, currency, day, category, tags } = line;
  const from = name(line.wallet);
  const labels = [
    kind === 'transfer'
      ? from && `${from} to ${name(line.to)}`
      : from && `${kind === 'expense' ? 'From' : 'Into'} ${from}`,
    kind === 'refund' ? 'Refund' : kind === 'income' ? 'Came in' : '',
    kind === 'transfer' ? '' : (category ?? 'Other'),
    day && isValidLocalDate(day) ? format(day) : '',
    ...tags.slice(0, 2).map((t) => `#${t}`),
  ];
  return {
    pluginId: 'money',
    actionId: 'quick-entry',
    confidence: verbs.test(raw.trim()) ? 0.96 : 0.9,
    previewTitle: titleOf(line),
    previewChips: [
      { label: cash(minorUnits, currency), tone: kind === 'expense' ? 'accent' : 'positive' },
      ...labels.flatMap((label) => (label ? [{ label }] : [])),
    ],
    parsedPayload: line,
  };
}

export async function commit(
  ctx: SpaceContext,
  parsed: Record<string, unknown>,
): Promise<CommitResult> {
  const { repo, viewerUid: uid } = ctx;
  if (!repo || ctx.spaceType !== 'personal' || ctx.spaceId !== uid || ctx.readOnly)
    return { ok: false, why: 'This belongs in your own ledger. Switch to Mine to write it down.' };
  const line = parsed as unknown as Line;
  const root = rootOf(ctx);
  const tz = ctx.timezone ?? 'UTC';
  const today = getTodayLocalDate(tz);
  const at = new Date().toISOString();
  const wallets = (
    await repo.page<Purse>(
      `${root}/modules/money/items`,
      { 'payload.kind': 'wallet', deletedAt: null },
      undefined,
      50,
    )
  ).filter((w) => !w.payload.archived);
  if (!wallets.length)
    return { ok: false, why: 'Add a wallet in Money first, so this has a place to come from.' };
  const kind = line.kind ?? 'expense';
  const target = wallets.find((w) => w.id === line.to);
  let { wallet: id, category } = line;
  if (!wallets.some((w) => w.id === id) || (!category && kind !== 'transfer')) {
    // This device had not seen the ledger yet. Two months are enough for a good guess.
    const month = today.slice(0, 7);
    const months = await Promise.all(
      [month, shiftMonth(month, -1)].map((m) =>
        readOnce<MonthDoc>(ctx, `${root}/ledgerMonths/${m}`).catch(() => null),
      ),
    );
    const known = guess(
      standing(entriesOf(months.filter((m) => m !== null))),
      wallets.map((w) => w.id),
      { title: line.title ?? '', kind: kind === 'income' ? 'income' : 'expense', at, tz },
    );
    if (!wallets.some((w) => w.id === id)) id = known.wallet;
    if (line.title) category ??= known.category;
  }
  const wallet =
    wallets.find((w) => w.id === id && w !== target) ?? wallets.find((w) => w !== target);
  if (!wallet || (kind === 'transfer' && !target))
    return { ok: false, why: 'Moving money needs two wallets. Add the other one in Money.' };
  const { currency } = wallet.payload;
  const home = ctx.currency ?? currency;
  const paid = line.currency ?? currency;
  const abroad = [paid, home, target?.payload.currency ?? currency].some((c) => c !== currency);
  const table = abroad ? await loadRates(repo, uid) : null;
  const leaves = kind === 'expense' || kind === 'transfer';
  const title = titleOf({ kind, title: line.title ?? '' });
  const entry = entryFrom(
    {
      kind: kind === 'refund' ? 'expense' : kind,
      day: line.day && isValidLocalDate(line.day) ? line.day : today,
      title,
      category: kind === 'transfer' ? '' : (category ?? 'Other'),
      wallet: { id: wallet.id, currency },
      ...(target ? { to: { id: target.id, currency: target.payload.currency } } : {}),
      amount: createMoney(leaves ? -line.minorUnits : line.minorUnits, paid),
      tags: line.tags,
    },
    { home, table, stamp: { by: uid, at, tz } },
  );
  if (!entry)
    return {
      ok: false,
      why: 'The exchange rate is not known yet. Open Money and enter the amount you were charged.',
    };
  const posted: Posted = { ...entry, id: crypto.randomUUID() };
  await put(repo, posting(root, posted.id, entry));
  return {
    ok: true,
    uri: entityUri(root, 'money', 'entry', posted.id),
    label: [
      title,
      cash(Math.abs(entry.foreign?.amount ?? entry.amount), paid),
      target ? `${wallet.payload.title} to ${target.payload.title}` : wallet.payload.title,
      entry.category,
      entry.day === today ? '' : format(entry.day),
    ]
      .filter(Boolean)
      .join(' · '),
    // The ledger forgets nothing. Undo posts the exact opposite beside it.
    undo: () =>
      void put(
        repo,
        posting(root, reversalId(posted.id), reversal(posted, uid, new Date().toISOString())),
      ),
  };
}
