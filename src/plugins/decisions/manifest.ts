import { contentFields, live } from '@core/plugins/live';
import type { TrifenaPluginManifest } from '@core/plugins/types';
import { isValidLocalDate } from '@shared/dates/localDate';
import { z } from 'zod';
import { finished, happened, soon } from './timing';

const day = z.string().refine(isValidLocalDate, 'this day does not exist');
const flag = (key: string, label: string, description: string, defaultEnabled = true) => ({
  key,
  label,
  description,
  defaultEnabled,
});
const link = contentFields.links.element;

export function decisions(spec: TrifenaPluginManifest): TrifenaPluginManifest {
  return live(
    {
      ...spec,
      defaultAreaId: 'growth',
      sharingTier: 'circle_only',
      subFeatures: [
        flag(
          'reviews',
          'Scheduled outcome reviews',
          'Bring a decision back on its review date, to see how it looks now.',
        ),
        flag(
          'principles',
          'Personal & shared principles',
          'Keep a concise ledger of operating principles you live by.',
        ),
        flag(
          'confidence',
          'How sure you were',
          'Note how sure you are of what you expect, and see later how often it happened.',
        ),
        flag(
          'criteria',
          'What matters, with weights',
          'Score each option by up to six things that matter to you.',
          false,
        ),
      ],
      payloadSchema: z.object({
        ...contentFields,
        kind: z.enum(['decision', 'principle']),
        context: z.string(),
        options: z.array(z.string()),
        chosen: z.string(),
        assumptions: z.string(),
        emotionalState: z.string(),
        reviewDate: day.optional(),
        outcome: z.string().optional(),
        lessons: z.string().optional(),
        status: z.enum(['Open', 'Reviewed']),
        phase: z.enum(['weighing', 'decided', 'let_go']).optional(),
        decideBy: day.optional(),
        decidedOn: day.optional(),
        cases: z
          .array(
            z.object({
              id: z.string(),
              option: z.string(),
              for: z.array(z.string()),
              against: z.array(z.string()),
              cost: z
                .object({ minorUnits: z.number().int(), currency: z.string().length(3) })
                .optional(),
              undo: z.enum(['easy', 'effort', 'no']).optional(),
            }),
          )
          .optional(),
        leaning: z.string().optional(),
        criteria: z
          .array(
            z.object({ id: z.string(), name: z.string(), weight: z.number().int().min(1).max(5) }),
          )
          .optional(),
        scores: z.record(z.record(z.number().int().min(1).max(5))).optional(),
        expect: z.string().optional(),
        sure: z.number().int().min(50).max(95).optional(),
        reviews: z
          .array(
            z.object({
              id: z.string(),
              day,
              happened: z.enum(['yes', 'partly', 'no']),
              view: z.string(),
              lesson: z.string(),
              by: z.string(),
            }),
          )
          .optional(),
        reviewEvery: z.number().int().positive().optional(),
        principles: z.array(link).optional(),
        later: z
          .array(z.object({ id: z.string(), day, text: z.string(), by: z.string() }))
          .optional(),
        reason: z.string().optional(),
        closed: z.string().optional(),
        opensOn: day.optional(),
        opensAt: z.number().int().optional(),
      }),
      dashboardQuery: () => ({
        filter: { deletedAt: null },
        size: 4,
        order: { by: 'payload.soon' },
      }),
      soon,
      finished,
      happened,
      accepts: ['title', 'body', 'day', 'tags', 'links'],
    },
    {
      route: () => import('./Decisions'),
      widget: async () => ({ default: (await import('./Widget')).Widget }),
      capture: async () => ({ default: (await import('./Question')).Capture }),
      label: 'New question',
      omnibox: () => import('./capture'),
      insights: () => import('./insights'),
    },
  );
}
