import { contentFields, live } from '@core/plugins/live';
import type { TrifenaPluginManifest } from '@core/plugins/types';
import { isValidLocalDate } from '@shared/dates/localDate';
import { z } from 'zod';
import { finished, happened, soon } from './timing';

const count = z.number().int().nonnegative();
const day = z.string().refine(isValidLocalDate, 'this day does not exist');
const flag = (key: string, label: string, description: string, defaultEnabled = true) => ({
  key,
  label,
  description,
  defaultEnabled,
});
const repeat = z.object({
  n: count.positive(),
  unit: z.enum(['day', 'week', 'month', 'year']),
  days: z.array(count.max(6)).optional(),
  last: z.literal(true).optional(),
  after: z.literal(true).optional(),
  nth: z.object({ week: z.number().int(), day: count.max(6) }).optional(),
  months: z.array(count).optional(),
  until: day.optional(),
  count: count.positive().optional(),
});
const planFields = {
  ...contentFields,
  body: z.string(),
  canon: z.union([z.literal(73), z.literal(66)]),
  books: z.array(z.string()),
  days: count.positive(),
  start: day,
  done: count,
  read: count.optional(),
  from: count.optional(),
  paused: z.literal(true).optional(),
  membersDone: z.record(count).optional(),
};
export function scripture(spec: TrifenaPluginManifest): TrifenaPluginManifest {
  return live(
    {
      ...spec,
      defaultAreaId: 'faith',
      sharingTier: 'circle_and_grant',
      subFeatures: [
        flag('plans', 'Reading plans', 'Show self-paced waiting reading plans.'),
        flag(
          'memory',
          'Verse memory studio',
          'Practise verses you choose, after longer and longer pauses.',
        ),
        flag(
          'prayers',
          'Prayer & intercession list',
          'Track active and answered prayers privately or in a circle.',
        ),
        flag(
          'record',
          'Reading record',
          'Note what was read on which day, and show it on a shelf.',
        ),
        flag(
          'seasons',
          'Seasons of the church year',
          'Show the name of the season, calculated from the date of Easter.',
          false,
        ),
      ],
      payloadSchema: z.discriminatedUnion('kind', [
        z.object({
          ...contentFields,
          kind: z.literal('verse'),
          book: z.string(),
          chapter: count,
          verse: count,
          toChapter: count,
          toVerse: count,
          translation: z.string(),
          text: z.string(),
          body: z.string(),
          reflections: z
            .array(z.object({ id: z.string(), day, text: z.string(), by: z.string() }))
            .optional(),
          codes: z.array(z.string()),
          why: z.record(z.string()).optional(),
          chain: z.string().optional(),
          places: z.record(z.number().finite()).optional(),
          learn: z.boolean().optional(),
          memoryBy: z
            .record(z.object({ level: count, next: day, last: day.optional(), reviews: count }))
            .optional(),
          memory: z.object({ level: count, nextReview: day, reviews: count }).optional(),
          conflictOf: z.string().optional(),
        }),
        z.object({ ...planFields, kind: z.literal('plan') }),
        z.object({ ...planFields, kind: z.literal('path') }),
        z.object({
          ...contentFields,
          kind: z.literal('prayer'),
          body: z.string(),
          status: z.enum(['Active', 'Answered']),
          answeredOn: day.optional(),
          answer: z.string().optional(),
          updates: z.array(z.object({ id: z.string(), day, text: z.string() })).optional(),
          person: contentFields.links.element.optional(),
          every: repeat.optional(),
          since: day.optional(),
          prayed: day.optional(),
        }),
      ]),
      dashboardQuery: () => ({
        filter: { deletedAt: null },
        size: 3,
        order: { by: 'payload.soon' },
        rest: 0,
      }),
      soon,
      finished,
      happened,
      onlyLogs: true,
      accepts: ['title', 'body', 'tags', 'links'],
      commands: async () => ({ default: (await import('./Keep')).Commands }),
    },
    {
      route: () => import('./Scripture'),
      widget: async () => ({ default: (await import('./Widgets')).Daily }),
      widgets: [
        {
          widgetId: 'scripture.reading',
          title: 'Reading Plan',
          description: 'The next portion of your plan, whenever you are ready for it.',
          defaultSize: '1x1',
          lazyComponent: async () => ({ default: (await import('./Widgets')).Reading }),
        },
      ],
      capture: async () => ({ default: (await import('./Keep')).Capture }),
      label: 'Keep a verse',
      omnibox: () => import('./capture'),
      guide: () => import('./guide'),
      insights: () => import('./insights'),
    },
  );
}
