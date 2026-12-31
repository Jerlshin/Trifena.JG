import { makeItem } from '@core/data/item';
import { keep } from '@core/data/save';
import type {
  CaptureCandidate,
  CaptureContext,
  CommitResult,
  SpaceContext,
} from '@core/plugins/types';

export function match(raw: string, { today }: CaptureContext): CaptureCandidate | null {
  const m = /^(?:buy|grocery|groceries|wishlist|wish):?\s+(.+)$/i.exec(raw.trim());
  if (!m) return null;
  const title = (m[1] ?? '').trim();
  const isWish = /^wish/i.test(raw.trim());
  return {
    pluginId: 'hearth',
    actionId: 'add-hearth',
    confidence: 0.92,
    previewTitle: title,
    previewChips: [{ label: isWish ? 'Wishlist' : 'Groceries', tone: 'shared' }],
    parsedPayload: { title, kind: isWish ? 'wishlist' : 'grocery', today },
  };
}

export async function commit(
  ctx: SpaceContext,
  parsed: Record<string, unknown>,
): Promise<CommitResult> {
  const day = String(parsed.today ?? new Date().toISOString().slice(0, 10));
  const kind = parsed.kind === 'wishlist' ? 'wishlist' : 'grocery';
  const item = makeItem(
    ctx.viewerUid,
    {
      kind,
      title: String(parsed.title ?? 'Item'),
      ...(kind === 'grocery'
        ? { aisle: 'Pantry', checked: false }
        : { recipientUid: ctx.viewerUid }),
      body: '',
      tags: [],
      links: [],
      activity: { [day]: 1 },
    },
    ctx.spaceType === 'circle',
  );
  return keep(ctx, 'hearth', item);
}
