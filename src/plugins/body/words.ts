import type { LocalDateString as Day } from '@shared/dates/localDate';
import { formatLocalDate as format } from '@shared/dates/localDate';
import type { Usual } from '@shared/stats';
import { type Dose, enough, type Measures, type Move, minuteOf, type Noted, shift } from './engine';
import type { Prefs } from './prefs';

/** 450 → "7 h 30". */
export function length(minutes: number) {
  const m = Math.round(minutes);
  const h = Math.floor(m / 60);
  if (!h) return `${m} min`;
  return m % 60 ? `${h} h ${m % 60}` : `${h} h`;
}
/** "23:10" stays, "06:40" is said as "6:40". */
export const clock = (time: string) => time.replace(/^0(?=\d:)/, '');
export const plain = (value: number, places: number) =>
  (value / 10 ** places).toLocaleString(undefined, {
    minimumFractionDigits: places ? 1 : 0,
    maximumFractionDigits: places,
  });
export const kilos = (kg100: number) => `${plain(kg100, 2)} kg`;
export const lifted = (kg10: number) =>
  `${(kg10 / 10).toLocaleString(undefined, { maximumFractionDigits: 1 })} kg`;
export const pressed = ({ sys, dia }: Measures) => (sys && dia ? `${sys}/${dia}` : '');
export const distance = (metres: number) =>
  metres < 1000
    ? `${metres} m`
    : `${(metres / 1000).toLocaleString(undefined, { maximumFractionDigits: 2 })} km`;
export const water = (ml: number, { inCups, cups }: Pick<Prefs, 'inCups' | 'cups'>) => {
  const [cup = 250] = cups;
  if (!inCups) return `${Math.round(ml).toLocaleString()} ml`;
  const count = Math.round((ml * 10) / cup) / 10;
  return `${count.toLocaleString()} ${count === 1 ? 'cup' : 'cups'}`;
};
/** A name a person gave or an earlier version stored: "late-caffeine" reads as "Late caffeine". */
export const title = (name: string) => {
  const text = name.replaceAll('-', ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
};
export const moveWords = ({ kind, mins, metres }: Pick<Move, 'kind' | 'mins' | 'metres'>) =>
  [title(kind || 'Movement'), metres ? distance(metres) : '', mins ? length(mins) : '']
    .filter(Boolean)
    .join(' · ');
export const efforts = ['Easy', 'Steady', 'Hard'] as const;
export const flows = ['Spotting', 'Light', 'Medium', 'Heavy'] as const;
export const strengths = ['A little', 'Clearly', 'Strongly'] as const;

/** Beside what is usual for this person. There is no right length, so nothing is called poor. */
export function besideUsual(value: number, range: Usual | null) {
  if (!range) return '';
  const [low, high] = [length(range.low), length(range.high)];
  const span = low === high ? low : `${low} to ${high}`;
  if (value < range.low) return `Shorter than your usual ${span}`;
  if (value > range.high) return `Longer than your usual ${span}`;
  return `Within your usual ${span}`;
}
export function nightWords({ slept, bed, up }: Pick<Noted, 'slept' | 'bed' | 'up'>) {
  if (slept === null) return '';
  return bed && up ? `${clock(bed)} to ${clock(up)}` : 'Without times';
}
/** "Usually 23:20 to 6:50. Tuesday began 1 h 10 later." */
export function nightsFinding(
  nights: readonly (readonly [Day, Noted | undefined])[],
  usual: { bed: string; up: string; n: number } | null,
) {
  const known = nights.flatMap(([day, n]) => (n?.bed && n.up ? [{ day, bed: n.bed }] : []));
  if (!usual || usual.n < enough) {
    const slept = nights.filter(([, n]) => n?.slept).length;
    return slept ? `${slept} of ${nights.length} nights are noted.` : '';
  }
  const start = `Usually ${clock(usual.bed)} to ${clock(usual.up)}.`;
  const [far] = known
    .map(({ day, bed }) => ({ day, by: shift(usual.bed, bed) }))
    .sort((a, b) => Math.abs(b.by) - Math.abs(a.by));
  if (!far || Math.abs(far.by) < 30) return start;
  const name = format(far.day, undefined, { weekday: 'long' });
  return `${start} ${name} began ${length(Math.abs(far.by))} ${far.by > 0 ? 'later' : 'earlier'}.`;
}
/** Says what is known about one dose. A time that passed is not a fault, it is not noted. */
export function doseWords({ at, taken }: Dose, now: string | null) {
  if (taken !== null) return taken ? `Taken ${clock(taken)}` : 'Taken';
  if (!at) return now === null ? 'Not noted' : 'Any time today';
  return now === null || minuteOf(at) <= minuteOf(now) ? 'Not noted' : `Planned for ${clock(at)}`;
}
/** The day in a few words, for the River. Of measures, medicine and cycle it says only that they exist. */
export function dayWords(
  d: Noted,
  parts: { sleep: boolean; hydration: boolean; care: boolean; measures: boolean },
  prefs: Prefs,
) {
  const [first] = d.moves;
  const moved =
    d.moves.length > 1
      ? `${length(d.moved)} of movement`
      : first
        ? moveWords(first).replaceAll(' · ', ', ')
        : d.rest
          ? 'Rest day'
          : '';
  const slept = parts.sleep && d.slept !== null ? `${length(d.slept)} of sleep` : '';
  const drunk = parts.hydration && d.ml !== null ? `${water(d.ml, prefs)} of water` : '';
  const cared = parts.care && Object.values(d.meds).some((times) => times.length);
  const measured = parts.measures && Object.keys(d.m).length > 0;
  return [
    slept,
    moved,
    drunk,
    d.recovery ? `Felt: ${d.recovery.toLowerCase()}` : '',
    cared ? 'Care noted' : '',
    measured ? 'Measured' : '',
  ].filter(Boolean);
}
/** "71.4 kg on average, 0.3 less than a month ago." */
export function averageFinding(
  label: string,
  now: number | null,
  before: number | null,
  say: (v: number) => string,
) {
  if (now === null) return `No number for ${label.toLowerCase()} in the last seven days.`;
  const start = `${say(now)} on average over seven days`;
  if (before === null) return `${start}.`;
  if (say(now) === say(before)) return `${start}, the same as a month ago.`;
  return `${start}, ${say(Math.abs(now - before))} ${now < before ? 'less' : 'more'} than a month ago.`;
}
