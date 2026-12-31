import { everyItem, featureEnabled } from '@core/plugins/live';
import type {
  CaptureCandidate,
  CaptureContext,
  CommitResult,
  SpaceContext,
} from '@core/plugins/types';
import { getTodayLocalDate } from '@shared/dates/localDate';
import {
  asOf,
  type Check,
  clear,
  counts,
  type Entry,
  key,
  type Month,
  more,
  pointAt,
  rootFor,
  toggle,
} from './engine';
import { checkIn } from './store';
import { noted, portion } from './words';

const verb = /^(done|kept|did|log|logged)\s+/i;
const amount = /^(.+?)\s+\+?(\d{1,6}(?:[.,]\d{1,3})?)(?:\s*(\p{L}[\p{L}./]*))?$/u;
const folded = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
/** One and many of a unit are the same word here: glass and glasses, page and pages. */
function sameUnit(typed: string, unit: string) {
  const [a, b] = [folded(typed), folded(unit)];
  const many = (one: string, all: string) => all === one || all === `${one}s` || all === `${one}es`;
  return many(a, b) || many(b, a) || (/^m(ins?)?$/.test(a) && /^min/.test(b));
}

/** The one active habit with this name, or with these words in its name. */
function named(rows: readonly Entry[], words: string) {
  const name = folded(words);
  if (name.length < 2) return undefined;
  const active = rows.filter((h) => !h.deletedAt && h.payload?.state === 'Active');
  const exact = active.filter((h) => folded(h.payload.title) === name);
  const found = exact.length
    ? exact
    : active.filter((h) => ` ${folded(h.payload.title)} `.includes(` ${name} `));
  const [only] = found;
  return found.length === 1 && only ? { habit: only, exact: exact.length === 1 } : undefined;
}

/**
 * `done meditate`, `water 3`, `log reading 20`. Only for one active habit with that name. An amount
 * is for habits that are counted, and a tick for all others.
 */
export function match(raw: string, { held }: CaptureContext): CaptureCandidate | null {
  const line = raw.trim();
  const word = verb.exec(line);
  const rest = line.slice(word?.[0].length ?? 0);
  const rows = (held?.('modules/habits/items') ?? []) as readonly Entry[];
  const candidate = (habit: Entry, sure: boolean, says: string, by?: number) => ({
    pluginId: 'habits',
    actionId: 'check-in',
    confidence: sure ? 0.96 : 0.85,
    previewTitle: habit.payload.title,
    previewChips: [{ label: says }, { label: 'Today' }],
    parsedPayload: { id: habit.id, ...(by === undefined ? {} : { by }) },
  });
  // A habit may have a number in its name, such as "Couch to 5k".
  const whole = word && named(rows, rest);
  if (whole) {
    if (counts(whole.habit.payload) && !/^(done|kept|did)/i.test(word[1] ?? '')) return null;
    if (whole.habit.payload.mode === 'Limit') return null;
    return candidate(whole.habit, true, 'Kept');
  }
  const [, words = '', digits = '', unit = ''] = amount.exec(rest) ?? [];
  const found = named(rows, words);
  if (!found) return null;
  const { payload } = found.habit;
  const by = Number(digits.replace(',', '.'));
  if (!counts(payload) || !(by > 0) || (unit && !sameUnit(unit, payload.unit))) return null;
  return candidate(found.habit, !!word || found.exact, `+${portion(payload, by)}`, by);
}

export async function commit(
  ctx: SpaceContext,
  { id, by }: Record<string, unknown>,
): Promise<CommitResult> {
  const { repo, viewerUid: uid } = ctx;
  const zone = ctx.timezone ?? 'UTC';
  const day = getTodayLocalDate(zone);
  // Shared totals are counted from every habit, so a short list of a dashboard is not enough.
  const rows = await everyItem<Entry>({ ...ctx, thrifty: false }, 'habits');
  const active = rows.filter((h) => h.payload.state === 'Active');
  const h = active.find((x) => x.id === id);
  if (!repo || !h) return { ok: false, why: 'This habit is not active any more.' };
  const month = await repo.read<Month>(`users/${uid}/habitRollups/${day.slice(0, 7)}`);
  const mark: Check = month?.marks[key(h.id, day)] ?? clear;
  const p = asOf(h.payload, day);
  const { state } = pointAt(h, day, month?.marks ?? {}, { today: day });
  if (state === 'break' || state === 'none')
    return { ok: false, why: `“${p.title}” is not planned for today.` };
  const low = !!ctx.lowBattery && featureEnabled(ctx.settings, 'lowBattery', true);
  const add = typeof by === 'number' ? by : undefined;
  if (add === undefined && mark.recorded && state === 'kept')
    return { ok: false, why: `“${p.title}” is kept already today.` };
  const next = add === undefined ? toggle(p, mark, low) : more(mark, add);
  const desk = { repo, uid, timezone: zone, root: rootFor(ctx) };
  const { undo } = checkIn(desk, h, day, next, month ?? undefined, active, {
    today: day,
    at: clockIn(zone),
    lowBattery: low,
  });
  return {
    ok: true,
    uri: `trifena://${rootFor(ctx)}/habits/items/${h.id}`,
    label: noted(p, next, low || !!next.low),
    undo,
  };
}
/** The time on a clock there, as 07:05. */
export const clockIn = (timeZone: string, now = new Date()) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(now);
