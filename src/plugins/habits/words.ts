import { type Check, credit, effectiveGoal, type Habit, stepsDone } from './engine';

const plain = (n: number) => String(Math.round(n * 100) / 100);
/** "10 of 20 pages", "2 of 4 steps". Empty for a plain yes or no. */
export function progress(h: Habit, c: Check, low = !!c.low) {
  if (h.mode === 'Binary') return '';
  if (h.mode === 'Routine') return `${stepsDone(h, c).length} of ${h.steps.length} steps`;
  const goal = `${plain(effectiveGoal(h, low))} ${h.unit}`.trim();
  return h.mode === 'Limit' ? `${plain(c.value)}, at most ${goal}` : `${plain(c.value)} of ${goal}`;
}
/** What was really noted, for a notice: "Reading · 10 of 20 pages". */
export function noted(h: Habit, c: Check, low = !!c.low) {
  if (c.skip) return `${h.title} · resting`;
  if (!c.recorded) return `${h.title} · not yet`;
  const amount = progress(h, c, low);
  const kept = credit(h, c, low) === 1;
  return [h.title, amount || (kept ? 'kept' : 'not yet')].join(' · ');
}
/** "250 ml", "10 pages", or "1" for a unit nobody named. */
export const portion = (h: Habit, by = h.by ?? 1) => `${plain(by)} ${h.unit}`.trim();
/** On a button. One of something is just "1", because nobody drinks "1 glasses". */
export const step = (h: Habit) => ((h.by ?? 1) === 1 ? '1' : portion(h));
