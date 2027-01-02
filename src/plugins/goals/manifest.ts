import { contentFields, live } from '@core/plugins/live';
import type { TrifenaPluginManifest } from '@core/plugins/types';
import { isValidLocalDate } from '@shared/dates/localDate';
import { z } from 'zod';
import { finished, glance, happened, soon } from './when';

const day = z.string().refine(isValidLocalDate, 'This is not a date.');
const whole = z.number().int();
export function goals(spec: TrifenaPluginManifest): TrifenaPluginManifest {
  return live(
    {
      ...spec,
      defaultAreaId: 'growth',
      sharingTier: 'circle_and_grant',
      subFeatures: [
        {
          key: 'horizons',
          label: 'Horizons',
          description: 'Sort goals by Quarter, Year or Life, and draw all of them on one line.',
          defaultEnabled: true,
        },
        {
          key: 'milestones',
          label: 'Milestones',
          description: 'Steps on the way, each with a date of its own if you like.',
          defaultEnabled: true,
        },
        {
          key: 'forecast',
          label: 'Forecast',
          description: 'Say between which two dates a goal is reached at the pace of late.',
          defaultEnabled: true,
        },
        {
          key: 'reviews',
          label: 'Reviews',
          description: 'Go through your goals once a month: keep, change, rest or let go.',
          defaultEnabled: true,
        },
      ],
      payloadSchema: z.object({
        ...contentFields,
        body: z.string(),
        horizon: z.enum(['Quarter', 'Year', 'Life']).optional(),
        start: day,
        due: day.nullable(),
        target: whole.nonnegative(),
        unit: z.string(),
        currency: z.string(),
        metric: z.object({ plugin: z.string(), id: z.string(), label: z.string() }).nullable(),
        progress: z.object({ value: whole, asOf: z.string(), base: whole.optional() }),
        milestones: z.array(
          z.object({
            id: z.string().max(40).optional(),
            title: z.string(),
            done: z.boolean(),
            due: day.optional(),
            doneOn: day.optional(),
          }),
        ),
        state: z.enum(['Active', 'Resting', 'Reached']),
        direction: z.enum(['up', 'down', 'keep']).optional(),
        from: whole.optional(),
        scale: z.union([z.literal(0), z.literal(1), z.literal(2)]).optional(),
        aim: whole.optional(),
        money: z.string().max(3).optional(),
        step: whole.optional(),
        perWeek: whole.positive('Say how much belongs into a week.').optional(),
        review: z.enum(['Monthly', 'Quarterly', 'None']).optional(),
        nextReview: day.optional(),
        reviewedOn: day.optional(),
        finish: z.object({ day, value: whole, line: z.string().max(1000).optional() }).optional(),
        restedOn: day.optional(),
        epoch: whole.optional(),
      }),
      soon,
      finished,
      happened,
      accepts: ['title', 'body', 'day', 'minorUnits', 'currency', 'tags', 'links'],
      dashboardQuery: () => ({
        filter: { deletedAt: null },
        size: glance,
        order: { by: 'payload.soon' },
      }),
    },
    {
      route: () => import('./Goals'),
      widget: async () => ({ default: (await import('./Goals')).Widget }),
      capture: async () => ({ default: (await import('./Goals')).Capture }),
      label: 'New goal',
      omnibox: () => import('./capture'),
      guide: () => import('./guide'),
      insights: () => import('./insights'),
    },
  );
}
