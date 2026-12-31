import { entryId } from '@core/data/documents';
import { entityUri } from '@core/links/types';
import type {
  CaptureCandidate,
  CaptureContext,
  CommitResult,
  SpaceContext,
} from '@core/plugins/types';
import {
  type Found,
  findClocks,
  findDay,
  findDistance,
  findHours,
  findSpan,
  without,
} from '@shared/capture';
import {
  type LocalDateString as Day,
  formatLocalDate as format,
  isValidLocalDate,
} from '@shared/dates/localDate';
import {
  type BodyMonth,
  type Move,
  movePatch,
  night,
  type Patch,
  read,
  sleepPatch,
  takingBack,
  waterPatch,
} from './engine';
import { pathOf, saveDay } from './marks';
import { type Feature, has, type Measure, measures, type Prefs, prefsOf } from './prefs';
import { clock, kilos, length, moveWords, plain, water } from './words';

/** What a line says, before anyone has agreed to it. */
type Said =
  | { what: 'sleep'; bed: string; up: string }
  | { what: 'sleep'; minutes: number }
  | { what: 'nap'; minutes: number }
  | { what: 'move'; move: Omit<Move, 'id'> }
  | { what: 'water'; ml: number }
  | { what: 'measure'; measure: Measure; values: number[] };
const needs: Record<Said['what'], Feature | null> = {
  sleep: 'sleep',
  nap: 'sleep',
  move: null,
  water: 'hydration',
  measure: 'measures',
};
const longest = 16 * 60;

/** Words that carry nothing. With anything else left over, part of the line would be lost. */
const filler = /\b(?:i|for|from|about|around|last night|of|a|my|was|is|today)\b|[.,!·]/gi;
const nothingElse = (rest: string) => !rest.replace(filler, '').trim();

function sleepIn(rest: string, day: Day, tz: string): Said | null {
  const times = findClocks(rest);
  if (times) {
    const { from: bed, to: up } = times.value;
    const minutes = night(day, bed, up, tz);
    if (!minutes || minutes > longest || !nothingElse(without(rest, times))) return null;
    return { what: 'sleep', bed, up };
  }
  const found = findHours(rest);
  if (!found || found.value > longest || !nothingElse(without(rest, found))) return null;
  return { what: 'sleep', minutes: found.value };
}
const verbs: [RegExp, string][] = [
  [/^ran\b/i, 'Run'],
  [/^walked\b/i, 'Walk'],
  [/^(?:cycled|biked)\b/i, 'Cycle'],
  [/^swam\b/i, 'Swim'],
  [/^hiked\b/i, 'Hike'],
  [/^yoga\b/i, 'Yoga'],
  [/^(?:stretched|mobility)\b/i, 'Mobility'],
  [/^(?:strength|lifted weights)\b/i, 'Strength'],
  [/^(?:workout|worked out|trained)\b/i, 'Workout'],
];
/** "walk" and "run" may be plans. A name someone gave themselves is no such everyday word. */
const everyday = /^(?:walk|run|cycle|swim|hike)$/i;
const shortKm = /(?<![\d.,])(\d{1,3})(?:[.,](\d))?\s?k(?![\p{L}\p{N}])/iu;
function moveIn(text: string, { kinds }: Prefs): Said | null {
  const lower = text.toLowerCase();
  const verb = verbs.find(([word]) => word.test(text));
  const own = kinds.find(
    (k) => !everyday.test(k) && lower.startsWith(`${k.toLowerCase()} `) && k.length > 2,
  );
  const lead = verb ? (verb[0].exec(text)?.[0] ?? '') : (own ?? '');
  if (!lead) return null;
  // The name someone uses for it, when they have one.
  const kind = own ?? kinds.find((k) => k === verb?.[1]) ?? verb?.[1] ?? '';
  let rest = text.slice(lead.length);
  const k = shortKm.exec(rest);
  const far: Found<number> | null = k
    ? {
        value: Number(k[1]) * 1000 + Number(k[2] ?? 0) * 100,
        start: k.index,
        end: k.index + k[0].length,
        text: k[0],
      }
    : findDistance(rest);
  rest = without(rest, far);
  const long = findSpan(rest);
  if (!far && !long) return null;
  rest = without(rest, long);
  const effort = /\b(easy|hard)\b/i.exec(rest)?.[1]?.toLowerCase();
  if (!nothingElse(rest.replace(/\b(?:easy|hard|in)\b/gi, ''))) return null;
  return {
    what: 'move',
    move: {
      kind,
      mins: long?.value ?? 0,
      ...(far ? { metres: far.value } : {}),
      ...(effort ? { effort: effort === 'easy' ? 1 : 3 } : {}),
    },
  };
}
const drunk =
  /^(?:(?:i\s+)?drank|drink|water|\+)\s*(?:(\d{1,4}(?:[.,]\d{1,2})?)\s*(ml|cl|l|litres?|liters?|glass(?:es)?|cups?)|(an?|one|two|three|four)\s+(glass(?:es)?|cups?))(?:\s+(?:of\s+)?water)?$/i;
const counts: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4 };
function waterIn(text: string, { cups }: Prefs): Said | null {
  const hit = drunk.exec(text.replace(/[.!\s]+$/, ''));
  if (!hit) return null;
  const [, digits, unit = '', word = ''] = hit;
  const count = digits ? Number(digits.replace(',', '.')) : (counts[word.toLowerCase()] ?? 0);
  const each = /^ml/i.test(unit) ? 1 : /^cl/i.test(unit) ? 10 : /^l/i.test(unit) ? 1000 : cups[0];
  const ml = Math.round(count * (each ?? 0));
  return ml >= 10 && ml <= 5000 ? { what: 'water', ml } : null;
}
const units = String.raw`(\d{2,3}(?:[.,]\d{1,2})?)`;
const readings: [Measure, RegExp][] = [
  [
    'weight',
    new RegExp(`^(?:weight|weighed|i weigh)\\s+${units}\\s*(kg|kilos?|lbs?|pounds?)?$`, 'i'),
  ],
  ['pulse', /^(?:resting\s+)?pulse\s+(\d{2,3})(?:\s*bpm)?$/i],
  ['pressure', /^(?:bp|blood pressure)\s+(\d{2,3})\s*(?:\/|over)\s*(\d{2,3})(?:\s*mmhg)?$/i],
  ['temperature', new RegExp(`^(?:temperature|temp|fever)\\s+${units}\\s*(?:°\\s*)?(c|f)?$`, 'i')],
];
const inRange = (measure: Measure, value: number) =>
  value >= measures[measure].low && value <= measures[measure].high;
function measureIn(text: string, prefs: Prefs): Said | null {
  for (const [measure, pattern] of readings) {
    const [, first = '', second = ''] = pattern.exec(text) ?? [];
    if (!first || !prefs.measures.includes(measure)) continue;
    const value = Number(first.replace(',', '.'));
    if (measure === 'pressure') {
      const [sys, dia] = [value, Number(second)];
      return dia < sys && dia >= 30 && inRange(measure, sys)
        ? { what: 'measure', measure, values: [sys, dia] }
        : null;
    }
    // A pound is 0.45359237 kg by definition.
    const whole =
      measure === 'weight'
        ? Math.round(value * (/^(?:lb|pound)/i.test(second) ? 45.359237 : 100))
        : measure === 'temperature'
          ? Math.round(/^f/i.test(second) ? ((value - 32) * 50) / 9 : value * 10)
          : value;
    return inRange(measure, whole) ? { what: 'measure', measure, values: [whole] } : null;
  }
  return null;
}

function sayIt(said: Said, prefs: Prefs): [title: string, value: string] {
  if (said.what === 'sleep')
    return 'bed' in said
      ? ['Sleep', `${clock(said.bed)} to ${clock(said.up)}`]
      : ['Sleep', length(said.minutes)];
  if (said.what === 'nap') return ['Nap', length(said.minutes)];
  if (said.what === 'water') return ['Water', `+${water(said.ml, { ...prefs, inCups: false })}`];
  if (said.what === 'move') return ['Movement', moveWords(said.move)];
  const { label, unit, places } = measures[said.measure];
  const [first = 0, second] = said.values;
  if (said.measure === 'weight') return [label, kilos(first)];
  return [label, second ? `${first}/${second} ${unit}` : `${plain(first, places)} ${unit}`];
}
const dayWords = (day: Day, today: Day) => (day === today ? 'Today' : format(day));

export function match(raw: string, ctx: CaptureContext): CaptureCandidate | null {
  const { today, spaceType, settings, timezone, weekStart } = ctx;
  if (spaceType !== 'personal') return null;
  const text = raw.trim();
  const prefs = prefsOf(settings);
  const named = findDay(text, today, { past: true, weekStart });
  const day = named?.value ?? today;
  // Something still ahead is a plan, and plans belong elsewhere.
  if (day > today) return null;
  const line = named ? without(text, named) : text;
  const slept = /^(?:i\s+)?slept\b/i.exec(line)?.[0];
  const nap = /^(?:nap|napped)\b/i.exec(line)?.[0];
  let said: Said | null = null;
  if (slept) said = sleepIn(line.slice(slept.length), day, timezone);
  else if (nap) {
    const found = findSpan(line.slice(nap.length));
    if (found && nothingElse(without(line.slice(nap.length), found)))
      said = { what: 'nap', minutes: found.value };
  } else said = waterIn(line, prefs) ?? measureIn(line, prefs) ?? moveIn(line, prefs);
  if (!said) return null;
  const need = needs[said.what];
  if (need && !has(settings, need)) return null;
  const [title, value] = sayIt(said, prefs);
  return {
    pluginId: 'body',
    actionId: `log-${said.what}`,
    confidence: 0.96,
    previewTitle: `${title} · ${value}`,
    previewChips: [
      { label: value, tone: 'positive' },
      { label: said.what === 'sleep' ? `Night to ${format(day)}` : dayWords(day, today) },
      { label: 'Only you' },
    ],
    parsedPayload: { day, ...said },
  };
}

export async function commit(
  ctx: SpaceContext,
  parsed: Record<string, unknown>,
): Promise<CommitResult> {
  const { repo, viewerUid: uid, settings, timezone } = ctx;
  const refused: CommitResult = { ok: false, why: 'This was not saved.' };
  if (!repo || ctx.readOnly || ctx.spaceType !== 'personal' || ctx.spaceId !== uid) return refused;
  const day = String(parsed.day);
  const said = parsed as unknown as Said;
  if (!isValidLocalDate(day) || !(said.what in needs)) return refused;
  const need = needs[said.what];
  if (need && !has(settings, need)) return { ok: false, why: 'This part of Body is turned off.' };
  const prefs = prefsOf(settings);
  const path = `${pathOf(uid)}/${day.slice(0, 7)}`;
  // Water and movement add to what is there, so the day has to be known. The rest stands by itself.
  const adds = said.what === 'water' || said.what === 'move';
  let month: BodyMonth | null = null;
  try {
    month = await repo.read<BodyMonth>(path);
  } catch {
    if (adds)
      return { ok: false, why: 'This day has not arrived yet. Try again once you are online.' };
  }
  const raw = month?.marks?.[day] ?? {};
  const now = read(raw);
  let patch: Patch | null = null;
  if (said.what === 'sleep')
    patch = sleepPatch(day, 'bed' in said ? said : { minutes: said.minutes }, timezone);
  else if (said.what === 'nap') patch = { nap: said.minutes };
  else if (said.what === 'water') patch = waterPatch((now.ml ?? 0) + said.ml);
  else if (said.what === 'move') patch = movePatch([...now.moves, { ...said.move, id: entryId() }]);
  else {
    const [first = 0, second] = said.values;
    patch = { m: { [measures[said.measure].field]: first, ...(second ? { dia: second } : {}) } };
  }
  if (!patch) return refused;
  const given = patch;
  await saveDay(repo, uid, day, patch, month);
  const [title, value] = sayIt(said, prefs);
  return {
    ok: true,
    uri: entityUri(`users/${uid}`, 'body', 'day', day),
    label: `${title} · ${value} · ${format(day)}`,
    undo: async () => {
      const last = await repo.read<BodyMonth>(path);
      await saveDay(repo, uid, day, takingBack(last?.marks?.[day], raw, given), last);
    },
  };
}
