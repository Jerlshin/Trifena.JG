import { makeItem } from '@core/data/item';
import { keep } from '@core/data/save';
import type {
  CaptureCandidate,
  CaptureContext,
  CommitResult,
  SpaceContext,
} from '@core/plugins/types';

export function match(raw: string, { today }: CaptureContext): CaptureCandidate | null {
  const m = /^(?:chore|maintenance|clean|home):?\s+(.+)$/i.exec(raw.trim());
  if (!m) return null;
  const title = (m[1] ?? '').trim();
  return {
    pluginId: 'home',
    actionId: 'add-chore',
    confidence: 0.9,
    previewTitle: title,
    previewChips: [{ label: 'Home upkeep', tone: 'accent' }, { label: 'Every 14d' }],
    parsedPayload: { title, today },
  };
}

export async function commit(
  ctx: SpaceContext,
  parsed: Record<string, unknown>,
): Promise<CommitResult> {
  const day = String(parsed.today ?? new Date().toISOString().slice(0, 10));
  const item = makeItem(
    ctx.viewerUid,
    {
      kind: 'chore',
      title: String(parsed.title ?? 'Home upkeep'),
      room: 'General',
      cadenceDays: 14,
      lastDone: day,
      body: '',
      tags: [],
      links: [],
      activity: { [day]: 1 },
    },
    ctx.spaceType === 'circle',
  );
  return keep(ctx, 'home', item);
}
