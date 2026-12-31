import { makeItem } from '@core/data/item';
import { keep } from '@core/data/save';
import type { CaptureCandidate, CommitResult, SpaceContext } from '@core/plugins/types';

export function match(raw: string): CaptureCandidate | null {
  const trimmed = raw.trim();
  if (trimmed.length < 3) return null;
  // Anything else becomes a note as well, once no other module recognises it.
  const asked = /^(?:note|jot|idea)(?::|\s)\s*/i.exec(trimmed)?.[0];
  const clean = trimmed.slice(asked?.length ?? 0);
  if (!asked || !clean) return null;
  return {
    pluginId: 'notes',
    actionId: 'quick-note',
    confidence: 0.92,
    previewTitle: clean.slice(0, 60),
    previewChips: [{ label: 'Note', tone: 'accent' }],
    parsedPayload: { title: clean.split('\n')[0]?.slice(0, 70) || 'Note', body: clean },
  };
}

export async function commit(
  ctx: SpaceContext,
  parsed: Record<string, unknown>,
): Promise<CommitResult> {
  const { note } = await import('./engine');
  const day = new Date().toISOString().slice(0, 10);
  const payload = note(
    String(parsed.title ?? 'Note'),
    String(parsed.body ?? ''),
    day,
    ctx.index ?? [],
  );
  const item = makeItem(ctx.viewerUid, payload, ctx.spaceType === 'circle');
  return keep(ctx, 'notes', item);
}
