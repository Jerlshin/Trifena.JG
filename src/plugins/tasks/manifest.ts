import { contentFields, live } from '@core/plugins/live';
import type { TrifenaPluginManifest } from '@core/plugins/types';
import { isValidLocalDate } from '@shared/dates/localDate';
import { z } from 'zod';

export function tasks(spec: TrifenaPluginManifest): TrifenaPluginManifest {
  return live(
    {
      ...spec,
      defaultAreaId: 'growth',
      sharingTier: 'circle_and_grant',
      subFeatures: [
        {
          key: 'board',
          label: 'Kanban board view',
          description: 'Show the drag-and-drop Inbox / Doing / Done board tab.',
          defaultEnabled: true,
        },
        {
          key: 'focusTimer',
          label: 'Focus timer inside tasks',
          description: 'Launch a quiet 25-minute flow timer from any task detail sheet.',
          defaultEnabled: true,
        },
        {
          key: 'logbook',
          label: 'Completed logbook',
          description: 'Show the searchable Done logbook tab.',
          defaultEnabled: true,
        },
      ],
      payloadSchema: z.object({
        ...contentFields,
        notes: z.string().optional(),
        estimateMins: z.number().int().positive().max(480).optional(),
        due: z.string().refine(isValidLocalDate).nullable(),
        priority: z.string(),
        rank: z.number().finite(),
        stage: z.enum(['Inbox', 'Doing', 'Done']),
        repeat: z.enum(['Never', 'Daily', 'Weekly', 'Monthly']),
        anchor: z.number().int().min(1).max(31).optional(),
        assignee: z.string(),
        subtasks: z.array(z.object({ title: z.string(), done: z.boolean() })),
      }),
      // Fixed v1 bug: includes overdue (`due < today`) AND due-today tasks while staying lean on Spark!
      dashboardQuery: () => ({ filter: { deletedAt: null }, size: 6 }),
      commands: async () => ({ default: (await import('./Tasks')).Commands }),
    },
    {
      omnibox: () => import('./capture'),
      insights: () => import('./insights'),
      route: () => import('./Tasks'),
      widget: async () => ({ default: (await import('./Tasks')).Widget }),
      capture: async () => ({ default: (await import('./Tasks')).Capture }),
      label: 'New task',
    },
  );
}
