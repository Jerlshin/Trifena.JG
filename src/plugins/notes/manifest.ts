import { change, put } from '@core/data/documents';
import { makeItem } from '@core/data/items';
import { contentFields, live, rootOf } from '@core/plugins/live';
import type { TrifenaPluginManifest } from '@core/plugins/types';
import { isValidLocalDate } from '@shared/dates/localDate';
import { z } from 'zod';

export function notes(spec: TrifenaPluginManifest): TrifenaPluginManifest {
  return live(
    {
      ...spec,
      defaultAreaId: 'growth',
      sharingTier: 'circle_and_grant',
      subFeatures: [
        {
          key: 'liveSplit',
          label: 'Live split preview',
          description: 'Offer side-by-side live Markdown preview while writing.',
          defaultEnabled: true,
        },
        {
          key: 'capsules',
          label: 'Time-Capsule letters',
          description: 'Allow sealing notes until a chosen future date.',
          defaultEnabled: true,
        },
        {
          key: 'templates',
          label: 'Starter templates',
          description: 'Show template selector next to New note.',
          defaultEnabled: true,
        },
      ],
      payloadSchema: z.object({
        ...contentFields,
        body: z.string(),
        folder: z.string(),
        pinned: z.boolean(),
        conflictOf: z.string().optional(),
        capsule: z
          .object({
            unlockDate: z.string().refine(isValidLocalDate),
            unlockAt: z.number().int(),
            timezone: z.string(),
            opened: z.boolean(),
          })
          .optional(),
      }),
      dashboardQuery: () => ({ filter: { 'payload.pinned': true, deletedAt: null }, size: 1 }),
      captureMatcher: {
        scoreInput(raw) {
          const trimmed = raw.trim();
          if (trimmed.length < 3) return null;
          const isExplicit = /^(note:|jot:|idea:)/i.test(trimmed);
          const clean = trimmed.replace(/^(note:|jot:|idea:)\s*/i, '');
          return {
            pluginId: 'notes',
            actionId: 'quick-note',
            confidence: isExplicit ? 0.92 : 0.25,
            previewTitle: clean.slice(0, 60),
            previewChips: [{ label: 'Note', tone: 'accent' }],
            parsedPayload: { title: clean.split('\n')[0]?.slice(0, 70) || 'Note', body: clean },
          };
        },
        lazyCommit: async () => async (ctx, parsed) => {
          if (!ctx.repo) return;
          const { note } = await import('./engine');
          const day = new Date().toISOString().slice(0, 10);
          const payload = note(
            String(parsed.title ?? 'Note'),
            String(parsed.body ?? ''),
            day,
            ctx.index ?? [],
          );
          const item = makeItem(ctx.viewerUid, payload, ctx.spaceType === 'circle');
          await put(ctx.repo, [change(`${rootOf(ctx)}/modules/notes/items`, item)]);
        },
      },
      commands: async () => ({ default: (await import('./Notes')).Commands }),
    },
    {
      insights: () => import('./insights'),
      // The first note opens with the page, so both halves are fetched together.
      route: async () => {
        const [page] = await Promise.all([import('./Notes'), import('./Editor')]);
        await page.Editor.preload();
        return page;
      },
      widget: async () => ({ default: (await import('./Notes')).Widget }),
      capture: async () => ({ default: (await import('./Notes')).Capture }),
      label: 'Quick note',
    },
  );
}
