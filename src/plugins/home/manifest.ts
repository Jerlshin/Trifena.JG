import { contentFields, live } from '@core/plugins/live';
import type { TrifenaPluginManifest } from '@core/plugins/types';
import { isValidLocalDate } from '@shared/dates/localDate';
import { ISO_4217_CURRENCIES } from '@shared/money/minorUnits';
import { z } from 'zod';
import { soonOf, type Timed } from './rhythm';

interface Kept extends Timed {
  kind: string;
  warrantyUntil?: string;
  activity?: Record<string, number>;
  cost?: { minor: number; currency: string };
}
const day = z.string().refine(isValidLocalDate, 'This is not a date.');
const minor = z.number().int().nonnegative();
const currency = z
  .string()
  .refine((c) => Object.hasOwn(ISO_4217_CURRENCIES, c), 'This currency is not known.');
const words = (most: number) => z.string().max(most).optional();
const times = (p?: Kept) => Object.values(p?.activity ?? {}).reduce((a, b) => a + b, 0);
/** Whether a chore was done once more. Taking one back or moving it to another day is not. */
const again = (before: Kept | undefined, after: Kept) =>
  after.kind === 'chore' && !!before && times(after) > times(before);
/** A new cost, or another amount for the last one. The same cost on another day is no news. */
const paid = (before: Kept | undefined, { kind, cost, ...after }: Kept) => {
  if (kind !== 'chore' || !before || !cost) return false;
  const old = before.cost;
  if (old?.minor !== cost.minor || old.currency !== cost.currency) return true;
  return old !== cost && again(before, { kind, ...after });
};

export function home(spec: TrifenaPluginManifest): TrifenaPluginManifest {
  return live(
    {
      ...spec,
      defaultAreaId: 'home',
      sharingTier: 'circle_and_grant',
      subFeatures: [
        {
          key: 'chores',
          label: 'Chores & home maintenance rhythm',
          description: 'What needs care, room by room, counted from the last time or by month.',
          defaultEnabled: true,
        },
        {
          key: 'assets',
          label: 'Assets, warranties & QR labels',
          description:
            'What you own, with serial numbers, warranties, spare parts and its history.',
          defaultEnabled: true,
        },
        {
          key: 'turns',
          label: 'Turns',
          description: 'In circles, a chore can belong to one person or go round.',
          defaultEnabled: true,
        },
        {
          key: 'costs',
          label: 'Costs',
          description: 'Note what a repair cost, and hand it to Money when you like.',
          defaultEnabled: true,
        },
        {
          key: 'labels',
          label: 'Labels to print',
          description: 'Codes for the things themselves, which open their page here.',
          defaultEnabled: true,
        },
      ],
      payloadSchema: z.object({
        ...contentFields,
        kind: z.enum(['chore', 'asset']),
        room: z.string(),
        cadenceDays: z.number().int().positive().max(1825).optional(),
        lastDone: day.optional(),
        purchaseDate: z.string().optional(),
        warrantyUntil: z.string().optional(),
        serial: z.string().optional(),
        body: z.string(),
        every: z
          .object({
            n: z.number().int().positive().max(999),
            unit: z.enum(['day', 'week', 'month', 'year']),
          })
          .optional(),
        months: z.array(z.number().int().min(1).max(12)).max(12).optional(),
        fixed: z
          .object({ m: z.number().int().min(1).max(12), d: z.number().int().min(1).max(31) })
          .optional(),
        notYet: z.literal(true).optional(),
        snoozeUntil: day.optional(),
        mins: z.number().int().positive().max(6000).optional(),
        lastBy: z.string().optional(),
        turns: z.array(z.string()).max(50).optional(),
        turn: z.string().optional(),
        assignee: z.string().optional(),
        asset: z
          .object({
            targetPlugin: z.string(),
            targetId: z.string(),
            label: z.string(),
            uri: z.string().optional(),
            relation: z.string().optional(),
          })
          .optional(),
        cost: z.object({ minor, currency, day, tags: z.array(z.string()).optional() }).optional(),
        brand: words(80),
        model: words(80),
        minor: minor.optional(),
        currency: currency.optional(),
        shop: words(120),
        manual: words(2000),
        parts: z
          .array(z.object({ id: z.string(), name: z.string().max(120), code: words(80) }))
          .max(40)
          .optional(),
      }),
      soon: soonOf,
      finished: again,
      happened: (before: Kept | undefined, after: Kept) => [
        ...(again(before, after) ? ['chore.done'] : []),
        ...(paid(before, after) ? ['chore.cost'] : []),
      ],
      helps: ({ kind }: Kept) =>
        kind === 'chore'
          ? ['lastDone', 'lastBy', 'activity', 'soon', 'snoozeUntil', 'notYet', 'turn']
          : [],
      accepts: ['title', 'body', 'day', 'minorUnits', 'currency', 'url', 'tags', 'links'],
      dashboardQuery: () => ({
        filter: { deletedAt: null },
        size: 6,
        order: { by: 'payload.soon' },
      }),
    },
    {
      route: () => import('./Home'),
      widget: async () => ({ default: (await import('./Widget')).Widget }),
      capture: async () => ({ default: (await import('./Form')).Capture }),
      label: 'Add chore or asset',
      omnibox: () => import('./capture'),
      guide: () => import('./guide'),
      insights: () => import('./insights'),
    },
  );
}
