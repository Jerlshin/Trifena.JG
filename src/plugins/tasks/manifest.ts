import { change, put } from '@core/data/documents';
import { makeItem } from '@core/data/items';
import { contentFields, live, rootOf } from '@core/plugins/live';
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
      captureMatcher: {
        scoreInput(raw, { today }) {
          const trimmed = raw.trim();
          if (trimmed.length < 2) return null;
          const hasDate = /\b(today|tomorrow|next\s+\w+|in\s+\d+d|\d{4}-\d{2}-\d{2})\b/i.test(
            trimmed,
          );
          const high = /!(high|urgent|1)\b/i.test(trimmed);
          const repeat = /\bevery\s+(day|week|month)\b/i.exec(trimmed)?.[0];
          const tags = [...trimmed.matchAll(/#([a-z0-9_-]+)/gi)].map((x) => x[1] ?? '');
          const cleanTitle = trimmed
            .replace(/#[a-z0-9_-]+/gi, '')
            .replace(/!(high|low|normal|urgent|[1-3])\b/gi, '')
            .trim();
          if (!cleanTitle) return null;
          const chips: Array<{
            label: string;
            tone?: 'accent' | 'shared' | 'warning' | 'positive';
          }> = [];
          if (hasDate) chips.push({ label: 'Scheduled', tone: 'accent' });
          if (high) chips.push({ label: 'High priority', tone: 'warning' });
          if (repeat) chips.push({ label: repeat });
          for (const t of tags.slice(0, 2)) chips.push({ label: `#${t}` });
          return {
            pluginId: 'tasks',
            actionId: 'add-task',
            confidence: hasDate || high || repeat || tags.length > 0 ? 0.85 : 0.45,
            previewTitle: cleanTitle,
            previewChips: chips,
            parsedPayload: { raw: trimmed, today },
          };
        },
        lazyCommit: async () => async (ctx, parsed) => {
          if (!ctx.repo) return;
          const { parse } = await import('./engine');
          const day = String(parsed.today ?? new Date().toISOString().slice(0, 10));
          const taskPayload = parse(
            String(parsed.raw ?? ''),
            day as import('@shared/dates/localDate').LocalDateString,
          );
          const item = makeItem(ctx.viewerUid, taskPayload, ctx.spaceType === 'circle');
          await put(ctx.repo, [change(`${rootOf(ctx)}/modules/tasks/items`, item)]);
        },
      },
      commands: async () => ({ default: (await import('./Tasks')).Commands }),
    },
    {
      insights: () => import('./insights'),
      route: () => import('./Tasks'),
      widget: async () => ({ default: (await import('./Tasks')).Widget }),
      capture: async () => ({ default: (await import('./Tasks')).Capture }),
      label: 'New task',
    },
  );
}
