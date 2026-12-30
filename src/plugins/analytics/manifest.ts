import { live } from '@core/plugins/live';
import type { TrifenaPluginManifest } from '@core/plugins/types';
import { isValidLocalDate } from '@shared/dates/localDate';
import { z } from 'zod';

const text = z.string();
export function analytics(spec: TrifenaPluginManifest): TrifenaPluginManifest {
  return live(
    {
      ...spec,
      payloadSchema: z.object({
        kind: z.enum(['numbers', 'digest']),
        title: text,
        day: text.refine(isValidLocalDate),
        asOf: text,
        final: z.boolean(),
        numbers: z.array(z.object({ id: text, pluginId: text, label: text, formattedValue: text })),
        lines: z.array(
          z.object({
            pluginId: text,
            name: text,
            headline: text,
            highlights: z.array(text),
          }),
        ),
      }),
      derived: true,
      dashboardQuery: () => ({ filter: {}, size: 0 }),
      fullQuery: () => ({ filter: {}, size: 0 }),
    },
    {
      route: () => import('./Insights'),
      widget: async () => ({ default: (await import('./Glance')).Numbers }),
      widgets: [
        {
          widgetId: 'analytics.digest',
          title: 'Sunday Digest',
          description: 'Your week in a few lines, written from the modules you use.',
          defaultSize: '2x1',
          lazyComponent: async () => ({ default: (await import('./Glance')).Digest }),
        },
      ],
    },
  );
}
