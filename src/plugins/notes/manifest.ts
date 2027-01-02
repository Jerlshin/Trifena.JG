import { contentFields, live } from '@core/plugins/live';
import type { TrifenaPluginManifest } from '@core/plugins/types';
import { isValidLocalDate } from '@shared/dates/localDate';
import { z } from 'zod';
import type { Note } from './engine';

const day = z.string().refine(isValidLocalDate);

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
          description: 'Put the words of a note away until a day you choose.',
          defaultEnabled: true,
        },
        {
          key: 'templates',
          label: 'Starter templates',
          description: 'Start a note from a template. Any note of yours can be one.',
          defaultEnabled: true,
        },
        {
          key: 'daily',
          label: 'Today’s note',
          description: 'One note for each day, for work and lists. The Journal stays separate.',
          defaultEnabled: true,
        },
        {
          key: 'outline',
          label: 'Outline',
          description: 'List the headings beside a long note.',
          defaultEnabled: true,
        },
        {
          key: 'neighbours',
          label: 'Neighbours',
          description: 'Draw the notes that link to each other.',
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
            unlockDate: day,
            unlockAt: z.number().int(),
            timezone: z.string(),
            opened: z.boolean(),
          })
          .optional(),
        template: z.boolean().optional(),
        day: day.optional(),
        alias: z.array(z.string()).optional(),
        changed: z.object({ by: z.string(), revision: z.number().int() }).optional(),
      }),
      // A sealed note wants to be seen on the day it opens. `engine.ts` stays out of the first download.
      soon: ({ capsule }: Note) => (capsule && !capsule.opened ? capsule.unlockDate : undefined),
      happened: (before: Note | undefined, { capsule }: Note) =>
        capsule?.opened && before?.capsule && !before.capsule.opened ? ['capsule.opened'] : [],
      accepts: ['title', 'body', 'tags', 'links', 'url'],
      dashboardQuery: () => ({
        filter: { deletedAt: null },
        size: 2,
        order: { by: 'payload.soon' },
        // Any two notes say nothing. The pinned one is asked for by the widget.
        rest: 0,
      }),
      commands: async () => ({ default: (await import('./Quick')).Commands }),
    },
    {
      omnibox: () => import('./capture'),
      guide: () => import('./guide'),
      insights: () => import('./insights'),
      // The first note opens with the page, so both halves are fetched together.
      route: async () => {
        const [page] = await Promise.all([import('./Notes'), import('./Editor')]);
        await page.Editor.preload();
        return page;
      },
      widget: async () => ({ default: (await import('./Quick')).Widget }),
      capture: async () => ({ default: (await import('./Quick')).Capture }),
      label: 'Quick note',
    },
  );
}
