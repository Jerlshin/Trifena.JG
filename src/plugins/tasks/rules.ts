/** What the manifest promises about a task. Small, because every device loads it at the start. */
interface Kept<Day extends string = string> {
  stage?: string;
  due?: Day | null;
  from?: Day;
  doneOn?: Day;
  activity?: Record<string, number>;
}

/**
 * The day a task wants to be looked at: its "not before" day, or the day it is due. A "not before"
 * day belongs to one occurrence, so it is over once the task was finished after it.
 */
export const startOf = <Day extends string>({ from, due, doneOn }: Kept<Day>) =>
  (from && !(doneOn && from <= doneOn) ? from : due) ?? undefined;

export const soon = (t: Kept) => (t.stage === 'Done' ? undefined : startOf(t));

const times = (t: Kept) => Object.values(t.activity ?? {}).reduce((sum, n) => sum + n, 0);
/** A repeating task goes back to the list when it is finished, so its days are what tells. */
export const finished = (before: Kept | undefined, after: Kept) =>
  !!before && times(after) > times(before);

/** What someone may change on a task given to them. The rules hold the same list (R-3). */
export const helped = [
  'stage',
  'subtasks',
  'activity',
  'doneOn',
  'doneBy',
  'due',
  'soon',
  'spent',
  'moved',
] as const;
