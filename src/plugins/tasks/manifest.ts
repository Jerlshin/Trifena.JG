import { contentFields, live } from '@core/plugins/live';
import type { TrifenaPluginManifest } from '@core/plugins/types';
import { isValidLocalDate } from '@shared/dates/localDate';
import { z } from 'zod';
import { finished, helped, soon } from './rules';

const day = z.string().refine(isValidLocalDate, 'a real day is needed');
const int = z.number().int();

export function tasks(spec: TrifenaPluginManifest): TrifenaPluginManifest {
  return live(
    {
      ...spec,
      defaultAreaId: 'growth',
      sharingTier: 'circle_and_grant',
      subFeatures: [
        {
          key: 'projects',
          label: 'Projects',
          description: 'Group tasks by project and section, with a page for each project.',
          defaultEnabled: true,
        },
        {
          key: 'planner',
          label: 'Plan today',
          description: 'Choose what goes on today’s sheet from everything that is waiting.',
          defaultEnabled: true,
        },
        {
          key: 'estimates',
          label: 'Estimates',
          description: 'Note how long a task takes, and see how much of the day is taken.',
          defaultEnabled: true,
        },
        {
          key: 'board',
          label: 'Board',
          description: 'Move cards between Inbox, Doing and Done.',
          defaultEnabled: true,
        },
        {
          key: 'focusTimer',
          label: 'Focus',
          description: 'One task on a quiet page, with a clock that adds its minutes to the task.',
          defaultEnabled: true,
        },
        {
          key: 'logbook',
          label: 'Logbook',
          description: 'Everything you finished, by day, with a search.',
          defaultEnabled: true,
        },
      ],
      payloadSchema: z.object({
        ...contentFields,
        notes: z.string().optional(),
        estimateMins: int.positive().max(480, 'eight hours are the most').optional(),
        due: day.nullable(),
        at: z
          .string()
          .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
          .optional(),
        from: day.optional(),
        project: z.string().max(60).optional(),
        section: z.string().max(60).optional(),
        priority: z.string(),
        rank: z.number().finite(),
        stage: z.enum(['Inbox', 'Doing', 'Done']),
        repeat: z.enum(['Never', 'Daily', 'Weekly', 'Monthly']),
        every: z
          .object({
            n: int.min(1).max(999),
            unit: z.enum(['day', 'week', 'month', 'year']),
            days: z.array(int.min(0).max(6)).optional(),
            last: z.literal(true).optional(),
            after: z.literal(true).optional(),
            nth: z.object({ week: int.min(-1).max(5), day: int.min(0).max(6) }).optional(),
            months: z.array(int.min(1).max(12)).optional(),
            until: day.optional(),
          })
          .optional(),
        anchor: int.min(1).max(31).optional(),
        moved: z.object({ from: day, to: day }).optional(),
        waiting: z.string().max(80).optional(),
        assignee: z.string(),
        subtasks: z.array(
          z.object({ id: z.string().optional(), title: z.string(), done: z.boolean() }),
        ),
        doneOn: day.optional(),
        doneBy: z.string().optional(),
        spent: z.record(z.number().finite()).optional(),
      }),
      soon,
      finished,
      happened: (before, after) => (finished(before, after) ? ['task.completed'] : []),
      helps: ({ assignee }: { assignee: string }, uid) => (assignee === uid ? helped : []),
      accepts: ['title', 'body', 'day', 'at', 'minutes', 'tags', 'links'],
      // Widgets show at most the next eight. Overdue ones sort first.
      dashboardQuery: () => ({
        filter: { deletedAt: null },
        size: 8,
        order: { by: 'payload.soon' },
      }),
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
