import { change, put } from '@core/data/documents';
import { makeItem } from '@core/data/items';
import { contentFields, live, rootOf } from '@core/plugins/live';
import type { TrifenaPluginManifest } from '@core/plugins/types';
import { z } from 'zod';

export function hearth(spec: TrifenaPluginManifest): TrifenaPluginManifest {
  return live(
    {
      ...spec,
      defaultAreaId: 'home',
      sharingTier: 'circle_and_grant',
      subFeatures: [
        {
          key: 'groceries',
          label: 'Shared groceries list',
          description: 'Aisle-grouped shopping list with 1-tap check-off.',
          defaultEnabled: true,
        },
        {
          key: 'meals',
          label: 'Weekly meals & recipes',
          description: 'Plan weekly meals and send ingredients to groceries in one tap.',
          defaultEnabled: true,
        },
        {
          key: 'wishlists',
          label: 'Secret gift wishlists',
          description:
            'In circles, others can secretly claim gifts without the recipient seeing who.',
          defaultEnabled: true,
        },
      ],
      payloadSchema: z.object({
        ...contentFields,
        kind: z.enum(['grocery', 'recipe', 'wishlist']),
        aisle: z.string().optional(),
        checked: z.boolean().optional(),
        dayOfWeek: z.string().optional(),
        ingredients: z.array(z.string()).optional(),
        recipientUid: z.string().optional(),
        url: z.string().optional(),
        priceHint: z.string().optional(),
        revealAt: z.string().optional(),
        body: z.string(),
      }),
      dashboardQuery: () => ({ filter: { deletedAt: null }, size: 8 }),
      captureMatcher: {
        scoreInput(raw, { today }) {
          const m = /^(?:buy|grocery|groceries|wishlist|wish):?\s+(.+)$/i.exec(raw.trim());
          if (!m) return null;
          const title = (m[1] ?? '').trim();
          const isWish = /^wish/i.test(raw.trim());
          return {
            pluginId: 'hearth',
            actionId: 'add-hearth',
            confidence: 0.92,
            previewTitle: title,
            previewChips: [{ label: isWish ? 'Wishlist' : 'Groceries', tone: 'shared' }],
            parsedPayload: { title, kind: isWish ? 'wishlist' : 'grocery', today },
          };
        },
        lazyCommit: async () => async (ctx, parsed) => {
          if (!ctx.repo) return;
          const day = String(parsed.today ?? new Date().toISOString().slice(0, 10));
          const kind = parsed.kind === 'wishlist' ? 'wishlist' : 'grocery';
          const item = makeItem(
            ctx.viewerUid,
            {
              kind,
              title: String(parsed.title ?? 'Item'),
              ...(kind === 'grocery'
                ? { aisle: 'Pantry', checked: false }
                : { recipientUid: ctx.viewerUid }),
              body: '',
              tags: [],
              links: [],
              activity: { [day]: 1 },
            },
            ctx.spaceType === 'circle',
          );
          await put(ctx.repo, [change(`${rootOf(ctx)}/modules/hearth/items`, item)]);
        },
      },
    },
    {
      route: () => import('./Hearth'),
      widget: async () => ({ default: (await import('./Hearth')).Widget }),
      capture: async () => ({ default: (await import('./Hearth')).Capture }),
      label: 'Add grocery, meal or wish',
      insights: () => import('./insights'),
    },
  );
}
