import { change, put } from '@core/data/documents';
import { makeItem } from '@core/data/items';
import { contentFields, live, rootOf } from '@core/plugins/live';
import type { TrifenaPluginManifest } from '@core/plugins/types';
import { isValidLocalDate } from '@shared/dates/localDate';
import { z } from 'zod';

export function rhythm(spec: TrifenaPluginManifest): TrifenaPluginManifest {
  return live(
    {
      ...spec,
      defaultAreaId: 'growth',
      sharingTier: 'circle_and_grant',
      subFeatures: [
        {
          key: 'countdowns',
          label: 'Milestone countdowns',
          description: 'Show day-by-day countdowns to trips, anniversaries, and exams.',
          defaultEnabled: true,
        },
        {
          key: 'ics',
          label: 'Calendar (.ics) import & export',
          description: 'Import or export standard calendar files offline.',
          defaultEnabled: true,
        },
      ],
      payloadSchema: z.object({
        ...contentFields,
        kind: z.enum(['event', 'countdown', 'timeblock']),
        date: z.string().refine(isValidLocalDate),
        time: z.string().max(10).optional(),
        durationMins: z.number().int().positive().max(1440).optional(),
        repeatYearly: z.boolean().optional(),
        body: z.string(),
      }),
      dashboardQuery: () => ({ filter: { deletedAt: null }, size: 6 }),
      captureMatcher: {
        scoreInput(raw, { today }) {
          const m = /^(?:countdown|event|cal):?\s+(.+?)(?:\s+(\d{4}-\d{2}-\d{2}))?$/i.exec(
            raw.trim(),
          );
          if (!m) return null;
          const title = (m[1] ?? '').trim();
          const date = m[2] && isValidLocalDate(m[2]) ? m[2] : today;
          const isCountdown = /^countdown/i.test(raw.trim());
          return {
            pluginId: 'rhythm',
            actionId: 'add-rhythm',
            confidence: 0.93,
            previewTitle: title,
            previewChips: [
              { label: isCountdown ? 'Countdown' : 'Event', tone: 'accent' },
              { label: date },
            ],
            parsedPayload: { kind: isCountdown ? 'countdown' : 'event', title, date },
          };
        },
        lazyCommit: async () => async (ctx, parsed) => {
          if (!ctx.repo) return;
          const item = makeItem(
            ctx.viewerUid,
            {
              kind: parsed.kind === 'countdown' ? 'countdown' : 'event',
              title: String(parsed.title ?? 'Event'),
              date: String(parsed.date),
              body: '',
              tags: [],
              links: [],
              activity: { [String(parsed.date)]: 1 },
            },
            ctx.spaceType === 'circle',
          );
          await put(ctx.repo, [change(`${rootOf(ctx)}/modules/rhythm/items`, item)]);
        },
      },
    },
    {
      route: () => import('./Rhythm'),
      widget: async () => ({ default: (await import('./Rhythm')).Widget }),
      capture: async () => ({ default: (await import('./Rhythm')).Capture }),
      label: 'Add event or countdown',
      insights: () => import('./insights'),
    },
  );
}
