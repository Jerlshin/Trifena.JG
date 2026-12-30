import { change, put } from '@core/data/documents';
import { makeItem } from '@core/data/items';
import { contentFields, live, rootOf } from '@core/plugins/live';
import type { TrifenaPluginManifest } from '@core/plugins/types';
import { isValidLocalDate } from '@shared/dates/localDate';
import { z } from 'zod';

export function home(spec: TrifenaPluginManifest): TrifenaPluginManifest {
  return live(
    {
      ...spec,
      defaultAreaId: 'home',
      sharingTier: 'circle_and_grant',
      subFeatures: [
        {
          key: 'chores',
          label: 'Chores & home maintenance rhythm',
          description: 'Cadence-based freshness meters for rooms, filters, and seasonal upkeep.',
          defaultEnabled: true,
        },
        {
          key: 'assets',
          label: 'Assets, warranties & QR labels',
          description: 'Store serial numbers, warranty dates, and printable QR item labels.',
          defaultEnabled: true,
        },
      ],
      payloadSchema: z.object({
        ...contentFields,
        kind: z.enum(['chore', 'asset']),
        room: z.string(),
        cadenceDays: z.number().int().positive().max(1825).optional(),
        lastDone: z.string().refine(isValidLocalDate).optional(),
        purchaseDate: z.string().optional(),
        warrantyUntil: z.string().optional(),
        serial: z.string().optional(),
        body: z.string(),
      }),
      dashboardQuery: () => ({ filter: { deletedAt: null }, size: 6 }),
      captureMatcher: {
        scoreInput(raw, { today }) {
          const m = /^(?:chore|maintenance|clean|home):?\s+(.+)$/i.exec(raw.trim());
          if (!m) return null;
          const title = (m[1] ?? '').trim();
          return {
            pluginId: 'home',
            actionId: 'add-chore',
            confidence: 0.9,
            previewTitle: title,
            previewChips: [{ label: 'Home upkeep', tone: 'accent' }, { label: 'Every 14d' }],
            parsedPayload: { title, today },
          };
        },
        lazyCommit: async () => async (ctx, parsed) => {
          if (!ctx.repo) return;
          const day = String(parsed.today ?? new Date().toISOString().slice(0, 10));
          const item = makeItem(
            ctx.viewerUid,
            {
              kind: 'chore',
              title: String(parsed.title ?? 'Home upkeep'),
              room: 'General',
              cadenceDays: 14,
              lastDone: day,
              body: '',
              tags: [],
              links: [],
              activity: { [day]: 1 },
            },
            ctx.spaceType === 'circle',
          );
          await put(ctx.repo, [change(`${rootOf(ctx)}/modules/home/items`, item)]);
        },
      },
    },
    {
      route: () => import('./Home'),
      widget: async () => ({ default: (await import('./Home')).Widget }),
      capture: async () => ({ default: (await import('./Home')).Capture }),
      label: 'Add chore or asset',
      insights: () => import('./insights'),
    },
  );
}
