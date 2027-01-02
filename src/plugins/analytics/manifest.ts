import { live } from '@core/plugins/live';
import type { TrifenaPluginManifest } from '@core/plugins/types';
import { isValidLocalDate } from '@shared/dates/localDate';
import { z } from 'zod';

const text = z.string();
const day = text.refine(isValidLocalDate);
/** Weeks written before v3 have no figures. They are read as they are and never changed by reading. */
const saved = z.object({
  title: text,
  day,
  asOf: text,
  final: z.boolean(),
  numbers: z.array(z.object({ id: text, pluginId: text, label: text, formattedValue: text })),
  lines: z.array(
    z.object({ pluginId: text, name: text, headline: text, highlights: z.array(text) }),
  ),
  missing: z.array(text).optional(),
  figures: z
    .array(
      z.object({
        id: text,
        value: z.number(),
        unit: text,
        currency: text.optional(),
        scale: z.union([z.literal(1), z.literal(2)]).optional(),
        avg: z.boolean().optional(),
        days: z.number().int().nonnegative(),
      }),
    )
    .optional(),
  line: text.optional(),
  refreshed: text.optional(),
});
export function analytics(spec: TrifenaPluginManifest): TrifenaPluginManifest {
  return live(
    {
      ...spec,
      // A week of numbers needs the room of a square. The wide sizes hold the digest.
      dashboardWidgets: spec.dashboardWidgets.map((w) => ({
        ...w,
        title: 'Insights',
        description: 'One finding, your last seven days, or your week in words.',
        defaultSize: '2x2' as const,
      })),
      highlights: [
        'What goes together in your days, only when chance is unlikely',
        'A question of your own about any two measures',
        'Life areas beside your own usual, never beside other people',
        'Your week in words, kept as months and years',
      ],
      sharingTier: 'derived',
      subFeatures: [
        {
          key: 'questions',
          label: 'Questions of your own',
          description: 'Choose two measures and see whether they go together.',
          defaultEnabled: true,
        },
        {
          key: 'areas',
          label: 'Life areas',
          description: 'Days that touched each area, beside your usual and what you intend.',
          defaultEnabled: true,
        },
        {
          key: 'digest',
          label: 'Weekly digest',
          description: 'Your week on one page, with months and years made from it.',
          defaultEnabled: true,
        },
        {
          key: 'patterns',
          label: 'Weekday patterns',
          description: 'What each day of the week usually looks like.',
          defaultEnabled: true,
        },
      ],
      payloadSchema: z.discriminatedUnion('kind', [
        saved.extend({ kind: z.literal('numbers') }),
        saved.extend({ kind: z.literal('digest') }),
        z.object({
          kind: z.literal('question'),
          title: text,
          a: text,
          b: text,
          from: day,
          state: z.enum(['seen', 'unseen', 'waiting']),
          seen: z.array(
            z.object({ day, r: z.number(), low: z.number(), high: z.number(), n: z.number() }),
          ),
        }),
        z.object({
          kind: z.literal('findings'),
          title: text,
          day,
          since: day,
          links: z.array(
            z.object({
              a: text,
              b: text,
              lag: z.union([z.literal(0), z.literal(1)]),
              split: z.enum(['above', 'below']),
              more: z.number(),
              less: z.number(),
              days: z.number(),
            }),
          ),
        }),
      ]),
      derived: true,
      dashboardQuery: () => ({ filter: {}, size: 0 }),
    },
    {
      route: () => import('./Insights'),
      omnibox: () => import('./capture'),
      guide: () => import('./guide'),
      widget: async () => ({ default: (await import('./Glance')).Glance }),
      widgets: [
        {
          widgetId: 'analytics.digest',
          title: 'Weekly digest',
          description: 'Your week in a few lines, written from the modules you use.',
          defaultSize: '2x1',
          lazyComponent: async () => ({ default: (await import('./Glance')).Digest }),
        },
      ],
    },
  );
}
