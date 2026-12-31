import type { Reference } from '@core/links/types';
import type { LocalDateString as Day } from '@shared/dates/localDate';

/** Types and the few questions the first download asks. Everything else is in `engine.ts`. */

export type Undo = 'easy' | 'effort' | 'no';
export interface Case {
  id: string;
  option: string;
  for: string[];
  against: string[];
  cost?: { minorUnits: number; currency: string };
  undo?: Undo;
}
export interface Criterion {
  id: string;
  name: string;
  weight: number;
}
export type Happened = 'yes' | 'partly' | 'no';
export interface Look {
  id: string;
  day: Day;
  happened: Happened;
  /** How the decision is seen now, apart from how it turned out. */
  view: string;
  lesson: string;
  by: string;
}
export type Phase = 'weighing' | 'decided' | 'let_go';
export interface DecisionEntry {
  kind: 'decision' | 'principle';
  title: string;
  context: string;
  options: string[];
  chosen: string;
  assumptions: string;
  emotionalState: string;
  reviewDate?: Day;
  outcome?: string;
  lessons?: string;
  status: 'Open' | 'Reviewed';
  areaId?: string;
  tags: string[];
  links: Reference[];
  activity: Record<string, number>;
  phase?: Phase;
  decideBy?: Day;
  decidedOn?: Day;
  cases?: Case[];
  /** What one leans to while weighing. The option that was taken is `chosen`. */
  leaning?: string;
  criteria?: Criterion[];
  /** By criterion, then by option. */
  scores?: Record<string, Record<string, number>>;
  /** One sentence that can be checked later, and how sure it was, in percent. */
  expect?: string;
  sure?: number;
  reviews?: Look[];
  /** Days until the next look: 90, or 365 for the same day next year. */
  reviewEvery?: number;
  principles?: Reference[];
  /** Added once the reasoning was closed. */
  later?: { id: string; day: Day; text: string; by: string }[];
  /** Why a question was let go without an answer. */
  reason?: string;
  /** The reasoning as it stood when it was closed, as a number. */
  closed?: string;
  /** In a circle: the day and the moment all leanings open. */
  opensOn?: Day;
  opensAt?: number;
  soon?: string;
}

/**
 * Before v3 a decision knew no phases. One without a chosen path was a question, whatever wrote it.
 */
export const phaseOf = (p: DecisionEntry): Phase =>
  p.phase ?? (p.chosen?.trim() || p.status === 'Reviewed' ? 'decided' : 'weighing');

export function soon(p: DecisionEntry, today: string): string | undefined {
  if (p.kind !== 'decision') return undefined;
  const phase = phaseOf(p);
  if (phase === 'let_go') return undefined;
  if (phase === 'decided') return p.status === 'Open' ? p.reviewDate : undefined;
  const opens = p.opensOn && p.opensOn >= today ? p.opensOn : undefined;
  return [p.decideBy, opens].filter(Boolean).sort()[0];
}
/** A question is finished once it is decided. Letting it go is an end too, but nothing was done. */
export const finished = (before: DecisionEntry | undefined, after: DecisionEntry) =>
  after.kind === 'decision' &&
  phaseOf(after) === 'decided' &&
  !!before &&
  phaseOf(before) === 'weighing';
export function happened(before: DecisionEntry | undefined, after: DecisionEntry): string[] {
  const known = new Set(before?.reviews?.map((r) => r.id));
  const added = before && (after.reviews ?? []).filter((r) => !known.has(r.id));
  if (!added?.length) return [];
  return ['decision.reviewed', ...(added.some((r) => r.lesson.trim()) ? ['decision.lesson'] : [])];
}
