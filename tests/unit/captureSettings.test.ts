import { type Reader, scoreOmnibox } from '@core/capture/omnibox';
import { featureEnabled } from '@core/plugins/live';
import type { CaptureContext } from '@core/plugins/types';
import { expect, it } from 'vitest';

const ctx: CaptureContext = {
  today: '2026-12-31',
  timezone: 'Europe/Berlin',
  currency: 'EUR',
  spaceType: 'personal',
  weekStart: 'monday',
  index: [],
};
const reader = (id: string): Reader => ({
  plugin: { id, displayName: id },
  omnibox: {
    match: (raw, { settings }) =>
      raw.startsWith('meal') && featureEnabled(settings, 'meals')
        ? {
            pluginId: id,
            actionId: id,
            confidence: 0.9,
            previewTitle: raw,
            previewChips: [],
            parsedPayload: {},
          }
        : null,
    commit: async () => ({ ok: false, why: '' }),
  },
});

it('lets each module see its own settings, so a part that is off never answers', () => {
  const readers = [reader('kitchen'), reader('garden')];
  const ids = (settings?: Record<string, Record<string, unknown>>) =>
    scoreOmnibox('meal: soup', readers, ctx, settings && ((id) => settings[id])).map(
      (c) => c.pluginId,
    );
  expect(ids()).toEqual(['kitchen', 'garden']);
  expect(ids({ kitchen: { features: { meals: false } } })).toEqual(['garden']);
});
