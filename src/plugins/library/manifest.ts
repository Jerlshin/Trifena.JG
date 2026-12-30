import { change, put } from '@core/data/documents';
import { makeItem } from '@core/data/items';
import { contentFields, live, rootOf } from '@core/plugins/live';
import type { TrifenaPluginManifest } from '@core/plugins/types';
import { z } from 'zod';

export function library(spec: TrifenaPluginManifest): TrifenaPluginManifest {
  return live(
    {
      ...spec,
      defaultAreaId: 'growth',
      sharingTier: 'circle_and_grant',
      subFeatures: [
        {
          key: 'quotes',
          label: 'Commonplace quote highlights',
          description: 'Capture favorite quotes & page numbers inside each book or course.',
          defaultEnabled: true,
        },
        {
          key: 'moods',
          label: 'StoryGraph-style mood & pace tags',
          description: 'Tag works by reflective, adventurous, slow, or brisk pacing.',
          defaultEnabled: true,
        },
      ],
      payloadSchema: z.object({
        ...contentFields,
        mediaType: z.enum(['Book', 'Article', 'Podcast', 'Film', 'Course']),
        creator: z.string(),
        status: z.enum(['Want', 'In Progress', 'Finished', 'Shelved']),
        progress: z.number().int().nonnegative(),
        total: z.number().int().nonnegative(),
        unit: z.string(),
        rating: z.number().int().min(0).max(5),
        mood: z.string(),
        quotes: z.array(z.string()),
        finishedOn: z.string().optional(),
        body: z.string(),
      }),
      dashboardQuery: () => ({ filter: { deletedAt: null }, size: 6 }),
      captureMatcher: {
        scoreInput(raw, { today }) {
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
        },
        lazyCommit: async () => async (ctx, parsed) => {
          if (!ctx.repo) return;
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
          await put(ctx.repo, [change(`${rootOf(ctx)}/modules/library/items`, item)]);
        },
      },
    },
    {
      route: () => import('./Library'),
      widget: async () => ({ default: (await import('./Library')).Widget }),
      capture: async () => ({ default: (await import('./Library')).Capture }),
      label: 'Add to library',
      insights: () => import('./insights'),
    },
  );
}
