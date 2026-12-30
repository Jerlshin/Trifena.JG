import { change, put } from '@core/data/documents';
import { makeItem } from '@core/data/items';
import { contentFields, live, rootOf } from '@core/plugins/live';
import type { TrifenaPluginManifest } from '@core/plugins/types';
import { isValidLocalDate } from '@shared/dates/localDate';
import { z } from 'zod';

const count = z.number().int().nonnegative();
export function scripture(spec: TrifenaPluginManifest): TrifenaPluginManifest {
  return live(
    {
      ...spec,
      defaultAreaId: 'faith',
      sharingTier: 'circle_and_grant',
      subFeatures: [
        {
          key: 'plans',
          label: 'Reading plans',
          description: 'Show self-paced waiting reading plans.',
          defaultEnabled: true,
        },
        {
          key: 'memory',
          label: 'Verse memory studio',
          description: 'Spaced-repetition cloze & first-letter review for your saved verses.',
          defaultEnabled: true,
        },
        {
          key: 'prayers',
          label: 'Prayer & intercession list',
          description: 'Track active and answered prayers privately or in a circle.',
          defaultEnabled: true,
        },
      ],
      payloadSchema: z.discriminatedUnion('kind', [
        z.object({
          ...contentFields,
          kind: z.literal('verse'),
          book: z.string(),
          chapter: count,
          verse: count,
          toChapter: count,
          toVerse: count,
          translation: z.string(),
          text: z.string(),
          body: z.string(),
          codes: z.array(z.string()),
          chain: z.string().optional(),
          memory: z
            .object({
              level: count,
              nextReview: z.string().refine(isValidLocalDate),
              reviews: count,
            })
            .optional(),
          conflictOf: z.string().optional(),
        }),
        z.object({
          ...contentFields,
          kind: z.literal('plan'),
          body: z.string(),
          canon: z.union([z.literal(73), z.literal(66)]),
          books: z.array(z.string()),
          days: count.positive(),
          start: z.string().refine(isValidLocalDate),
          done: count,
          membersDone: z.record(count).optional(),
        }),
        z.object({
          ...contentFields,
          kind: z.literal('prayer'),
          body: z.string(),
          status: z.enum(['Active', 'Answered']),
          answeredOn: z.string().refine(isValidLocalDate).optional(),
        }),
      ]),
      // The daily card reads one verse by itself, so the dashboard needs no listener.
      dashboardQuery: () => ({ filter: {}, size: 0 }),
      captureMatcher: {
        scoreInput(raw) {
          const text = raw.trim();
          const m = /^([1-3]?\s*[a-z]{2,15})\.?\s+(\d{1,3}):(\d{1,3})(?:[-–](\d{1,3}))?$/i.exec(
            text,
          );
          if (!m) return null;
          return {
            pluginId: 'scripture',
            actionId: 'keep-verse',
            confidence: 0.94,
            previewTitle: `Keep ${text}`,
            previewChips: [{ label: 'Scripture', tone: 'accent' }],
            parsedPayload: { raw: text },
          };
        },
        lazyCommit: async () => async (ctx, parsed) => {
          if (!ctx.repo) return;
          const { parsePassage, label } = await import('./engine');
          const passage = parsePassage(String(parsed.raw ?? ''));
          if (!passage) return;
          const today = new Date().toISOString().slice(0, 10);
          const item = makeItem(
            ctx.viewerUid,
            {
              ...passage,
              kind: 'verse',
              title: label(passage),
              translation:
                typeof localStorage !== 'undefined'
                  ? (localStorage.getItem('trifena.translation') ?? '')
                  : '',
              text: '',
              body: '',
              codes: [],
              tags: [],
              links: [],
              activity: { [today]: 1 },
            },
            ctx.spaceType === 'circle',
          );
          await put(ctx.repo, [change(`${rootOf(ctx)}/modules/scripture/items`, item)]);
        },
      },
      commands: async () => ({ default: (await import('./Verses')).Commands }),
    },
    {
      route: () => import('./Scripture'),
      widget: async () => ({ default: (await import('./Verses')).DailyVerse }),
      widgets: [
        {
          widgetId: 'scripture.reading',
          title: 'Reading Plan',
          description: 'The next portion of your plan, whenever you are ready for it.',
          defaultSize: '1x1',
          lazyComponent: async () => ({ default: (await import('./Plans')).NextReading }),
        },
      ],
      capture: async () => ({ default: (await import('./Verses')).Capture }),
      label: 'Keep a verse',
      insights: () => import('./insights'),
    },
  );
}
