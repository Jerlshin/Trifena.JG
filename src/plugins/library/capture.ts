import { makeItem } from '@core/data/item';
import { keep } from '@core/data/save';
import type {
  CaptureCandidate,
  CaptureContext,
  CommitResult,
  SpaceContext,
} from '@core/plugins/types';

export function match(raw: string, { today }: CaptureContext): CaptureCandidate | null {
  const m = /^(?:read|book|watch|film|listen|podcast|course):?\s+(.+)$/i.exec(raw.trim());
  if (!m) return null;
  const title = (m[1] ?? '').trim();
  const verb = (raw.trim().split(/[\s:]/)[0] ?? '').toLowerCase();
  const mediaType =
    verb === 'watch' || verb === 'film'
      ? 'Film'
      : verb === 'listen' || verb === 'podcast'
        ? 'Podcast'
        : verb === 'course'
          ? 'Course'
          : 'Book';
  return {
    pluginId: 'library',
    actionId: 'add-library',
    confidence: 0.91,
    previewTitle: title,
    previewChips: [{ label: mediaType, tone: 'accent' }, { label: 'Library' }],
    parsedPayload: { title, mediaType, today },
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
      title: String(parsed.title ?? 'Untitled'),
      mediaType: (parsed.mediaType as 'Book') ?? 'Book',
      creator: '',
      status: 'Want',
      progress: 0,
      total: 100,
      unit: parsed.mediaType === 'Book' ? 'pages' : 'percent',
      rating: 0,
      mood: 'Reflective',
      quotes: [],
      body: '',
      tags: [],
      links: [],
      activity: { [day]: 1 },
    },
    ctx.spaceType === 'circle',
  );
  return keep(ctx, 'library', item);
}
