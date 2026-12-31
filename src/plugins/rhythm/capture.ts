import { makeItem } from '@core/data/item';
import { keep } from '@core/data/save';
import type {
  CaptureCandidate,
  CaptureContext,
  CommitResult,
  SpaceContext,
} from '@core/plugins/types';
import { isValidLocalDate } from '@shared/dates/localDate';

export function match(raw: string, { today }: CaptureContext): CaptureCandidate | null {
  const m = /^(?:countdown|event|cal):?\s+(.+?)(?:\s+(\d{4}-\d{2}-\d{2}))?$/i.exec(raw.trim());
  if (!m) return null;
  const title = (m[1] ?? '').trim();
  const date = m[2] && isValidLocalDate(m[2]) ? m[2] : today;
  const isCountdown = /^countdown/i.test(raw.trim());
  return {
    pluginId: 'rhythm',
    actionId: 'add-rhythm',
    confidence: 0.93,
    previewTitle: title,
    previewChips: [{ label: isCountdown ? 'Countdown' : 'Event', tone: 'accent' }, { label: date }],
    parsedPayload: { kind: isCountdown ? 'countdown' : 'event', title, date },
  };
}

export async function commit(
  ctx: SpaceContext,
  parsed: Record<string, unknown>,
): Promise<CommitResult> {
  const item = makeItem(
    ctx.viewerUid,
    {
      kind: parsed.kind === 'countdown' ? 'countdown' : 'event',
      title: String(parsed.title ?? 'Event'),
      date: String(parsed.date),
      body: '',
      tags: [],
      links: [],
      activity: { [String(parsed.date)]: 1 },
    },
    ctx.spaceType === 'circle',
  );
  return keep(ctx, 'rhythm', item);
}
