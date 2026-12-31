import type { Item } from '@core/data/item';
import { logKey } from '@core/data/logs';
import {
  addDaysLocalDate as add,
  addMonthsLocalDate as addMonths,
  type LocalDateString as Day,
  formatLocalDate,
  getTodayLocalDate,
} from '@shared/dates/localDate';
import { likely } from '../../design-system/geometry';
import {
  type Case,
  type Criterion,
  type DecisionEntry,
  type Happened,
  type Look,
  phaseOf,
} from './timing';

export * from './timing';
export type Row = Item<DecisionEntry>;

export const feelings = ['Calm & Clear', 'Curious', 'Cautious', 'Stretched', 'Excited', 'Unsure'];
/** The capture line of earlier versions stored a feeling the form never knew. */
export const feelingOf = (p: Pick<DecisionEntry, 'emotionalState'>) =>
  p.emotionalState === 'Calm' ? 'Calm & Clear' : p.emotionalState.trim();
export const levels = [50, 60, 70, 80, 90, 95];
export const happenedWords: Record<Happened, string> = {
  yes: 'It happened',
  partly: 'It partly happened',
  no: 'It did not happen',
};
export const undoWords = {
  easy: 'Easy to undo',
  effort: 'Can be undone with effort',
  no: 'Cannot be undone',
};

export function blank(more: Partial<DecisionEntry> = {}): DecisionEntry {
  return {
    kind: 'decision',
    title: '',
    context: '',
    options: [],
    chosen: '',
    assumptions: '',
    emotionalState: '',
    status: 'Open',
    tags: [],
    links: [],
    activity: {},
    ...more,
  };
}

/** The options with their reasons. Records of earlier versions only have the names. */
export function casesOf(p: DecisionEntry): Case[] {
  if (p.cases) return p.cases;
  const names = [...p.options, ...(p.chosen && !p.options.includes(p.chosen) ? [p.chosen] : [])];
  return names.map((option, i) => ({ id: `o${i}`, option, for: [], against: [] }));
}
export const chosenCase = (p: DecisionEntry) =>
  p.chosen ? casesOf(p).find((c) => c.option === p.chosen) : undefined;
/** Options, and the plain list of names earlier versions read. */
export const withCases = (cases: Case[]): Partial<DecisionEntry> => ({
  cases,
  options: cases.map((c) => c.option),
});
/** Whatever is chosen, it can be taken back tomorrow. Such a question needs no long page. */
export const easilyUndone = (p: DecisionEntry) => {
  const cases = casesOf(p);
  return cases.length > 0 && cases.every((c) => c.undo === 'easy');
};

const hoped: Record<Happened, string> = {
  yes: 'It went as hoped',
  partly: 'It partly went as hoped',
  no: 'It did not go as hoped',
};
/** With an expectation the question is whether it came true, without one how it went. */
export const resultWords = (p: Pick<DecisionEntry, 'expect'>) =>
  p.expect?.trim() ? happenedWords : hoped;
/** The words an earlier version shows for a review. */
export const outcomeWords = (
  p: Pick<DecisionEntry, 'expect'>,
  { happened, view }: Pick<Look, 'happened' | 'view'>,
) => [`${resultWords(p)[happened]}.`, view.trim()].filter(Boolean).join(' ');
export type Seen = Omit<Look, 'happened'> & { happened?: Happened };
/** Every review, oldest first, also the one an earlier version wrote without saying what happened. */
export function reviewsOf(p: DecisionEntry): Seen[] {
  const reviews: Seen[] = [...(p.reviews ?? [])].sort(
    (a, b) => a.day.localeCompare(b.day) || a.id.localeCompare(b.id),
  );
  const last = reviews.at(-1);
  if (!last) {
    if (p.status !== 'Reviewed' && !p.outcome && !p.lessons) return [];
    const day = (Object.keys(p.activity).sort().at(-1) ?? '') as Day;
    return [{ id: 'first', day, view: p.outcome ?? '', lesson: p.lessons ?? '', by: '' }];
  }
  // An earlier version may have corrected the words since.
  const { happened, view } = last;
  const own = [p, { expect: '' }, { expect: '-' }].map(
    (as) => happened && outcomeWords(as, { happened, view }),
  );
  reviews[reviews.length - 1] = {
    ...last,
    view: p.outcome === undefined || own.includes(p.outcome) ? last.view : p.outcome,
    lesson: p.lessons ?? last.lesson,
  };
  return reviews;
}
/** The day this decision asks to be looked at again. */
export const reviewDay = (p: DecisionEntry) =>
  p.kind === 'decision' && phaseOf(p) === 'decided' && p.status === 'Open'
    ? p.reviewDate
    : undefined;
export const isDue = (p: DecisionEntry, today: Day) => {
  const day = reviewDay(p);
  return !!day && day <= today;
};
export const nextLook = (every: number, today: Day): Day =>
  every >= 365 ? addMonths(today, 12) : add(today, every);
/** Keeps a review, and what an earlier version reads of it. */
export function looked(p: DecisionEntry, look: Look, next?: Day): Partial<DecisionEntry> {
  const reviews = [...(p.reviews ?? []).filter((r) => r.id !== look.id), look].sort((a, b) =>
    a.day.localeCompare(b.day),
  );
  const last = reviews.at(-1) ?? look;
  const known = p.reviews?.some((r) => r.id === look.id);
  return {
    reviews,
    outcome: outcomeWords(p, last),
    lessons: last.lesson,
    status: next ? 'Open' : 'Reviewed',
    // The day stays when nothing follows, because earlier versions show when it was.
    reviewDate: next ?? p.reviewDate,
    activity: known ? p.activity : { ...p.activity, [look.day]: (p.activity[look.day] ?? 0) + 1 },
  };
}

/** A page is read years later, so a day of another year says which. */
export const dayName = (day: Day, today: string) =>
  formatLocalDate(
    day,
    undefined,
    day.slice(0, 4) === today.slice(0, 4) ? undefined : { dateStyle: 'medium' },
  );
/** Takes the end off a question. Everything that was thought stays. */
export const undecided: Partial<DecisionEntry> = {
  phase: 'weighing',
  chosen: '',
  decidedOn: undefined,
  closed: undefined,
  reason: undefined,
  reviewDate: undefined,
  reviewEvery: undefined,
};
/** The local day a decision was made, also for records that only know when they were written. */
export function decidedDay({ payload: p, createdAt }: Row, timezone?: string): Day | undefined {
  if (phaseOf(p) !== 'decided') return undefined;
  return (
    p.decidedOn ??
    (Object.keys(p.activity).sort()[0] as Day | undefined) ??
    getTodayLocalDate(timezone, new Date(createdAt))
  );
}
/** The reasoning can be put right until the end of the following day. After that it stands. */
export function mayCorrect(row: Row, today: Day, timezone?: string) {
  const made = decidedDay(row, timezone);
  return !!made && today <= add(made, 1);
}
/** What was thought at the time, as one number, to notice when something else changed it later. */
export function printOf(p: DecisionEntry) {
  const text = JSON.stringify([
    p.context,
    p.chosen,
    p.expect ?? '',
    p.sure ?? 0,
    casesOf(p).map((c) => [c.option, c.for, c.against]),
    (p.criteria ?? []).map((c) => [c.name, c.weight]),
  ]);
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(36);
}
export const changedLater = (p: DecisionEntry) =>
  phaseOf(p) === 'decided' && !!p.closed && p.closed !== printOf(p);

// ---- What matters ----

export interface Sum {
  id: string;
  option: string;
  /** 1 to 5, or nothing while a score is missing. */
  value?: number;
}
export function sumsOf(p: DecisionEntry): Sum[] {
  const criteria = p.criteria ?? [];
  return casesOf(p).map(({ id, option }) => {
    let total = 0;
    let weights = 0;
    for (const { id: about, weight } of criteria) {
      const score = p.scores?.[about]?.[id];
      if (!score) return { id, option };
      total += score * weight;
      weights += weight;
    }
    return weights ? { id, option, value: total / weights } : { id, option };
  });
}
/** The option the sum speaks for, when one stands clearly first and every score is there. */
export function ahead(sums: readonly Sum[]): Sum | undefined {
  if (sums.length < 2 || sums.some((s) => s.value === undefined)) return undefined;
  const [first, second] = [...sums].sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
  return first && (first.value ?? 0) - (second?.value ?? 0) > 1e-9 ? first : undefined;
}
export const roomForCriteria = (criteria: readonly Criterion[] = []) => criteria.length < 6;

// ---- How sure, how often right ----

export interface Level {
  sure: number;
  n: number;
  yes: number;
  partly: number;
  /** "Partly" counts as half. */
  share: number;
  low: number;
  high: number;
}
export interface Calibration {
  /** Reviewed expectations that came with a number. */
  total: number;
  /** Levels with at least four of them, and only once there are ten in all. */
  levels: Level[];
}
export const enough = { all: 10, level: 4, feeling: 5 };
/** How an expectation turned out. The latest review knows best. */
const resultOf = (p: DecisionEntry) =>
  reviewsOf(p)
    .filter((r) => r.happened)
    .at(-1)?.happened;
export function calibrate(rows: readonly Row[]): Calibration {
  const all = new Map<number, { n: number; yes: number; partly: number }>();
  let total = 0;
  for (const { payload: p } of rows) {
    const result = p.sure && p.expect?.trim() ? resultOf(p) : undefined;
    if (!result || !p.sure) continue;
    total++;
    const level = all.get(p.sure) ?? { n: 0, yes: 0, partly: 0 };
    level.n++;
    if (result === 'yes') level.yes++;
    if (result === 'partly') level.partly++;
    all.set(p.sure, level);
  }
  if (total < enough.all) return { total, levels: [] };
  const levels = [...all]
    .filter(([, l]) => l.n >= enough.level)
    .sort(([a], [b]) => a - b)
    .map(([sure, l]) => {
      const share = (l.yes + l.partly / 2) / l.n;
      return { sure, ...l, share, ...likely(share, l.n) };
    });
  return { total, levels };
}
/** "When you said 80%, it happened 6 of 9 times." About the level with the most behind it. */
export function calibrationWords({ levels: found }: Calibration) {
  const [most] = [...found].sort((a, b) => b.n - a.n || b.sure - a.sure);
  if (!most) return '';
  const { sure, yes, n, partly } = most;
  return `When you said ${sure}%, it happened ${yes} of ${n} times${partly ? `, and partly ${partly === 1 ? 'once' : `${partly} times`} more` : ''}.`;
}
export function calibrationNeed({ total, levels: found }: Calibration) {
  if (total < enough.all)
    return `This needs ${enough.all} reviewed expectations with a number. There ${total === 1 ? 'is 1' : `are ${total}`} so far.`;
  return found.length
    ? undefined
    : `No level has ${enough.level} reviews yet. There are ${total} in all.`;
}

export interface Mood {
  feeling: string;
  n: number;
  share: number;
}
/** Feelings with enough reviewed decisions behind them to say anything. */
export function moods(rows: readonly Row[]): Mood[] {
  const groups = new Map<string, number[]>();
  for (const { payload: p } of rows) {
    const [feeling, result] = [feelingOf(p), resultOf(p)];
    if (!feeling || !result) continue;
    const value = result === 'yes' ? 1 : result === 'partly' ? 0.5 : 0;
    groups.set(feeling, [...(groups.get(feeling) ?? []), value]);
  }
  return [...groups]
    .filter(([, all]) => all.length >= enough.feeling)
    .map(([feeling, all]) => ({
      feeling,
      n: all.length,
      share: all.reduce((a, b) => a + b, 0) / all.length,
    }))
    .sort((a, b) => b.share - a.share || b.n - a.n);
}

export function moodWords(groups: readonly Mood[]) {
  const [first] = groups;
  const last = groups.at(-1);
  if (!first || !last) return '';
  const say = (m: Mood) => `${Math.round(m.share * 100)}% of ${m.n}`;
  return first === last
    ? `What you decided feeling ${first.feeling.toLowerCase()} came as you hoped in ${say(first)}.`
    : `Feeling ${first.feeling.toLowerCase()}, it came as you hoped in ${say(first)}. Feeling ${last.feeling.toLowerCase()}, in ${say(last)}.`;
}
export interface Moment {
  id: string;
  day: Day;
  kind: 'Decided' | 'Looked back';
  note: string;
  row: Row;
}
/** What happened with decisions, newest first. */
export function line(rows: readonly Row[], timezone?: string, reviews = true): Moment[] {
  return rows
    .flatMap((row): Moment[] => {
      const p = row.payload;
      const made = decidedDay(row, timezone);
      const at = (id: string, day: Day | undefined, kind: Moment['kind'], note: string) =>
        day ? [{ id: `${row.id} ${id}`, day, kind, note, row }] : [];
      return [
        ...at('made', made, 'Decided', p.chosen),
        ...(reviews ? reviewsOf(p) : []).flatMap((r) =>
          at(r.id, r.day || undefined, 'Looked back', r.happened ? resultWords(p)[r.happened] : ''),
        ),
      ];
    })
    .sort((a, b) => b.day.localeCompare(a.day) || a.id.localeCompare(b.id));
}
/** One short line about where a decision stands, for lists. */
export function standing(p: DecisionEntry) {
  const phase = phaseOf(p);
  if (phase === 'weighing') return p.leaning ? `Leaning to ${p.leaning}` : 'Still open';
  if (phase === 'let_go') return p.reason || 'Let go';
  const result = resultOf(p);
  return [p.chosen, result && resultWords(p)[result].toLowerCase()].filter(Boolean).join(' · ');
}

// ---- Finding ----

export const states = {
  all: 'Everything',
  open: 'Open questions',
  review: 'Waiting for review',
  decided: 'Decided',
  let_go: 'Let go',
} as const;
export interface Sieve {
  state: keyof typeof states;
  area: string;
  sure: string;
  query: string;
}
export const everything: Sieve = { state: 'all', area: '', sure: '', query: '' };
export function searchable(p: DecisionEntry) {
  return [
    p.title,
    p.context,
    p.chosen,
    p.assumptions,
    p.expect,
    p.reason,
    p.emotionalState,
    ...casesOf(p).flatMap((c) => [c.option, ...c.for, ...c.against]),
    ...(p.criteria ?? []).map((c) => c.name),
    ...reviewsOf(p).flatMap((r) => [r.view, r.lesson]),
    ...(p.later ?? []).map((n) => n.text),
    ...(p.principles ?? []).map((l) => l.label),
    ...p.tags,
  ]
    .filter(Boolean)
    .join('\n')
    .toLocaleLowerCase();
}
export function sieved(rows: readonly Row[], { state, area, sure, query }: Sieve) {
  const words = query.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return rows.filter(({ payload: p }) => {
    const phase = phaseOf(p);
    if (state === 'open' && phase !== 'weighing') return false;
    if (state === 'review' && !reviewDay(p)) return false;
    if ((state === 'decided' || state === 'let_go') && phase !== state) return false;
    if (area && p.areaId !== area) return false;
    if (sure && String(p.sure ?? '') !== sure) return false;
    if (!words.length) return true;
    const text = searchable(p);
    return words.every((w) => text.includes(w));
  });
}
/** The decisions a principle was used in, newest first. */
export const usedIn = (principle: Row, rows: readonly Row[]) =>
  rows.filter((r) => r.payload.principles?.some((l) => l.targetId === principle.id));

// ---- In a circle ----

/** One mark in the log of the circle. Everyone who can open Decisions there can read it. */
export interface Leaning {
  by: string;
  caseId: string;
  why: string;
}
/** What was said about one decision. A mark names the decision and the person. */
export const leaningsOf = (marks: Record<string, Leaning>, id: string) =>
  Object.entries(marks)
    .filter(([key, m]) => key === logKey(id, m.by))
    .map(([, m]) => m)
    .sort((a, b) => a.by.localeCompare(b.by));
/** "3 of 4 lean to Stay." In the order of the options when two are even, and never a winner. */
export function leaningWords(
  all: readonly Leaning[],
  cases: readonly Pick<Case, 'id' | 'option'>[],
) {
  const [first, second] = cases
    .map(({ id, option }) => ({ option, n: all.filter((l) => l.caseId === id).length }))
    .filter((c) => c.n)
    .sort((a, b) => b.n - a.n);
  if (!first)
    return all.length === 1 ? 'One person wrote something.' : `${all.length} wrote something.`;
  if (first.n === all.length)
    return all.length === 1
      ? `One person leans to ${first.option}.`
      : `All ${first.n} lean to ${first.option}.`;
  if (second?.n === first.n) return `You are even between ${first.option} and ${second.option}.`;
  return `${first.n} of ${all.length} lean${first.n === 1 ? 's' : ''} to ${first.option}.`;
}
