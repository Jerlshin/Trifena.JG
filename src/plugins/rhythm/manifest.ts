import { contentFields, live } from '@core/plugins/live';
import type { TrifenaPluginManifest } from '@core/plugins/types';
import { isValidLocalDate, isValidTimezone } from '@shared/dates/localDate';
import { z } from 'zod';
import { glance, soon } from './when';

const day = z.string().refine(isValidLocalDate, 'This is not a date.');
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'This is not a time.');
const every = z.object({
  n: z.number().int().min(1).max(999),
  unit: z.enum(['day', 'week', 'month', 'year']),
  days: z.array(z.number().int().min(0).max(6)).max(7).optional(),
  last: z.literal(true).optional(),
  after: z.literal(true).optional(),
  nth: z
    .object({
      week: z.union([z.number().int().min(1).max(5), z.literal(-1)]),
      day: z.number().int().min(0).max(6),
    })
    .optional(),
  months: z.array(z.number().int().min(1).max(12)).max(12).optional(),
  until: day.optional(),
  count: z.number().int().min(1).max(5000).optional(),
});

export function rhythm(spec: TrifenaPluginManifest): TrifenaPluginManifest {
  return live(
    {
      ...spec,
      defaultAreaId: 'growth',
      sharingTier: 'circle_and_grant',
      subFeatures: [
        {
          key: 'week',
          label: 'Week and month',
          description: 'Draw the week by the hour and the month as a page. The list of days stays.',
          defaultEnabled: true,
        },
        {
          key: 'sources',
          label: 'Days from your other rooms',
          description: 'Show due tasks, trips, bills and birthdays beside your own events.',
          defaultEnabled: true,
        },
        {
          key: 'blocks',
          label: 'Time blocks',
          description: 'Set hours aside for something, and see where booked hours went.',
          defaultEnabled: true,
        },
        {
          key: 'countdowns',
          label: 'Countdowns',
          description: 'Count the days to a trip, an anniversary or an exam, or since one.',
          defaultEnabled: true,
        },
        {
          key: 'ics',
          label: 'Calendar files',
          description: 'Bring .ics files in and take them out. No live connection to a calendar.',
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
        end: clock.optional(),
        endDate: day.optional(),
        tz: z.string().max(80).refine(isValidTimezone, 'This time zone is not known.').optional(),
        own: z.object({ date: day, time: clock }).optional(),
        place: z.string().max(2000, 'Its place is too long to keep.').optional(),
        url: z.string().max(4000, 'Its link is too long to keep.').optional(),
        who: z.record(z.enum(['yes', 'maybe', 'no'])).optional(),
        every: every.optional(),
        anchor: z.number().int().min(1).max(31).optional(),
        skip: z.array(day).max(200, 'A series can leave out at most 200 dates.').optional(),
        split: z.string().max(400).optional(),
        replaces: day.optional(),
        alarm: z.number().int().optional(),
        uid: z.string().max(1000, 'Its calendar name is too long to keep.').optional(),
        since: z.boolean().optional(),
      }),
      soon,
      accepts: ['title', 'body', 'day', 'endDay', 'at', 'minutes', 'tags', 'links', 'url'],
      dashboardQuery: () => ({
        filter: { deletedAt: null },
        size: glance,
        order: { by: 'payload.soon' },
      }),
    },
    {
      route: () => import('./Rhythm'),
      widget: async () => ({ default: (await import('./Rhythm')).Widget }),
      capture: async () => ({ default: (await import('./Rhythm')).Capture }),
      label: 'New event',
      omnibox: () => import('./capture'),
      guide: () => import('./guide'),
      insights: () => import('./insights'),
    },
  );
}
