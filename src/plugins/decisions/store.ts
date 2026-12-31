import { entryId } from '@core/data/documents';
import { makeItem, useItems } from '@core/data/items';
import { reference } from '@core/links/graph';
import type { Reference } from '@core/links/types';
import { featureEnabled } from '@core/plugins/live';
import { resolveLifeAreas } from '@core/taxonomy/areas';
import { type LocalDateString as Day, getTodayLocalDate } from '@shared/dates/localDate';
import {
  blank,
  type Case,
  casesOf,
  type DecisionEntry,
  dayName,
  isDue,
  type Look,
  looked,
  mayCorrect,
  phaseOf,
  printOf,
  type Row,
  reviewDay,
  reviewsOf,
  undecided,
  withCases,
} from './engine';

export const plugin = 'decisions';

export function useDecisions() {
  const model = useItems<DecisionEntry>(plugin);
  const { uid, profile, space, mine } = model;
  const { timezone } = profile;
  const today = getTodayLocalDate(timezone);
  const { settings, lifeAreas } = model.context(plugin);
  const on = (key: string) => featureEnabled(settings, key, key !== 'criteria');
  const newest = (a: Row, b: Row) => b.createdAt.localeCompare(a.createdAt);
  const decisions = model.items.filter((i) => i.payload.kind === 'decision').sort(newest);
  const first = (day: (row: Row) => string | undefined) => (a: Row, b: Row) =>
    (day(a) ?? '9999').localeCompare(day(b) ?? '9999') || newest(a, b);
  const planned = on('reviews')
    ? decisions.filter((r) => reviewDay(r.payload)).sort(first((r) => reviewDay(r.payload)))
    : [];
  /**
   * A correction in time gives the closed page its new number. Whatever changes the reasoning after
   * that leaves the number behind, and the page says so.
   */
  function patched(row: Row, patch: Partial<DecisionEntry>): Partial<DecisionEntry> {
    const fresh = !!row.payload.closed && mayCorrect(row, today, timezone);
    return fresh ? { ...patch, closed: printOf({ ...row.payload, ...patch }) } : patch;
  }
  const change = (row: Row, patch: Partial<DecisionEntry>, say?: string) =>
    model.update(row, patched(row, patch), say);
  /** Undefined when it could not be kept, so a form stays open. */
  function add(more: Partial<DecisionEntry>) {
    const row = makeItem(uid, blank({ activity: { [today]: 1 }, ...more }), !mine);
    return model.save(row) && row;
  }
  /** Closes the page: the reasoning, the day and the feeling stay as they are now. */
  function commit(row: Row, chosen: string, more: Partial<DecisionEntry> = {}) {
    const p = row.payload;
    const cases = casesOf(p);
    const known = cases.some((c) => c.option === chosen);
    const all = known ? cases : [...cases, { id: entryId(), option: chosen, for: [], against: [] }];
    const next: DecisionEntry = {
      ...p,
      ...withCases(all),
      ...more,
      chosen,
      phase: 'decided',
      decidedOn: today,
      status: 'Open',
      activity: { ...p.activity, [today]: (p.activity[today] ?? 0) + 1 },
    };
    return model.update(row, { ...next, closed: printOf(next) }, `Decided: ${chosen}`);
  }
  return {
    ...model,
    today,
    timezone,
    on,
    circle: !!space.circle,
    areas: resolveLifeAreas(lifeAreas),
    decisions,
    principles: on('principles')
      ? model.items.filter((i) => i.payload.kind === 'principle').sort(newest)
      : [],
    open: decisions
      .filter((r) => phaseOf(r.payload) === 'weighing')
      .sort(first((r) => r.payload.decideBy)),
    planned,
    due: planned.filter((r) => isDue(r.payload, today)),
    change,
    /** For a form that was open for a while. */
    rewrite: (row: Row, patch: Partial<DecisionEntry>) =>
      model.edit(row, { ...row, payload: { ...row.payload, ...patched(row, patch) } }),
    add,
    commit,
    /** The page opens again and can be decided anew. Only offered while it may be corrected. */
    reopen: (row: Row) => model.update(row, undecided, 'The question is open again'),
    /** Renaming an option takes along what leans on its name. */
    setCases(row: Row, cases: Case[]) {
      const p = row.payload;
      const old = casesOf(p);
      const named = (name: string | undefined) => {
        const was = old.find((c) => c.option === name);
        return was ? cases.find((c) => c.id === was.id)?.option : name;
      };
      change(row, {
        ...withCases(cases),
        ...(p.leaning ? { leaning: named(p.leaning) } : {}),
        ...(p.chosen ? { chosen: named(p.chosen) ?? p.chosen } : {}),
      });
    },
    /** Correcting an earlier look leaves the plan for the next one alone. */
    review(row: Row, look: Look, next?: { day: Look['day']; every: number }) {
      const p = row.payload;
      const known = reviewsOf(p).some((r) => r.id === look.id);
      const day = known ? reviewDay(p) : next?.day;
      const every = known ? p.reviewEvery : next?.every;
      const patch = { ...looked(p, look, day), reviewEvery: every };
      return model.edit(row, { ...row, payload: { ...p, ...patch } });
    },
    link: ({ id, payload }: Row): Reference => {
      const target = model.index.find((i) => i.pluginId === plugin && i.id === id);
      return target
        ? reference(target, payload.title, space.root)
        : { targetPlugin: plugin, targetId: id, label: payload.title };
    },
    dayOf: (day: Day) => dayName(day, today),
    nameOf: (who: string) =>
      who === uid ? 'You' : (model.people.find((p) => p.uid === who)?.label ?? 'Former member'),
  };
}
export type Model = ReturnType<typeof useDecisions>;
