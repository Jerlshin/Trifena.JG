import { contentFields, live } from '@core/plugins/live';
import type { TrifenaPluginManifest } from '@core/plugins/types';
import { isValidLocalDate } from '@shared/dates/localDate';
import { z } from 'zod';
export function tasks(spec: TrifenaPluginManifest): TrifenaPluginManifest {
  return live(
    {
      ...spec,
      payloadSchema: z.object({
        ...contentFields,
        due: z.string().refine(isValidLocalDate).nullable(),
        priority: z.string(),
        rank: z.number().finite(),
        stage: z.enum(['Inbox', 'Doing', 'Done']),
        repeat: z.enum(['Never', 'Daily', 'Weekly', 'Monthly']),
        assignee: z.string(),
        subtasks: z.array(z.object({ title: z.string(), done: z.boolean() })),
      }),
      commands: async () => ({ default: (await import('./Tasks')).Commands }),
    },
    {
      dashboardQuery: (day) => ({ filter: { 'payload.due': day, deletedAt: null }, size: 3 }),
      route: () => import('./Tasks'),
      widget: async () => ({ default: (await import('./Tasks')).Widget }),
      capture: async () => ({ default: (await import('./Tasks')).Capture }),
      label: 'New task',
    },
  );
}
