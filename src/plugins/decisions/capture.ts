import { makeItem } from '@core/data/item';
import { keep } from '@core/data/save';
import type {
  CaptureCandidate,
  CaptureContext,
  CommitResult,
  SpaceContext,
} from '@core/plugins/types';
import { addDaysLocalDate, isValidLocalDate } from '@shared/dates/localDate';

export function match(raw: string, { today }: CaptureContext): CaptureCandidate | null {
  const m = /^(?:decide|decision|principle):?\s+(.+)$/i.exec(raw.trim());
  if (!m) return null;
  const title = (m[1] ?? '').trim();
  const isPrinciple = /^principle/i.test(raw.trim());
  return {
    pluginId: 'decisions',
    actionId: 'add-decision',
    confidence: 0.92,
    previewTitle: title,
    previewChips: [
      { label: isPrinciple ? 'Principle' : 'Decision', tone: 'accent' },
      ...(isPrinciple ? [] : [{ label: '90d review' }]),
    ],
    parsedPayload: { title, kind: isPrinciple ? 'principle' : 'decision', today },
  };
}

export async function commit(
  ctx: SpaceContext,
  parsed: Record<string, unknown>,
): Promise<CommitResult> {
  const day = String(parsed.today ?? new Date().toISOString().slice(0, 10));
  const kind = parsed.kind === 'principle' ? 'principle' : 'decision';
  const reviewDate =
    kind === 'decision' && isValidLocalDate(day) ? addDaysLocalDate(day, 90) : undefined;
  const item = makeItem(
    ctx.viewerUid,
    {
      kind,
      title: String(parsed.title ?? 'Decision'),
      context: '',
      options: [],
      chosen: '',
      assumptions: '',
      emotionalState: 'Calm',
      ...(reviewDate ? { reviewDate } : {}),
      status: 'Open',
      tags: [],
      links: [],
      activity: { [day]: 1 },
    },
    ctx.spaceType === 'circle',
  );
  return keep(ctx, 'decisions', item);
}
