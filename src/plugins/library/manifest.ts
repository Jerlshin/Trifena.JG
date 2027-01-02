import { contentFields, live } from '@core/plugins/live';
import type { TrifenaPluginManifest } from '@core/plugins/types';
import { z } from 'zod';
import { finished, glance, happened, kept, nearest, soon } from './work';

const flag = (key: string, label: string, description: string) => ({
  key,
  label,
  description,
  defaultEnabled: true,
});
const reference = contentFields.links.element;

export function library(spec: TrifenaPluginManifest): TrifenaPluginManifest {
  return live(
    {
      ...spec,
      defaultAreaId: 'growth',
      sharingTier: 'circle_and_grant',
      subFeatures: [
        flag('quotes', 'Quotes', 'Lines worth keeping, with their page and a remark of your own.'),
        flag('moods', 'Moods', 'Whether a work is reflective, practical, restful and so on.'),
        flag(
          'sessions',
          'Reading days',
          'How much you read on which day, your pace, the time left and a timer.',
        ),
        flag('borrowed', 'Borrowed works', 'Who a work belongs to and when it goes back.'),
      ],
      payloadSchema: z.object({
        ...contentFields,
        mediaType: z.enum(kept),
        kindOf: z.enum(Object.keys(nearest) as [keyof typeof nearest]).optional(),
        creator: z.string(),
        status: z.enum(['Want', 'In Progress', 'Finished', 'Shelved']),
        progress: z.number().int().nonnegative(),
        total: z.number().int().nonnegative(),
        unit: z.string(),
        rating: z.number().int().min(0).max(5),
        mood: z.string(),
        quotes: z.array(z.string()),
        quoteList: z
          .array(
            z.object({
              id: z.string(),
              text: z.string(),
              page: z.number().int().nonnegative().optional(),
              remark: z.string().optional(),
              day: z.string().optional(),
              who: z.string().optional(),
            }),
          )
          .optional(),
        startedOn: z.string().optional(),
        finishedOn: z.string().optional(),
        finishedYear: z.number().int().optional(),
        times: z.number().int().nonnegative().optional(),
        since: z.string().optional(),
        rank: z.number().finite().optional(),
        season: z.number().int().positive().optional(),
        episode: z.number().int().positive().optional(),
        by: reference.optional(),
        why: z.string().optional(),
        borrowed: z.object({ from: z.string(), until: z.string().optional() }).optional(),
        link: z.string().optional(),
        body: z.string(),
      }),
      dashboardQuery: () => ({
        filter: { 'payload.status': 'In Progress', deletedAt: null },
        size: glance,
      }),
      soon,
      finished,
      happened,
      accepts: ['title', 'body', 'tags', 'links', 'url'],
    },
    {
      route: () => import('./Library'),
      widget: async () => ({ default: (await import('./Widget')).Widget }),
      capture: async () => ({ default: (await import('./Form')).Capture }),
      label: 'Add to library',
      omnibox: () => import('./capture'),
      guide: () => import('./guide'),
      insights: () => import('./insights'),
    },
  );
}
