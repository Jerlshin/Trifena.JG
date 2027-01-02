import { companions, reconcilers, type Text } from '@core/data/drafts';
import { privateTables } from '@core/data/shelf';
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
const moment = z.object({
  id: z.string(),
  at: z.string(),
  mood: level.optional(),
  energy: level.optional(),
  feelings: z.array(z.string()).optional(),
  text: z.string().optional(),
});
const reply = z.object({ id: z.string(), question: z.string(), text: z.string() });
export function journal(spec: TrifenaPluginManifest): TrifenaPluginManifest {
  companions.set('journal', async () => (await import('./engine')).moodIndex);
  reconcilers.set('journal', async () => {
    const { joinPages } = await import('./engine');
    type Pages = Parameters<typeof joinPages>;
    return (...versions) =>
      joinPages(...(versions as unknown as Pages)) as { page: Text; copy?: Text } | undefined;
  });
  // The pages of earlier years that were read for today. The name is the one in `memory.ts`.
  privateTables.add('trifena_rows_journal_');
  return live(
    {
      ...spec,
      onlyLogs: true,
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
          label: 'Feelings in four groups',
          description: 'Sort the words for feelings into bright, calm, tense and low.',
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
          description: 'Show your page of this day in earlier years.',
          defaultEnabled: true,
        },
        {
          key: 'moments',
          label: 'Moments',
          description: 'Look in several times a day. Each time stays with its hour.',
          defaultEnabled: true,
        },
        {
          key: 'feelings',
          label: 'Words for feelings',
          description: 'Choose a word or two beside mood and energy.',
          defaultEnabled: true,
        },
        {
          key: 'questions',
          label: 'Questions of your own',
          description: 'One of your own questions for the morning, the evening or Sunday.',
          defaultEnabled: true,
        },
        {
          key: 'cover',
          label: 'Cover the page',
          description:
            'Fold your words away after five minutes without a touch. This is a cover, not a lock.',
          defaultEnabled: false,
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
          moments: z.array(moment).optional(),
          answers: z.array(reply).optional(),
        }),
        z.object({ ...page, kind: z.literal('week'), answers: z.array(z.string()) }),
      ]),
      accepts: ['title', 'body', 'links'],
      commands: async () => ({ default: (await import('./Quick')).Commands }),
      // Every view asks for the one page it shows, so nothing is loaded ahead of time.
      dashboardQuery: () => ({ filter: {}, size: 0 }),
      fullQuery: () => ({ filter: {}, size: 0 }),
    },
    {
      route: () => import('./Journal'),
      widget: async () => ({ default: (await import('./Quick')).Widget }),
      capture: async () => ({ default: (await import('./Quick')).Capture }),
      label: 'Add a moment',
      omnibox: () => import('./capture'),
      guide: () => import('./guide'),
      insights: () => import('./insights'),
    },
  );
}
