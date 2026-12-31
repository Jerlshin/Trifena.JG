import { makeItem } from '@core/data/item';
import { keep } from '@core/data/save';
import type {
  CaptureCandidate,
  CaptureContext,
  CommitResult,
  SpaceContext,
} from '@core/plugins/types';

export function match(raw: string, { today }: CaptureContext): CaptureCandidate | null {
  const asked = /^task\s+/i.exec(raw.trim())?.[0];
  const trimmed = raw.trim().slice(asked?.length ?? 0);
  if (trimmed.length < 2) return null;
  const hasDate = /\b(today|tomorrow|next\s+\w+|in\s+\d+d|\d{4}-\d{2}-\d{2})\b/i.test(trimmed);
  const high = /!(high|urgent|1)\b/i.test(trimmed);
  const repeat = /\bevery\s+(day|week|month)\b/i.exec(trimmed)?.[0];
  const tags = [...trimmed.matchAll(/#([a-z0-9_-]+)/gi)].map((x) => x[1] ?? '');
  const cleanTitle = trimmed
    .replace(/#[a-z0-9_-]+/gi, '')
    .replace(/!(high|low|normal|urgent|[1-3])\b/gi, '')
    .trim();
  if (!cleanTitle || !(asked || hasDate || high || repeat || tags.length)) return null;
  const chips: Array<{
    label: string;
    tone?: 'accent' | 'shared' | 'warning' | 'positive';
  }> = [];
  if (hasDate) chips.push({ label: 'Scheduled', tone: 'accent' });
  if (high) chips.push({ label: 'High priority', tone: 'warning' });
  if (repeat) chips.push({ label: repeat });
  for (const t of tags.slice(0, 2)) chips.push({ label: `#${t}` });
  return {
    pluginId: 'tasks',
    actionId: 'add-task',
    confidence: asked ? 0.95 : 0.85,
    previewTitle: cleanTitle,
    previewChips: chips,
    parsedPayload: { raw: trimmed, today },
  };
}

export async function commit(
  ctx: SpaceContext,
  parsed: Record<string, unknown>,
): Promise<CommitResult> {
  const { parse } = await import('./engine');
  const day = String(parsed.today ?? new Date().toISOString().slice(0, 10));
  const taskPayload = parse(
    String(parsed.raw ?? ''),
    day as import('@shared/dates/localDate').LocalDateString,
  );
  const item = makeItem(ctx.viewerUid, taskPayload, ctx.spaceType === 'circle');
  return keep(ctx, 'tasks', item);
}
