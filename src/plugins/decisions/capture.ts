import { makeItem } from '@core/data/item';
import { keep } from '@core/data/save';
import { featureEnabled } from '@core/plugins/live';
import type {
  CaptureCandidate,
  CaptureContext,
  CommitResult,
  SpaceContext,
} from '@core/plugins/types';
import { findDay, findTags, without } from '@shared/capture';
import { type LocalDateString as Day, getTodayLocalDate } from '@shared/dates/localDate';
import { blank, type DecisionEntry, dayName } from './engine';

const most = 140;
/** A question in one line: what it is about, and the day it wants an answer. */
export function questionOf(text: string, today: Day) {
  const tags = findTags(text);
  const day = findDay(text, today);
  const title = without(text, day, ...tags)
    // "by friday" leaves its first word behind when the day is read alone.
    .replace(/\s+(?:by|until|before|on)$/i, '')
    .trim();
  return {
    title: title.slice(0, most),
    tags: tags.map((t) => t.value),
    ...(day && day.value >= today ? { decideBy: day.value } : {}),
  };
}
export function match(raw: string, { today, settings }: CaptureContext): CaptureCandidate | null {
  const found = /^(decide|decision|principle)(?::\s*|\s+)(.+)$/i.exec(raw.trim());
  if (!found) return null;
  const [, word = '', rest = ''] = found;
  const colon = raw.trim().charAt(word.length) === ':';
  if (/^principle$/i.test(word)) {
    if (!featureEnabled(settings, 'principles')) return null;
    const tags = findTags(rest);
    const title = without(rest, ...tags).trim();
    if (!title) return null;
    return {
      pluginId: 'decisions',
      actionId: 'keep-principle',
      confidence: colon ? 0.94 : 0.7,
      previewTitle: title.slice(0, most),
      previewChips: [
        { label: 'Principle', tone: 'accent' },
        ...tags.map((t) => ({ label: `#${t.value}` })),
      ],
      parsedPayload: {
        kind: 'principle',
        title: title.slice(0, most),
        tags: tags.map((t) => t.value),
        // A long lesson does not fit a title. Nothing of it is lost.
        context: title.length > most ? title : '',
      },
    };
  }
  const { title, tags, decideBy } = questionOf(rest, today);
  if (!title) return null;
  return {
    pluginId: 'decisions',
    actionId: 'hold-question',
    confidence: colon ? 0.94 : /^decide$/i.test(word) ? 0.85 : 0.7,
    previewTitle: title,
    previewChips: [
      { label: 'Open question', tone: 'accent' },
      { label: decideBy ? `Decide by ${dayName(decideBy, today)}` : 'No date' },
      ...tags.map((t) => ({ label: `#${t}` })),
    ],
    parsedPayload: { kind: 'decision', title, tags, ...(decideBy ? { decideBy } : {}) },
  };
}

export async function commit(
  ctx: SpaceContext,
  parsed: Record<string, unknown>,
): Promise<CommitResult> {
  const { kind, title, tags, context, decideBy } = parsed as Partial<DecisionEntry>;
  const today = getTodayLocalDate(ctx.timezone);
  const principle = kind === 'principle';
  const payload = blank({
    kind: principle ? 'principle' : 'decision',
    title: String(title ?? '').trim(),
    context: context ?? '',
    tags: tags ?? [],
    activity: { [today]: 1 },
    ...(principle ? {} : { phase: 'weighing' as const, ...(decideBy ? { decideBy } : {}) }),
  });
  if (!payload.title) return { ok: false, why: 'Write a few words about it first.' };
  const item = makeItem(ctx.viewerUid, payload, ctx.spaceType === 'circle');
  return keep(ctx, 'decisions', item, {
    label: principle
      ? `Principle kept: ${payload.title}`
      : `${payload.title} · ${decideBy ? `decide by ${dayName(decideBy, today)}` : 'an open question'}`,
  });
}
