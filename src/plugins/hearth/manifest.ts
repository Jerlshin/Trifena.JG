import { contentFields, live } from '@core/plugins/live';
import type { TrifenaPluginManifest } from '@core/plugins/types';
import { isValidLocalDate } from '@shared/dates/localDate';
import { ISO_4217_CURRENCIES } from '@shared/money/minorUnits';
import { z } from 'zod';

interface Kept {
  kind: string;
  checked?: boolean;
  revealAt?: string;
}
const day = z.string().refine(isValidLocalDate, 'This is not a date.');
const amount = { qty: z.number().int().positive().optional(), unit: z.string().max(16).optional() };
const minutes = z.number().int().positive().max(6000).optional();

export function hearth(spec: TrifenaPluginManifest): TrifenaPluginManifest {
  return live(
    {
      ...spec,
      defaultAreaId: 'home',
      sharingTier: 'circle_and_grant',
      subFeatures: [
        {
          key: 'groceries',
          label: 'Shared groceries list',
          description: 'One list by shelf, with amounts, several shops and a view for the shop.',
          defaultEnabled: true,
        },
        {
          key: 'usuals',
          label: 'Usuals',
          description: 'Offer what you buy regularly when it is about time again.',
          defaultEnabled: true,
        },
        {
          key: 'meals',
          label: 'Weekly meals & recipes',
          description: 'Plan meals on real dates and fill the list with what they need.',
          defaultEnabled: true,
        },
        {
          key: 'cook',
          label: 'Cook mode',
          description: 'Read a recipe one step at a time, in large type, with timers.',
          defaultEnabled: true,
        },
        {
          key: 'wishlists',
          label: 'Secret gift wishlists',
          description:
            'In circles, others can secretly take care of a wish without the person it is for knowing.',
          defaultEnabled: true,
        },
      ],
      payloadSchema: z.object({
        ...contentFields,
        kind: z.enum(['grocery', 'recipe', 'wishlist']),
        aisle: z.string().optional(),
        checked: z.boolean().optional(),
        dayOfWeek: z.string().optional(),
        ingredients: z.array(z.string()).optional(),
        recipientUid: z.string().optional(),
        url: z.string().optional(),
        priceHint: z.string().optional(),
        revealAt: z.string().optional(),
        body: z.string(),
        ...amount,
        list: z.string().max(60).optional(),
        for: z.string().max(80).optional(),
        from: z
          .array(
            z.object({
              meal: z.string(),
              ingredient: z.string(),
              qty: z.number().int().positive().optional(),
            }),
          )
          .max(80)
          .optional(),
        boughtOn: day.optional(),
        boughtBy: z.string().optional(),
        servings: z.number().int().positive().max(200).optional(),
        mins: minutes,
        parts: z
          .array(
            z.object({
              id: z.string(),
              name: z.string(),
              aisle: z.string().optional(),
              ...amount,
            }),
          )
          .max(100)
          .optional(),
        steps: z
          .array(z.object({ id: z.string(), text: z.string(), mins: minutes }))
          .max(100)
          .optional(),
        size: z.string().max(80).optional(),
        minor: z.number().int().nonnegative().optional(),
        currency: z
          .string()
          .refine((c) => Object.hasOwn(ISO_4217_CURRENCIES, c), 'This currency is not known.')
          .optional(),
      }),
      // Only a wish has a day of its own. What is to be bought is asked for directly.
      soon: ({ kind, revealAt }: Kept, today) =>
        kind === 'wishlist' && revealAt && isValidLocalDate(revealAt) && revealAt >= today
          ? revealAt
          : undefined,
      finished: (before: Kept | undefined, after: Kept) =>
        after.kind === 'grocery' && !!before && !before.checked && !!after.checked,
      helps: ({ kind }: Kept) =>
        kind === 'grocery' ? ['checked', 'boughtOn', 'boughtBy', 'activity', 'soon'] : [],
      accepts: ['title', 'body', 'minorUnits', 'currency', 'url', 'tags', 'links'],
      dashboardQuery: () => ({
        filter: { deletedAt: null, 'payload.kind': 'grocery', 'payload.checked': false },
        size: 6,
      }),
    },
    {
      route: () => import('./Hearth'),
      widget: async () => ({ default: (await import('./Widget')).Widget }),
      capture: async () => ({ default: (await import('./Form')).Capture }),
      label: 'Add grocery, meal or wish',
      omnibox: () => import('./capture'),
      guide: () => import('./guide'),
      insights: () => import('./insights'),
    },
  );
}
