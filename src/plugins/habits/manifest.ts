import { live } from '@core/plugins/live';
import type { TrifenaPluginManifest } from '@core/plugins/types';
import { isValidLocalDate } from '@shared/dates/localDate';
import { z } from 'zod';

export function habits(spec: TrifenaPluginManifest): TrifenaPluginManifest {
  return live(
    {
      ...spec,
      onlyLogs: true,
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
      ],
      payloadSchema: z.object({
        title: z.string(),
        mode: z.enum(['Binary', 'Limit', 'Target', 'Routine']),
        goal: z.number().finite().nonnegative(),
        minGoal: z.number().finite().nonnegative().optional(),
        unit: z.string(),
        steps: z.array(z.string()),
        start: z.string().refine(isValidLocalDate),
        anchor: z.string(),
        area: z.string(),
        areaId: z.string().optional(),
        cue: z.string(),
        schedule: z.enum(['Daily', 'Weekdays', 'Weekly quota', 'Every N days']),
        interval: z.number().int().positive(),
        days: z.array(z.number().int().min(0).max(6)),
        state: z.enum(['Active', 'Paused', 'Archived']),
        summary: z.boolean(),
        vacationUntil: z.string().refine(isValidLocalDate).optional(),
      }),
      dashboardQuery: () => ({ filter: { 'payload.state': 'Active', deletedAt: null }, size: 8 }),
      commands: async () => ({ default: (await import('./Today')).Commands }),
    },
    {
      insights: () => import('./insights'),
      route: () => import('./Habits'),
      widget: async () => ({ default: (await import('./Today')).Widget }),
      capture: async () => ({ default: (await import('./Today')).Capture }),
      label: 'Log a habit',
    },
  );
}
