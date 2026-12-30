import { base, change, put } from '@core/data/documents';
import { contentFields, live } from '@core/plugins/live';
import type { TrifenaPluginManifest } from '@core/plugins/types';
import { z } from 'zod';

export function body(spec: TrifenaPluginManifest): TrifenaPluginManifest {
  return live(
    {
      ...spec,
      defaultAreaId: 'health',
      sharingTier: 'personal_only',
      subFeatures: [
        {
          key: 'sleep',
          label: 'Sleep tracking',
          description: 'Log sleep hours & quality into monthly rollups (correlates in Insights!).',
          defaultEnabled: true,
        },
        {
          key: 'hydration',
          label: 'Hydration counter',
          description: 'Quick +1 water glass tracker.',
          defaultEnabled: true,
        },
        {
          key: 'care',
          label: 'Care, meds & symptom factors',
          description: 'Track supplements, meds, or Bearable-style symptom tags.',
          defaultEnabled: true,
        },
      ],
      payloadSchema: z.object({
        ...contentFields,
        kind: z.enum(['workout', 'care']),
        category: z.string(),
        targetMins: z.number().int().nonnegative(),
        body: z.string(),
      }),
      standalone: true,
      dashboardQuery: () => ({ filter: {}, size: 0 }),
      captureMatcher: {
        scoreInput(raw, { spaceType }) {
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
        },
        lazyCommit: async () => async (ctx, parsed) => {
          if (!ctx.repo || ctx.spaceType !== 'personal') return;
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
        },
      },
    },
    {
      route: () => import('./Body'),
      widget: async () => ({ default: (await import('./Body')).Widget }),
      capture: async () => ({ default: (await import('./Body')).Capture }),
      label: 'Log body & care',
      insights: () => import('./insights'),
    },
  );
}
