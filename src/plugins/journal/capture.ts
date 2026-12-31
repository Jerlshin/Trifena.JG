import { emitCoreEvent } from '@core/automations/engine';
import { entryId } from '@core/data/documents';
import { entityUri } from '@core/links/types';
import { featureEnabled } from '@core/plugins/live';
import type {
  CaptureCandidate,
  CaptureContext,
  CommitResult,
  SpaceContext,
} from '@core/plugins/types';
import { getTodayLocalDate } from '@shared/dates/localDate';
import {
  clockIn,
  type DayPage,
  energies,
  isSaid,
  type Moment,
  momentSize,
  momentsOf,
  moods,
  pageSize,
  setMoment,
  withoutMoment,
} from './engine';
import { changeDay, changeSeen } from './page';

/** "4", "4/5" or one of the five names. Never part of a longer number such as 45 or 4.5. */
const level = (names: readonly string[]) =>
  `([1-5]|${names.join('|')})(?:\\s*/\\s*5)?(?![\\w%:/]|[.,]\\d)`;
const start = new RegExp(`^mood\\s*:?\\s*${level(moods)}`, 'i');
const energyNext = new RegExp(`^[\\s,;·]*(?:and\\s+)?energy\\s*:?\\s*${level(energies)}`, 'i');
const energyAlone = /^energy\s*:?\s*([1-5])(?:\s*\/\s*5)?\s*$/i;
const thanks = /^(?:grateful|thankful)\s+(?:for|that)\s+(\S[\s\S]*)$/i;
const numberOf = (word: string, names: readonly string[]) =>
  Number(word) || names.findIndex((n) => n.toLowerCase() === word.toLowerCase()) + 1;

export function match(
  raw: string,
  { spaceType, settings }: Pick<CaptureContext, 'spaceType' | 'settings'>,
): CaptureCandidate | null {
  if (spaceType !== 'personal') return null;
  const text = raw.trim();
  const base = { pluginId: 'journal', actionId: 'quick-checkin' };
  const [, reason] = thanks.exec(text) ?? [];
  if (reason) {
    if (!featureEnabled(settings, 'gratitude')) return null;
    const line = reason.trim();
    if (line.length > 280) return null;
    return {
      ...base,
      confidence: 0.9,
      previewTitle: line,
      previewChips: [{ label: 'Grateful for, today', tone: 'positive' }],
      parsedPayload: { thanks: line },
    };
  }
  const rated = featureEnabled(settings, 'energy');
  const first = start.exec(text);
  const alone = rated && !first ? energyAlone.exec(text) : null;
  if (!first && !alone) return null;
  const word = first?.[1] ?? '';
  let rest = text.slice(first?.[0].length ?? text.length);
  const second = first && rated ? energyNext.exec(rest) : null;
  if (second) rest = rest.slice(second[0].length);
  // "Mood low lights" is about lamps. A name only counts where the line ends or a pause follows it.
  if (!Number(word) && first && !second && rest && !/^\s*[,;.·–—-]\s/.test(rest)) return null;
  const line = rest.replace(/^[\s,;.·–—-]+/, '').trim();
  if (line.length > momentSize) return null;
  const mood = first ? numberOf(word, moods) : 0;
  const energy = numberOf(second?.[1] ?? alone?.[1] ?? '', energies);
  return {
    ...base,
    confidence: 0.96,
    previewTitle: line || 'How it is right now',
    previewChips: [
      ...(mood
        ? [{ label: `Mood ${moods[mood - 1]?.toLowerCase()}`, tone: 'positive' as const }]
        : []),
      ...(energy
        ? [{ label: `Energy ${energies[energy - 1]?.toLowerCase()}`, tone: 'accent' as const }]
        : []),
      { label: featureEnabled(settings, 'moments') ? 'A moment on today’s page' : 'Today’s page' },
    ],
    parsedPayload: { mood, energy, line },
  };
}

/** The first of the three lines that is free. Undefined when all are taken. */
function thank(page: DayPage, text: string): DayPage | undefined {
  const lines = [0, 1, 2].map((i) => page.gratitude[i] ?? '');
  const free = lines.findIndex((line) => !line.trim());
  if (free < 0) return;
  return { ...page, gratitude: lines.map((line, i) => (i === free ? text : line)) };
}
/** Without moments a day has one mood and one line. A line already there stays the first one. */
function oneOfDay(page: DayPage, { mood, energy, text = '' }: Omit<Moment, 'id' | 'at'>) {
  const [known = { id: 'day', at: '' } as Moment] = momentsOf(page);
  const line = [known.text, text].filter((t) => t?.trim()).join('\n');
  const fits = line.length <= momentSize;
  // What does not fit on the line goes to the page. Nothing is cut off.
  const body = fits ? page.body : [page.body.trimEnd(), text].filter(Boolean).join('\n');
  if (body.length > pageSize) return;
  const next = setMoment(page, {
    ...known,
    mood: mood || known.mood,
    energy: energy || known.energy,
    text: fits ? line : known.text,
  });
  return next && { ...next, body };
}

export async function commit(
  ctx: SpaceContext,
  parsed: Record<string, unknown>,
): Promise<CommitResult> {
  if (!ctx.repo || ctx.spaceType !== 'personal' || ctx.spaceId !== ctx.viewerUid)
    return { ok: false, why: 'The Journal is only in your own space.' };
  const day = getTodayLocalDate(ctx.timezone);
  const at = clockIn(ctx.timezone);
  const root = `users/${ctx.viewerUid}`;
  const desk = { repo: ctx.repo, uid: ctx.viewerUid, root, index: ctx.index ?? [] };
  const uri = entityUri(root, 'journal', 'items', day);
  if (typeof parsed.thanks === 'string') {
    const text = parsed.thanks;
    const kept = await changeSeen(desk, day, (p) => thank(p, text));
    if (!kept.done) return { ok: false, why: 'Today’s page has its three lines already.' };
    const undo = () =>
      void kept.back((p) => ({ ...p, gratitude: p.gratitude.map((g) => (g === text ? '' : g)) }));
    return { ok: true, uri, label: `Grateful for ${text}`, undo };
  }
  const moment: Moment = {
    id: entryId(),
    at,
    mood: Number(parsed.mood) || 0,
    energy: Number(parsed.energy) || 0,
    text: String(parsed.line ?? ''),
  };
  if (!isSaid(moment)) return { ok: false, why: 'There was nothing to keep.' };
  const separate = featureEnabled(ctx.settings, 'moments');
  let before: DayPage | undefined;
  let after: DayPage | undefined;
  const add = (p: DayPage) => {
    before = p;
    after = separate ? setMoment(p, moment) : oneOfDay(p, moment);
    return after;
  };
  // A moment joins whatever is there. One line for the whole day has to know the line before it.
  const kept = separate ? changeDay(desk, day, add) : await changeSeen(desk, day, add);
  if (!kept.done)
    return {
      ok: false,
      why: separate ? 'Today’s page is full. It holds 24 moments.' : 'Today’s page is full.',
    };
  // Numbers only. What was written stays on the page.
  emitCoreEvent({
    event: 'journal.checkin_saved',
    pluginId: 'journal',
    itemId: day,
    day,
    data: { mood: moment.mood, energy: moment.energy },
  });
  const said = [
    moment.mood && `Mood ${moods[moment.mood - 1]?.toLowerCase()}`,
    moment.energy && `energy ${energies[moment.energy - 1]?.toLowerCase()}`,
  ].filter(Boolean);
  const words = said.join(', ') || 'Your words';
  const [was] = before ? momentsOf(before) : [];
  return {
    ok: true,
    uri,
    label: `${words.charAt(0).toUpperCase()}${words.slice(1)} · ${separate ? `today at ${at}` : 'today'}`,
    undo: () =>
      void kept.back((p) => {
        if (separate) return withoutMoment(p, moment.id);
        const back = was ? setMoment(p, was) : withoutMoment(p, 'day');
        // Words added to the page go too, unless someone has written there since.
        return back && before && p.body === after?.body ? { ...back, body: before.body } : back;
      }),
  };
}
