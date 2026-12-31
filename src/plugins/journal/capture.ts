import { change, put } from '@core/data/documents';
import type {
  CaptureCandidate,
  CaptureContext,
  CommitResult,
  SpaceContext,
} from '@core/plugins/types';

export function match(raw: string, { spaceType }: CaptureContext): CaptureCandidate | null {
  if (spaceType !== 'personal') return null;
  const m = /^mood\s*([1-5])(?:\s+energy\s*([1-5]))?(?:\s+(.+))?$/i.exec(raw.trim());
  if (!m) return null;
  const mood = Number(m[1]);
  const energy = m[2] ? Number(m[2]) : 0;
  const line = (m[3] ?? '').trim();
  return {
    pluginId: 'journal',
    actionId: 'quick-checkin',
    confidence: 0.96,
    previewTitle: line || `Mood ${mood}/5`,
    previewChips: [
      { label: `Mood ${mood}/5`, tone: 'positive' },
      ...(energy ? [{ label: `Energy ${energy}/5`, tone: 'accent' as const }] : []),
    ],
    parsedPayload: { mood, energy, line },
  };
}

export async function commit(
  ctx: SpaceContext,
  parsed: Record<string, unknown>,
): Promise<CommitResult> {
  if (!ctx.repo || ctx.spaceType !== 'personal') return { ok: false, why: 'This was not saved.' };
  const { blankDay, moodIndex } = await import('./engine');
  const { getTodayLocalDate } = await import('@shared/dates/localDate');
  const day = getTodayLocalDate(ctx.timezone);
  const path = `users/${ctx.viewerUid}/modules/journal/items`;
  const prior = await ctx.repo.read<import('@core/data/items').Item<import('./engine').DayPage>>(
    `${path}/${day}`,
  );
  const baseItem = prior ?? blankDay(ctx.viewerUid, day);
  const next = {
    ...baseItem,
    revision: (prior?.revision ?? 0) + 1,
    updatedAt: new Date().toISOString(),
    payload: {
      ...baseItem.payload,
      mood: Number(parsed.mood ?? baseItem.payload.mood),
      energy: Number(parsed.energy ?? 0) || baseItem.payload.energy,
      line: String(parsed.line ?? '').trim() || baseItem.payload.line,
    },
  };
  await put(ctx.repo, [
    change(path, next),
    ...moodIndex(
      path,
      next as unknown as import('@core/data/items').Item<{ title: string; body: string }>,
    ),
  ]);

  return { ok: true, uri: '', label: String(parsed.title ?? '') };
}
