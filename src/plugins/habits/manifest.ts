import { contentFields, live } from '@core/plugins/live';
import type { TrifenaPluginManifest } from '@core/plugins/types';
import { isValidLocalDate } from '@shared/dates/localDate';
import { z } from 'zod';

const day = z.string().refine(isValidLocalDate);
const amount = z.number().finite();
/** When it is wanted and how much of it: on the habit, and on each period of its past. */
const rule = {
  goal: amount.nonnegative(),
  minGoal: amount.nonnegative().optional(),
  schedule: z.enum(['Daily', 'Weekdays', 'Weekly quota', 'Every N days']),
  interval: z.number().int().positive(),
  days: z.array(z.number().int().min(0).max(6)),
  perMonth: z.number().int().min(1).max(31).optional(),
};

export function habits(spec: TrifenaPluginManifest): TrifenaPluginManifest {
  return live(
    {
      ...spec,
      defaultAreaId: 'health',
      sharingTier: 'circle_and_grant',
      subFeatures: [
        {
          key: 'anchors',
          label: 'Group by time of day',
          description: 'Organize daily check-ins into Morning, Afternoon, Evening, and Anytime.',
          defaultEnabled: true,
        },
        {
          key: 'matrix',
          label: '7/14-day habit matrix',
          description: 'Show the compact multi-day grid beneath today’s checklist.',
          defaultEnabled: true,
        },
        {
          key: 'cues',
          label: 'Habit stacking cues',
          description: 'Show “After…, I will…” implementation intention hints.',
          defaultEnabled: true,
        },
        {
          key: 'lowBattery',
          label: 'Low-Battery minimum targets',
          description: 'Automatically soften targets when Low-Battery Mode is active.',
          defaultEnabled: true,
        },
        {
          key: 'strength',
          label: 'Strength',
          description:
            'Show how settled a habit is, from 0 to 100. Switched off, graphs show the plain share.',
          defaultEnabled: true,
        },
        {
          key: 'timers',
          label: 'Timers',
          description: 'Start, pause and stop a clock for habits that are measured in minutes.',
          defaultEnabled: true,
        },
      ],
      payloadSchema: z.object({
        title: z.string(),
        mode: z.enum(['Binary', 'Limit', 'Target', 'Routine']),
        ...rule,
        unit: z.string(),
        steps: z.array(z.string()),
        start: day,
        anchor: z.string(),
        area: z.string(),
        areaId: z.string().optional(),
        cue: z.string(),
        state: z.enum(['Active', 'Paused', 'Archived']),
        summary: z.boolean(),
        vacationUntil: day.optional(),
        rank: amount.optional(),
        by: amount.int().positive().optional(),
        stepIds: z.array(z.string()).optional(),
        periods: z
          .array(z.object({ from: day, ...rule }))
          .max(40)
          .optional(),
        breaks: z
          .array(z.object({ from: day, to: day.optional(), reason: z.string().max(80).optional() }))
          .max(40)
          .optional(),
        links: contentFields.links.optional(),
      }),
      accepts: ['title', 'links'],
      // The ring and the totals others see need every active habit, and few people keep many.
      dashboardQuery: () => ({ filter: { 'payload.state': 'Active', deletedAt: null }, size: 40 }),
      commands: async () => ({ default: (await import('./Today')).Commands }),
    },
    {
      omnibox: () => import('./capture'),
      insights: () => import('./insights'),
      route: () => import('./Habits'),
      widget: async () => ({ default: (await import('./Today')).Widget }),
      capture: async () => ({ default: (await import('./Today')).Capture }),
      label: 'Log a habit',
    },
  );
}
