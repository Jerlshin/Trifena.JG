import { contentFields, live } from '@core/plugins/live';
import type { TrifenaPluginManifest } from '@core/plugins/types';
import { isValidLocalDate } from '@shared/dates/localDate';
import { z } from 'zod';
import { happened, soon } from './timing';

const yearDay = {
  m: z.number().int().min(1).max(12),
  d: z.number().int().min(1).max(31),
  y: z.number().int().min(1).max(9999).optional(),
};
const flag = (key: string, label: string, description: string) => ({
  key,
  label,
  description,
  defaultEnabled: true,
});

export function people(spec: TrifenaPluginManifest): TrifenaPluginManifest {
  return live(
    {
      ...spec,
      defaultAreaId: 'us',
      sharingTier: 'circle_and_grant',
      subFeatures: [
        flag(
          'warmth',
          'Rhythm and warmth',
          'How often you like to talk, who would enjoy a hello, and the time since the last one.',
        ),
        flag('gifts', 'Gift ideas', 'Ideas all year, and what was given before.'),
        flag('asks', 'Things to ask', 'Questions for the next talk, ticked off when they came up.'),
        flag('reach', 'Ways to reach someone', 'Phone, mail, messenger link and address.'),
        flag(
          'remembrance',
          'Days of remembrance',
          'Quiet days for people who are missed. Never counted down to.',
        ),
      ],
      payloadSchema: z.object({
        ...contentFields,
        relationship: z.enum(['Family', 'Close Friend', 'Partner', 'Mentor', 'Community']),
        birthday: z.string().max(10).optional(),
        born: z.object(yearDay).optional(),
        dates: z
          .array(
            z.object({
              ...yearDay,
              id: z.string(),
              label: z.string(),
              quiet: z.literal(true).optional(),
            }),
          )
          .optional(),
        reach: z
          .array(
            z.object({
              id: z.string(),
              kind: z.enum(['phone', 'mail', 'link', 'address']),
              value: z.string(),
            }),
          )
          .optional(),
        asks: z
          .array(z.object({ id: z.string(), text: z.string(), done: z.string().optional() }))
          .optional(),
        gifts: z
          .array(
            z.object({
              id: z.string(),
              text: z.string(),
              minor: z.number().int().optional(),
              currency: z.string().length(3).optional(),
              url: z.string().optional(),
              occasion: z.string().optional(),
              state: z.enum(['idea', 'bought', 'given']),
              year: z.number().int().optional(),
            }),
          )
          .optional(),
        cadenceDays: z.number().int().positive().max(365),
        noRhythm: z.literal(true).optional(),
        snooze: z.string().refine(isValidLocalDate).optional(),
        oneIsEnough: z.literal(true).optional(),
        notYet: z.boolean().optional(),
        lastConnected: z.string().refine(isValidLocalDate),
        favorites: z.string(),
        giftIdeas: z.array(z.string()),
        body: z.string(),
      }),
      dashboardQuery: () => ({
        filter: { deletedAt: null },
        size: 4,
        order: { by: 'payload.soon' },
      }),
      soon,
      happened,
      accepts: ['title', 'body', 'tags', 'links'],
    },
    {
      route: () => import('./People'),
      widget: async () => ({ default: (await import('./Widget')).Widget }),
      capture: async () => ({ default: (await import('./Forms')).Capture }),
      label: 'Add a person',
      omnibox: () => import('./capture'),
      guide: () => import('./guide'),
      insights: () => import('./insights'),
    },
  );
}
