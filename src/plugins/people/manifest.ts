import { change, put } from '@core/data/documents';
import { makeItem } from '@core/data/items';
import { contentFields, live, rootOf } from '@core/plugins/live';
import type { TrifenaPluginManifest } from '@core/plugins/types';
import { isValidLocalDate } from '@shared/dates/localDate';
import { z } from 'zod';

export function people(spec: TrifenaPluginManifest): TrifenaPluginManifest {
  return live(
    {
      ...spec,
      defaultAreaId: 'us',
      sharingTier: 'circle_and_grant',
      subFeatures: [
        {
          key: 'warmth',
          label: 'Keep-in-touch warmth bars',
          description: 'Gentle freshness meters showing how long since you last connected.',
          defaultEnabled: true,
        },
        {
          key: 'gifts',
          label: 'Gift ideas vault',
          description: 'Keep thoughtful gift ideas per person all year.',
          defaultEnabled: true,
        },
      ],
      payloadSchema: z.object({
        ...contentFields,
        relationship: z.enum(['Family', 'Close Friend', 'Partner', 'Mentor', 'Community']),
        birthday: z.string().max(10).optional(),
        cadenceDays: z.number().int().positive().max(365),
        lastConnected: z.string().refine(isValidLocalDate),
        favorites: z.string(),
        giftIdeas: z.array(z.string()),
        body: z.string(),
      }),
      dashboardQuery: () => ({ filter: { deletedAt: null }, size: 6 }),
      captureMatcher: {
        scoreInput(raw, { today }) {
          const m = /^(?:person|gift for|called|met)\s+(.+)$/i.exec(raw.trim());
          if (!m) return null;
          const name = (m[1] ?? '').trim();
          return {
            pluginId: 'people',
            actionId: 'add-person',
            confidence: 0.88,
            previewTitle: name,
            previewChips: [{ label: 'People', tone: 'shared' }],
            parsedPayload: { title: name, today },
          };
        },
        lazyCommit: async () => async (ctx, parsed) => {
          if (!ctx.repo) return;
          const day = String(parsed.today ?? new Date().toISOString().slice(0, 10));
          const item = makeItem(
            ctx.viewerUid,
            {
              title: String(parsed.title ?? 'Friend'),
              relationship: 'Close Friend',
              cadenceDays: 30,
              lastConnected: day,
              favorites: '',
              giftIdeas: [],
              body: '',
              tags: [],
              links: [],
              activity: { [day]: 1 },
            },
            ctx.spaceType === 'circle',
          );
          await put(ctx.repo, [change(`${rootOf(ctx)}/modules/people/items`, item)]);
        },
      },
    },
    {
      route: () => import('./People'),
      widget: async () => ({ default: (await import('./People')).Widget }),
      capture: async () => ({ default: (await import('./People')).Capture }),
      label: 'Add a person',
      insights: () => import('./insights'),
    },
  );
}
