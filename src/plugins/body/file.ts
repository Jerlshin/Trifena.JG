import { collect, type Documents, put } from '@core/data/documents';
import type { Item } from '@core/data/items';
import { parseCsv, toCsv } from '@shared/csv';
import { type LocalDateString as Day, isValidLocalDate } from '@shared/dates/localDate';
import {
  type BodyMonth,
  type Care,
  type Noted,
  night,
  type Patch,
  read,
  sleepPatch,
  timeOf,
} from './engine';
import { dayChange, pathOf } from './marks';
import { measures } from './prefs';
import { distance, title } from './words';

// ---- Out ----

const number = (value: number | undefined, places: number) =>
  value === undefined ? '' : (value / 10 ** places).toFixed(places);
/** One line for every day with a record, with plain numbers that any spreadsheet reads. */
export async function exportDays(repo: Documents, uid: string) {
  const [months, items] = await Promise.all([
    collect<BodyMonth>(repo, pathOf(uid)),
    collect<Item<Care>>(repo, `users/${uid}/modules/body/items`),
  ]);
  const names = new Map(items.map((i) => [i.id, i.payload.title]));
  const rows = months
    .flatMap((m) => Object.entries(m.marks))
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([day, mark]) => {
      const d = read(mark);
      return [
        day,
        d.bed ?? '',
        d.up ?? '',
        d.slept ?? '',
        d.quality ?? '',
        d.woke ?? '',
        d.nap ?? '',
        d.moved || '',
        d.moves
          .map((m) =>
            [
              title(m.kind || 'Movement'),
              m.mins ? `${m.mins} min` : '',
              m.metres ? distance(m.metres) : '',
            ]
              .filter(Boolean)
              .join(' '),
          )
          .join('; '),
        d.ml ?? '',
        d.recovery ?? '',
        d.factors.join('; '),
        Object.entries(d.sym)
          .map(([name, n]) => `${name} ${n}`)
          .join('; '),
        number(d.m.kg100, 2),
        d.m.pulse ?? '',
        d.m.sys ?? '',
        d.m.dia ?? '',
        number(d.m.temp10, 1),
        Object.entries(d.meds)
          .filter(([, times]) => times.length)
          .map(([id, times]) => `${names.get(id) ?? id} ${times.join(' ')}`)
          .join('; '),
        d.lifts
          .map((l) => `${l.x} ${l.sets.map((s) => `${s.reps}x${s.kg10 / 10}kg`).join(' ')}`)
          .join('; '),
        d.flow ?? '',
        d.note,
      ];
    });
  if (!rows.length) return [];
  const header = [
    'date',
    'bed',
    'up',
    'sleep_min',
    'sleep_quality_1_5',
    'times_awake',
    'nap_min',
    'movement_min',
    'movement',
    'water_ml',
    'recovery',
    'factors',
    'symptoms_1_3',
    'weight_kg',
    'pulse_bpm',
    'systolic_mmhg',
    'diastolic_mmhg',
    'temperature_c',
    'care_taken',
    'sets',
    'flow_0_3',
    'note',
  ];
  return [{ filename: 'body-days.csv', csvContent: toCsv(header, rows) }];
}

// ---- In ----

export const fields = {
  day: 'Date',
  weight: 'Weight',
  sleep: 'Length of sleep',
  bed: 'Fell asleep',
  up: 'Got up',
} as const;
export type Field = keyof typeof fields;
export type Columns = Partial<Record<Field, number>>;
export interface Table {
  header: string[];
  rows: string[][];
}
/** A file from a scale or a watch holds a few thousand lines. Anything larger is something else. */
export const largest = 5_000_000;
/** Days written in one go. A year fits, and a day of the free plan is not used up. */
export const most = 400;

const known: [Field, RegExp][] = [
  ['up', /\b(?:woke|wake|waking|end|ended|got up|up|until|ende|aufgewacht)\b/i],
  ['bed', /\b(?:bed ?time|bed|start|started|begin|fell asleep|from|beginn|eingeschlafen)\b/i],
  ['weight', /\b(?:weight|body ?mass|gewicht|kg|lbs?|kilos?)\b/i],
  ['sleep', /\b(?:sleep|slept|asleep|duration|hours|schlaf|schlafdauer|dauer)\b/i],
  ['day', /\b(?:date|day|datum|tag|time|zeit)\b/i],
];
const words = (name: string) =>
  name.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_()[\]/-]+/g, ' ');
export function openTable(text: string): Table | null {
  const [header, ...rows] = parseCsv(text);
  if (!header || header.length < 2 || !rows.length) return null;
  return { header: header.map((h) => h.trim()), rows };
}
/** Which column holds what, from its name. The first that fits each field, and each column once. */
export function guess({ header }: Table): Columns {
  const found: Columns = {};
  header.forEach((name, i) => {
    const [field] =
      known.find(([f, word]) => found[f] === undefined && word.test(words(name))) ?? [];
    if (field) found[field] = i;
  });
  return found;
}
export const inPounds = (name = '') => /\b(?:lbs?|pounds?)\b/i.test(words(name));

export type Order = 'day' | 'month';
const slashed = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})\b/;
const isoDay = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/;
/** Whether the day or the month comes first. Null when every date in the file reads both ways. */
export function orderOf(cells: readonly string[]): Order | null {
  let sure: Order | null = null;
  let open = false;
  for (const cell of cells) {
    const [, a, b] = slashed.exec(cell.trim()) ?? [];
    if (!a) continue;
    if (Number(a) > 12) return 'day';
    if (Number(b) > 12) sure = 'month';
    else if (a !== b) open = true;
  }
  return sure ?? (open ? null : 'day');
}
function dayIn(cell: string, order: Order): Day | null {
  const text = cell.trim();
  const iso = isoDay.exec(text);
  const other = slashed.exec(text);
  const [y, m, d] = iso
    ? [iso[1], iso[2], iso[3]]
    : other
      ? order === 'day'
        ? [other[3], other[2], other[1]]
        : [other[3], other[1], other[2]]
      : [];
  if (!y || !m || !d) return null;
  const day = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  return isValidLocalDate(day) ? (day as Day) : null;
}
function clockIn(cell: string) {
  const [, h, m, half] =
    /(?:^|[\sT])(\d{1,2}):(\d{2})(?::\d{2})?(?:\.\d+)?\s*([ap]m)?/i.exec(cell) ?? [];
  if (!h || !m) return null;
  const hour = half ? (Number(h) % 12) + (/^p/i.test(half) ? 12 : 0) : Number(h);
  return hour < 24 && Number(m) < 60 ? timeOf(hour * 60 + Number(m)) : null;
}
/** "7:30", "7 h 30 min", "7,5" hours or "450" minutes. */
function lengthIn(cell: string) {
  const text = cell.trim().toLowerCase();
  const [, h = '', m = ''] =
    /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(text) ??
    /^(\d{1,2})\s*h(?:ours?|rs?|r)?\s*(?:(\d{1,2})\s*(?:m|min|minutes)?)?$/.exec(text) ??
    [];
  const plain = Number(text.replace(',', '.').replace(/\s*(?:h|hours?|hrs?|min(?:utes)?|m)$/, ''));
  const minutes = h ? Number(h) * 60 + Number(m) : plain > 24 ? plain : plain * 60;
  return Number.isFinite(minutes) && minutes > 0 && minutes <= 1440 ? Math.round(minutes) : null;
}
function kilosIn(cell: string, pounds: boolean) {
  const value = Number(
    cell
      .trim()
      .replace(',', '.')
      .replace(/\s*(?:kg|lbs?)$/i, ''),
  );
  const kg100 = Math.round(value * (pounds ? 45.359237 : 100));
  const { low, high } = measures.weight;
  return kg100 >= low && kg100 <= high ? kg100 : null;
}

export interface Line {
  day: Day;
  kg100?: number;
  minutes?: number;
  bed?: string;
  up?: string;
}
export interface Read {
  /** One for each day, oldest first. */
  days: Line[];
  /** Lines without a day or without any number that makes sense. */
  unread: number;
}
/** What the file says about each day. A night belongs to the day it ends on, the longest one counts. */
export function linesOf(
  { rows }: Table,
  columns: Columns,
  { order, pounds, today }: { order: Order; pounds: boolean; today: Day },
): Read {
  const days = new Map<Day, Line>();
  const at = (row: string[], field: Field) => {
    const i = columns[field];
    return i === undefined ? '' : (row[i] ?? '').trim();
  };
  let unread = 0;
  for (const row of rows) {
    // A full date beside the time of getting up is more exact than the date of the line.
    const day = dayIn(at(row, 'up'), order) ?? dayIn(at(row, 'day') || at(row, 'bed'), order);
    const kg100 = kilosIn(at(row, 'weight') || '-', pounds);
    const [bed, up] = [clockIn(at(row, 'bed')), clockIn(at(row, 'up'))];
    const timed = day && bed && up ? night(day, bed, up) : null;
    const minutes = timed ?? lengthIn(at(row, 'sleep') || '-');
    if (!day || day > today || (kg100 === null && minutes === null)) {
      unread += 1;
      continue;
    }
    const line: Line = days.get(day) ?? { day };
    if (kg100 !== null) line.kg100 = kg100;
    if (minutes !== null && minutes > (line.minutes ?? 0)) {
      line.minutes = minutes;
      delete line.bed;
      delete line.up;
      if (timed && bed && up) Object.assign(line, { bed, up });
    }
    days.set(day, line);
  }
  return { days: [...days.values()].sort((a, b) => (a.day < b.day ? -1 : 1)), unread };
}
/** Only what the day does not say yet, unless the file is to win. Null when nothing is new. */
export function linePatch(line: Line, now: Noted, replace: boolean): Patch | null {
  const { day, kg100, minutes, bed, up } = line;
  const patch: Patch = {};
  if (kg100 !== undefined && kg100 !== now.m.kg100 && (replace || now.m.kg100 === undefined))
    patch.m = { kg100 };
  const same = minutes === now.slept && (bed ?? null) === now.bed && (up ?? null) === now.up;
  if (minutes && !same && (replace || now.slept === null))
    Object.assign(patch, sleepPatch(day, bed && up ? { bed, up } : { minutes }));
  return Object.keys(patch).length ? patch : null;
}
/** Twenty days at a time, so a lost connection never leaves a day half written. */
export async function writeLines(
  repo: Documents,
  uid: string,
  patches: readonly { day: Day; patch: Patch }[],
  months: ReadonlyMap<string, BodyMonth>,
  progress: (done: number) => void,
) {
  for (let i = 0; i < patches.length; i += 20) {
    const some = patches.slice(i, i + 20);
    await put(
      repo,
      some.map(({ day, patch }) => dayChange(uid, day, patch, months.get(day.slice(0, 7)))),
    );
    progress(i + some.length);
  }
}
