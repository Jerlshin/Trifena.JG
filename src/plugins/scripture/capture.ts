import { makeItem } from '@core/data/item';
import { keep } from '@core/data/save';
import type { CaptureCandidate, CommitResult, SpaceContext } from '@core/plugins/types';

export function match(raw: string): CaptureCandidate | null {
  const text = raw.trim();
  const m = /^([1-3]?\s*[a-z]{2,15})\.?\s+(\d{1,3}):(\d{1,3})(?:[-–](\d{1,3}))?$/i.exec(text);
  if (!m) return null;
  return {
    pluginId: 'scripture',
    actionId: 'keep-verse',
    confidence: 0.94,
    previewTitle: `Keep ${text}`,
    previewChips: [{ label: 'Scripture', tone: 'accent' }],
    parsedPayload: { raw: text },
  };
}

export async function commit(
  ctx: SpaceContext,
  parsed: Record<string, unknown>,
): Promise<CommitResult> {
  const { parsePassage, label } = await import('./engine');
  const passage = parsePassage(String(parsed.raw ?? ''));
  if (!passage) return { ok: false, why: 'This was not saved.' };
  const today = new Date().toISOString().slice(0, 10);
  const item = makeItem(
    ctx.viewerUid,
    {
      ...passage,
      kind: 'verse',
      title: label(passage),
      translation:
        typeof localStorage !== 'undefined'
          ? (localStorage.getItem('trifena.translation') ?? '')
          : '',
      text: '',
      body: '',
      codes: [],
      tags: [],
      links: [],
      activity: { [today]: 1 },
    },
    ctx.spaceType === 'circle',
  );
  return keep(ctx, 'scripture', item);
}
