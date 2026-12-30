import { change, put } from '@core/data/documents';
import { companions } from '@core/data/drafts';
import { contentFields, live } from '@core/plugins/live';
import type { TrifenaPluginManifest } from '@core/plugins/types';
import { isValidLocalDate } from '@shared/dates/localDate';
import { z } from 'zod';

const page = {
  ...contentFields,
  body: z.string(),
  month: z.string().regex(/^\d{4}-\d{2}$/),
  day: z.string().refine(isValidLocalDate),
  conflictOf: z.string().optional(),
};
const level = z.number().int().min(0).max(5);
export function journal(spec: TrifenaPluginManifest): TrifenaPluginManifest {
  companions.set('journal', async () => (await import('./engine')).moodIndex);
  return live(
    {
      ...spec,
      defaultAreaId: 'faith',
      sharingTier: 'personal_only',
      subFeatures: [
        {
          key: 'energy',
          label: 'Energy meter',
          description: 'Show the 5-point Energy selector alongside Mood.',
          defaultEnabled: true,
        },
        {
          key: 'compass',
          label: 'Emotion compass quadrants',
          description: 'Group nuanced feeling tags into 4 emotional quadrants.',
          defaultEnabled: true,
        },
        {
          key: 'gratitude',
          label: 'Daily gratitude lines',
          description: 'Show the 3-line gratitude prompts on each daily page.',
          defaultEnabled: true,
        },
        {
          key: 'onThisDay',
          label: 'On-this-day flashbacks',
          description: 'Surface entries from 1 month, 6 months, and 1 year ago.',
          defaultEnabled: true,
        },
      ],
      payloadSchema: z.discriminatedUnion('kind', [
        z.object({
          ...page,
          kind: z.literal('day'),
          mood: level,
          energy: level,
          line: z.string(),
          gratitude: z.array(z.string()),
        }),
        z.object({ ...page, kind: z.literal('week'), answers: z.array(z.string()) }),
      ]),
      standalone: true,
      // Every view asks for the one page it shows, so nothing is loaded ahead of time.
      dashboardQuery: () => ({ filter: {}, size: 0 }),
      fullQuery: () => ({ filter: {}, size: 0 }),
      captureMatcher: {
        scoreInput(raw, { spaceType }) {
          if (spaceType !== 'personal') return null;
          const m = /^mood\s*([1-5])(?:\s+energy\s*([1-5]))?(?:\s+(.+))?$/i.exec(raw.trim());
          if (!m) return null;
          const mood = Number(m[1]);
          const energy = m[2] ? Number(m[2]) : 0;
          const line = (m[3] ?? '').trim();
          return {
            pluginId: 'journal',
            actionId: 'quick-checkin',
            confidence: 0.96,
            previewTitle: line || `Mood ${mood}/5`,
            previewChips: [
              { label: `Mood ${mood}/5`, tone: 'positive' },
              ...(energy ? [{ label: `Energy ${energy}/5`, tone: 'accent' as const }] : []),
            ],
            parsedPayload: { mood, energy, line },
          };
        },
        lazyCommit: async () => async (ctx, parsed) => {
          if (!ctx.repo || ctx.spaceType !== 'personal') return;
          const { blankDay, moodIndex } = await import('./engine');
          const { getTodayLocalDate } = await import('@shared/dates/localDate');
          const day = getTodayLocalDate(ctx.timezone);
          const path = `users/${ctx.viewerUid}/modules/journal/items`;
          const prior = await ctx.repo.read<
            import('@core/data/items').Item<import('./engine').DayPage>
          >(`${path}/${day}`);
          const baseItem = prior ?? blankDay(ctx.viewerUid, day);
          const next = {
            ...baseItem,
            revision: (prior?.revision ?? 0) + 1,
            updatedAt: new Date().toISOString(),
            payload: {
              ...baseItem.payload,
              mood: Number(parsed.mood ?? baseItem.payload.mood),
              energy: Number(parsed.energy ?? 0) || baseItem.payload.energy,
              line: String(parsed.line ?? '').trim() || baseItem.payload.line,
            },
          };
          await put(ctx.repo, [
            change(path, next),
            ...moodIndex(
              path,
              next as unknown as import('@core/data/items').Item<{ title: string; body: string }>,
            ),
          ]);
        },
      },
    },
    {
      route: () => import('./Journal'),
      widget: async () => ({ default: (await import('./CheckIn')).Widget }),
      capture: async () => ({ default: (await import('./CheckIn')).Capture }),
      label: 'Check in',
      insights: () => import('./insights'),
    },
  );
}
