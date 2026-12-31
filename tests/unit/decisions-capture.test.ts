import { MemoryDocuments } from '@adapters/memory/documents';
import type { Item } from '@core/data/item';
import { LocalDocuments } from '@core/data/local';
import { createDefaultPluginRegistry } from '@core/plugins/catalog';
import type { CaptureContext, SpaceContext } from '@core/plugins/types';
import { commit, match } from '@plugins/decisions/capture';
import type { DecisionEntry } from '@plugins/decisions/engine';
import { assertLocalDate as day } from '@shared/dates/localDate';
import { afterEach, beforeEach, expect, it } from 'vitest';

// A Wednesday.
const today = day('2026-05-20');
const ctx: CaptureContext = {
  today,
  timezone: 'Europe/Berlin',
  currency: 'EUR',
  spaceType: 'personal',
  weekStart: 'monday',
  index: [],
};
const chips = (text: string) => match(text, ctx)?.previewChips.map((c) => c.label);

it('holds a question with its day', () => {
  const found = match('decide: new laptop by friday #work', ctx);
  expect(found).toMatchObject({
    actionId: 'hold-question',
    previewTitle: 'new laptop',
    parsedPayload: {
      kind: 'decision',
      title: 'new laptop',
      tags: ['work'],
      decideBy: '2026-05-22',
    },
  });
  expect(chips('decide: new laptop by friday #work')).toEqual([
    'Open question',
    expect.stringMatching(/^Decide by Fri,? 22 May$/),
    '#work',
  ]);
  expect(chips('decide new laptop')).toEqual(['Open question', 'No date']);
  expect(match('Decision: which school', ctx)?.previewTitle).toBe('which school');
});
it('keeps a principle whole, also a long one', () => {
  expect(match('principle: Sleep on it #money', ctx)).toMatchObject({
    actionId: 'keep-principle',
    parsedPayload: { kind: 'principle', title: 'Sleep on it', tags: ['money'], context: '' },
  });
  // A day in the words is part of the sentence, not a date.
  expect(match('principle: Never sign on friday', ctx)?.previewTitle).toBe('Never sign on friday');
  const long = 'Ask twice. '.repeat(20).trim();
  const payload = match(`principle: ${long}`, ctx)?.parsedPayload as unknown as DecisionEntry;
  expect(payload.title.length).toBeLessThanOrEqual(140);
  expect(payload.context).toBe(long);
});
it('leaves everything else to others', () => {
  for (const text of [
    'decide',
    'decide:',
    'decide: #work',
    'principle:',
    'principles of design',
    'decided to go home',
    'we should decide soon',
    'buy milk',
    'spent 12 on lunch',
    'undecided about friday',
    '',
  ])
    expect(match(text, ctx), text).toBeNull();
  const off = { ...ctx, settings: { features: { principles: false } } };
  expect(match('principle: Sleep on it', off)).toBeNull();
});

// ---- What is really stored ----

let repo: LocalDocuments;
beforeEach(() => {
  const server = Promise.resolve(new MemoryDocuments());
  repo = new LocalDocuments('me', server, { status: () => {}, refused: () => {} });
});
afterEach(() => repo.close(false));
const space = (more: Partial<SpaceContext> = {}): SpaceContext => ({
  repo,
  spaceType: 'personal',
  spaceId: 'me',
  viewerUid: 'me',
  effectiveScope: 'full_edit',
  readOnly: false,
  timezone: 'Europe/Berlin',
  manifest: createDefaultPluginRegistry().getById('decisions'),
  ...more,
});
const stored = async (root = 'users/me') =>
  (await repo.page<Item<DecisionEntry>>(`${root}/modules/decisions/items`)).map((r) => r.payload);

it('stores an open question that can still be decided', async () => {
  const parsed = match('decide: new laptop by 3 june', ctx)?.parsedPayload ?? {};
  const result = await commit(space(), parsed);
  expect(result).toMatchObject({ ok: true });
  const [p] = await stored();
  expect(p).toMatchObject({
    title: 'new laptop',
    phase: 'weighing',
    decideBy: '2026-06-03',
    soon: '2026-06-03',
    status: 'Open',
    chosen: '',
    // Nothing is claimed about a feeling or a review.
    emotionalState: '',
  });
  expect(p?.reviewDate).toBeUndefined();
  if (result.ok) await result.undo?.();
  expect(
    (await repo.page<Item<DecisionEntry>>('users/me/modules/decisions/items')).filter(
      (r) => !r.deletedAt,
    ),
  ).toEqual([]);
});
it('stores a principle without a phase, and nothing for a viewer', async () => {
  const parsed = match('principle: Sleep on it', ctx)?.parsedPayload ?? {};
  await commit(space(), parsed);
  const [p] = await stored();
  expect(p).toMatchObject({ kind: 'principle', title: 'Sleep on it' });
  expect(p?.phase).toBeUndefined();
  const viewer = space({
    spaceType: 'circle',
    spaceId: 'home',
    readOnly: true,
    effectiveScope: 'view_only',
  });
  expect(await commit(viewer, parsed)).toMatchObject({ ok: false });
  expect(await stored('circles/home')).toEqual([]);
});
