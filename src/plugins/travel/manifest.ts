import { contentFields, live } from '@core/plugins/live';
import type { TrifenaPluginManifest } from '@core/plugins/types';
import { isValidLocalDate } from '@shared/dates/localDate';
import { z } from 'zod';
import { oldKinds, phases, soon } from './timing';

const day = z.string().refine(isValidLocalDate, 'this day does not exist');
const time = z.string().regex(/^\d{2}:\d{2}$/);
const text = z.string().optional();
const flag = (key: string, label: string, description: string) => ({
  key,
  label,
  description,
  defaultEnabled: true,
});

export function travel(spec: TrifenaPluginManifest): TrifenaPluginManifest {
  return live(
    {
      ...spec,
      defaultAreaId: 'us',
      sharingTier: 'circle_and_grant',
      subFeatures: [
        flag(
          'packing',
          'Packing checklists & templates',
          'What to take, in groups and by person, with your own lists for next time.',
        ),
        flag(
          'bookings',
          'Flight & stay booking references',
          'Codes, times and addresses, readable without a connection.',
        ),
        flag('plans', 'Plans and ideas', 'What to do on which day, and ideas without a day.'),
        flag('papers', 'Papers', 'When passports and visas run out, and where they are kept.'),
        flag('budget', 'Budget', 'What the trip may cost, and what is planned already.'),
        flag('diary', 'A line a day', 'One line about each day, by each person.'),
      ],
      payloadSchema: z.object({
        ...contentFields,
        destination: z.string(),
        startDate: day,
        endDate: day,
        currency: z.string().length(3),
        phase: z.enum(phases),
        phaseSet: z.literal(true).optional(),
        envelopeTag: z.string(),
        formerTags: z.array(z.string()).optional(),
        stops: z
          .array(z.object({ id: z.string(), place: z.string(), from: day, to: day, tz: text }))
          .optional(),
        packing: z.array(
          z.object({
            id: text,
            label: z.string(),
            packed: z.boolean(),
            n: z.number().int().positive().optional(),
            group: text,
            who: text,
            there: z.literal(true).optional(),
          }),
        ),
        bookings: z.array(
          z.object({
            id: text,
            kind: z.enum(oldKinds),
            sort: z.enum(['Car', 'Restaurant']).optional(),
            title: z.string(),
            code: z.string(),
            date: z.string(),
            at: time.optional(),
            endDate: day.optional(),
            endAt: time.optional(),
            tz: text,
            endTz: text,
            address: text,
            url: text,
            minor: z.number().int().optional(),
            currency: z.string().length(3).optional(),
            paid: z.literal(true).optional(),
            seat: text,
            note: text,
            used: z.boolean().optional(),
          }),
        ),
        plans: z
          .array(
            z.object({
              id: z.string(),
              day: day.optional(),
              at: time.optional(),
              title: z.string(),
              place: text,
              url: text,
              done: z.literal(true).optional(),
            }),
          )
          .optional(),
        papers: z
          .array(
            z.object({ id: z.string(), label: z.string(), until: day.optional(), where: text }),
          )
          .optional(),
        budget: z.number().int().nonnegative().optional(),
        budgetCurrency: z.string().length(3).optional(),
        lines: z
          .array(z.object({ id: z.string(), day, by: z.string(), text: z.string() }))
          .optional(),
        after: text,
        body: z.string(),
      }),
      dashboardQuery: () => ({
        filter: { deletedAt: null },
        size: 3,
        order: { by: 'payload.soon' },
      }),
      soon,
      accepts: ['title', 'body', 'day', 'endDay', 'tags', 'links'],
    },
    {
      route: () => import('./Travel'),
      widget: async () => ({ default: (await import('./Widget')).Widget }),
      capture: async () => ({ default: (await import('./Forms')).Capture }),
      label: 'Plan a trip',
      omnibox: () => import('./capture'),
      guide: () => import('./guide'),
      insights: () => import('./insights'),
    },
  );
}
