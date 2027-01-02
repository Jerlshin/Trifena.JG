import { contentFields, live } from '@core/plugins/live';
import type { TrifenaPluginManifest } from '@core/plugins/types';
import { isValidLocalDate } from '@shared/dates/localDate';
import { z } from 'zod';

const count = z.number().int().nonnegative();
const shape = z.object({
  ...contentFields,
  kind: z.enum(['workout', 'care']),
  category: z.string(),
  targetMins: count,
  body: z.string(),
  times: z.array(z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)).optional(),
  days: z.array(z.number().int().min(0).max(6)).optional(),
  left: count.optional(),
  perDay: z.number().int().positive().optional(),
  refillAt: z.string().refine(isValidLocalDate).optional(),
  moves: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        sets: count,
        reps: count,
        kg10: count.optional(),
      }),
    )
    .optional(),
});
type Payload = z.infer<typeof shape>;

export function body(spec: TrifenaPluginManifest): TrifenaPluginManifest {
  return live(
    {
      ...spec,
      defaultAreaId: 'health',
      sharingTier: 'personal_only',
      subFeatures: [
        {
          key: 'sleep',
          label: 'Sleep',
          description: 'When you went to bed and got up, beside what is usual for you.',
          defaultEnabled: true,
        },
        {
          key: 'hydration',
          label: 'Water',
          description: 'One tap adds a cup of your own size.',
          defaultEnabled: true,
        },
        {
          key: 'care',
          label: 'Care, medicine and factors',
          description: 'What to take and when, symptoms, and what may have made a difference.',
          defaultEnabled: true,
        },
        {
          key: 'workouts',
          label: 'Workouts',
          description: 'Routines with exercises, sets and the values of last time.',
          defaultEnabled: true,
        },
        {
          key: 'measures',
          label: 'Measurements',
          description: 'Weight, resting pulse, blood pressure and temperature. You choose which.',
          defaultEnabled: false,
        },
        {
          key: 'cycle',
          label: 'Cycle',
          description: 'Days and strength, and the length of past cycles. Nothing is predicted.',
          defaultEnabled: false,
        },
      ],
      payloadSchema: shape,
      // The day what was counted runs out, if it is taken as planned.
      soon: (payload: Payload) => (payload.kind === 'care' ? payload.refillAt : undefined),
      standalone: true,
      dashboardQuery: () => ({ filter: {}, size: 0 }),
    },
    {
      route: () => import('./Body'),
      widget: async () => ({ default: (await import('./Widget')).Widget }),
      capture: async () => ({ default: (await import('./Body')).Capture }),
      label: 'Log body & care',
      omnibox: () => import('./capture'),
      guide: () => import('./guide'),
      insights: () => import('./insights'),
    },
  );
}
