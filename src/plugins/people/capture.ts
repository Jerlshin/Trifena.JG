import { makeItem } from '@core/data/item';
import { keep } from '@core/data/save';
import type {
  CaptureCandidate,
  CaptureContext,
  CommitResult,
  SpaceContext,
} from '@core/plugins/types';

export function match(raw: string, { today }: CaptureContext): CaptureCandidate | null {
  const m = /^(?:person|gift for|called|met)\s+(.+)$/i.exec(raw.trim());
  if (!m) return null;
  const name = (m[1] ?? '').trim();
  return {
    pluginId: 'people',
    actionId: 'add-person',
    confidence: 0.88,
    previewTitle: name,
    previewChips: [{ label: 'People', tone: 'shared' }],
    parsedPayload: { title: name, today },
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
      title: String(parsed.title ?? 'Friend'),
      relationship: 'Close Friend',
      cadenceDays: 30,
      lastConnected: day,
      favorites: '',
      giftIdeas: [],
      body: '',
      tags: [],
      links: [],
      activity: { [day]: 1 },
    },
    ctx.spaceType === 'circle',
  );
  return keep(ctx, 'people', item);
}
