import { change, put } from '@core/data/documents';
import { makeItem } from '@core/data/items';
import { contentFields, live, rootOf } from '@core/plugins/live';
import type { TrifenaPluginManifest } from '@core/plugins/types';
import { addDaysLocalDate, isValidLocalDate } from '@shared/dates/localDate';
import { z } from 'zod';

export function decisions(spec: TrifenaPluginManifest): TrifenaPluginManifest {
  return live(
    {
      ...spec,
      defaultAreaId: 'growth',
      sharingTier: 'circle_only',
      subFeatures: [
        {
          key: 'reviews',
          label: 'Scheduled outcome reviews',
          description: 'Resurface past decisions on their review date to capture honest lessons.',
          defaultEnabled: true,
        },
        {
          key: 'principles',
          label: 'Personal & shared principles',
          description: 'Keep a concise ledger of operating principles you live by.',
          defaultEnabled: true,
        },
      ],
      payloadSchema: z.object({
        ...contentFields,
        kind: z.enum(['decision', 'principle']),
        context: z.string(),
        options: z.array(z.string()),
        chosen: z.string(),
        assumptions: z.string(),
        emotionalState: z.string(),
        reviewDate: z.string().refine(isValidLocalDate).optional(),
        outcome: z.string().optional(),
        lessons: z.string().optional(),
        status: z.enum(['Open', 'Reviewed']),
      }),
      dashboardQuery: () => ({ filter: { deletedAt: null }, size: 5 }),
      captureMatcher: {
        scoreInput(raw, { today }) {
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
        },
        lazyCommit: async () => async (ctx, parsed) => {
          if (!ctx.repo) return;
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
          await put(ctx.repo, [change(`${rootOf(ctx)}/modules/decisions/items`, item)]);
        },
      },
    },
    {
      route: () => import('./Decisions'),
      widget: async () => ({ default: (await import('./Decisions')).Widget }),
      capture: async () => ({ default: (await import('./Decisions')).Capture }),
      label: 'Log a decision',
      insights: () => import('./insights'),
    },
  );
}
