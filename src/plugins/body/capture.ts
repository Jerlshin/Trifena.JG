import { base, change, put } from '@core/data/documents';
import type {
  CaptureCandidate,
  CaptureContext,
  CommitResult,
  SpaceContext,
} from '@core/plugins/types';

export function match(raw: string, { spaceType }: CaptureContext): CaptureCandidate | null {
  if (spaceType !== 'personal') return null;
  const sleepMatch = /^slept\s+(\d+(?:\.\d+)?)\s*h/i.exec(raw.trim());
  if (sleepMatch) {
    const hours = Number(sleepMatch[1]);
    return {
      pluginId: 'body',
      actionId: 'log-sleep',
      confidence: 0.96,
      previewTitle: `Logged ${hours}h sleep`,
      previewChips: [{ label: `${hours}h sleep`, tone: 'positive' }],
      parsedPayload: { sleepHours: hours },
    };
  }
  const moveMatch = /^(ran|walked|workout|cycled|swam|yoga)\s+(\d+)\s*m/i.exec(raw.trim());
  if (moveMatch) {
    const mins = Number(moveMatch[2]);
    const kind = moveMatch[1] ?? 'Workout';
    return {
      pluginId: 'body',
      actionId: 'log-move',
      confidence: 0.95,
      previewTitle: `${kind} · ${mins} min`,
      previewChips: [{ label: `${mins}m movement`, tone: 'positive' }],
      parsedPayload: { moveMins: mins, moveType: kind },
    };
  }
  return null;
}

export async function commit(
  ctx: SpaceContext,
  parsed: Record<string, unknown>,
): Promise<CommitResult> {
  if (!ctx.repo || ctx.spaceType !== 'personal') return { ok: false, why: 'This was not saved.' };
  const { getTodayLocalDate } = await import('@shared/dates/localDate');
  const day = getTodayLocalDate(ctx.timezone);
  const month = day.slice(0, 7);
  const path = `users/${ctx.viewerUid}/bodyRollups`;
  const prior = await ctx.repo.read<import('./Body').BodyMonth>(`${path}/${month}`);
  const old = prior?.marks?.[day] ?? {
    sleepHours: 0,
    moveMins: 0,
    moveType: 'Rest',
    water: 0,
    recovery: 'Steady',
    factors: [],
    note: '',
  };
  const nextMark = {
    ...old,
    ...(parsed.sleepHours ? { sleepHours: Number(parsed.sleepHours) } : {}),
    ...(parsed.moveMins ? { moveMins: old.moveMins + Number(parsed.moveMins) } : {}),
    ...(parsed.moveType ? { moveType: String(parsed.moveType) } : {}),
  };
  const doc = { ...base(month), marks: { [day]: nextMark } };
  await put(ctx.repo, [{ ...change(path, doc), mergeKey: day }]);

  return { ok: true, uri: '', label: String(parsed.title ?? '') };
}
