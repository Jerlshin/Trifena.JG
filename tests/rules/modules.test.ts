import { readFileSync } from 'node:fs';
import { FirestoreDocuments } from '@adapters/firestore/documents';
import {
  approve,
  createCircle,
  type Grant,
  issue,
  type Member,
  modules,
  type Role,
  requestJoin,
  type Scopes,
} from '@core/connections/model';
import { audited } from '@core/data/audit';
import { base, type Change, change, collect, type Documents, revise } from '@core/data/documents';
import { makeItem } from '@core/data/items';
import type { PermissionScope } from '@core/plugins/types';
import {
  assertFails,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { answering, moodIndex } from '@plugins/journal/engine';
import {
  audit,
  type Entry,
  type MonthDoc,
  type Posted,
  posting,
  reversal,
  reversalId,
} from '@plugins/money/engine';
import { type FxTable, REFERENCE_EUR_RATES_MICROS, sameCurrency } from '@shared/money/fx';
import { ISO_4217_CURRENCIES } from '@shared/money/minorUnits';
import type { BaseDocument } from '@shared/schemas/base';
import { afterAll, beforeAll, expect, it } from 'vitest';

let env: RulesTestEnvironment;
function client(uid?: string) {
  const db = (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).firestore();
  return new FirestoreDocuments(
    () => db as unknown as ReturnType<ConstructorParameters<typeof FirestoreDocuments>[0]>,
  );
}
const every = (scope: PermissionScope): Scopes =>
  Object.fromEntries(modules.map((id) => [id, scope]));
/** Owner, editor, viewer, summary-only member, a member removed again, and a stranger. */
let owner: FirestoreDocuments,
  editor: FirestoreDocuments,
  viewer: FirestoreDocuments,
  counter: FirestoreDocuments,
  removed: FirestoreDocuments,
  stranger: FirestoreDocuments,
  nobody: FirestoreDocuments;
let founder: Member;
let circle: string;
const joined: Record<string, Member> = {};
async function admit(uid: string, role: Role, scopes: Scopes) {
  const { invite } = await issue(owner, founder, role, scopes, 1);
  const request = await requestJoin(client(uid), invite, uid, uid);
  joined[uid] = await approve(owner, request, role, scopes);
}
beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-trifena-modules',
    firestore: { rules: readFileSync('firebase/firestore.rules', 'utf8') },
  });
  await env.clearFirestore();
  owner = client('O');
  editor = client('E');
  viewer = client('V');
  counter = client('S');
  removed = client('R');
  stranger = client('X');
  nobody = client();
  founder = await createCircle(owner, 'O', 'Olive', 'Home');
  circle = `circles/${founder.circle}`;
  await admit('E', 'editor', every('contribute'));
  await admit('V', 'viewer', every('view_only'));
  await admit('S', 'viewer', {
    ...every('private'),
    habits: 'summary_only',
    tasks: 'summary_only',
    notes: 'summary_only',
    goals: 'summary_only',
  });
  await admit('R', 'editor', every('full_edit'));
  if (joined.R) await owner.write([change('memberships', revise(joined.R, { active: false }))]);
});
afterAll(async () => {
  await env?.cleanup();
});
const day = '2026-12-30';
function entry(by: string, patch: Partial<Entry> = {}): Entry {
  return {
    kind: 'expense',
    day,
    tz: 'Europe/Berlin',
    at: new Date().toISOString(),
    by,
    title: 'Market',
    category: 'Groceries',
    wallet: 'cash',
    amount: -1250,
    currency: 'EUR',
    home: 'EUR',
    homeAmount: -1250,
    fx: sameCurrency(day),
    ...patch,
  };
}
const wallet = (id: string, currency: string, by: string) => ({
  ...makeItem(by, { kind: 'wallet', title: id, type: 'Cash', currency, archived: false }, true),
  id,
});
const balance = async (repo: FirestoreDocuments, root: string) =>
  (
    await repo.read<BaseDocument & { marks: Record<string, number> }>(
      `${root}/ledgerBalances/current`,
    )
  )?.marks;

it('posts an entry, its month and its balance together, in three writes', async () => {
  const root = 'users/O';
  await owner.write([
    change(`${root}/modules/money/items`, wallet('cash', 'EUR', 'O')),
    change(`${root}/modules/money/items`, wallet('trip', 'IDR', 'O')),
  ]);
  const meter = client('O');
  await meter.write(posting(root, 'open', entry('O', { kind: 'opening', amount: 50000 })));
  expect(meter.operations).toEqual({ reads: 0, writes: 3 });
  await owner.write(posting(root, 'market', entry('O')));
  expect(await balance(owner, root)).toEqual({ cash: 48750 });
  await owner.write(
    posting(
      root,
      'swap',
      entry('O', {
        kind: 'transfer',
        amount: -10000,
        homeAmount: -10000,
        toWallet: 'trip',
        toAmount: 1_900_000,
        toCurrency: 'IDR',
      }),
    ),
  );
  expect(await balance(owner, root)).toEqual({ cash: 38750, trip: 1_900_000 });
});
it('refuses half-posted, unbalanced, mislabelled, repeated and edited entries', async () => {
  const root = 'users/O';
  const all = posting(root, 'partial', entry('O'));
  for (const skip of [0, 1, 2]) await assertFails(owner.write(all.filter((_, i) => i !== skip)));
  for (const only of [0, 1, 2]) await assertFails(owner.write(all.filter((_, i) => i === only)));
  const bent = (id: string, patch: Partial<Entry>, add?: Record<string, number>) => {
    const changes = posting(root, id, entry('O', patch));
    const last = changes[2];
    if (add && last) last.add = add;
    return owner.write(changes);
  };
  await assertFails(bent('b1', {}, { cash: -1 }));
  await assertFails(bent('b2', {}, { cash: -1250, trip: 999 }));
  await assertFails(bent('b3', { currency: 'USD' }));
  await assertFails(bent('b4', { wallet: 'missing' }));
  await assertFails(bent('b5', { amount: 0 }));
  await assertFails(bent('b6', { amount: -12.5 }));
  await assertFails(bent('b7', { by: 'E' }));
  await assertFails(bent('r_b8', {}));
  await assertFails(bent('market', {}));
  await assertFails(
    owner.write(posting(root, 'b9', { ...entry('O'), secret: 'x' } as unknown as Entry)),
  );
  // A personal ledger always moves a wallet.
  await assertFails(owner.write(posting(root, 'b10', entry('O', { wallet: '' }))));
  const month = await owner.read<MonthDoc>(`${root}/ledgerMonths/2026-12`);
  if (!month) throw Error('Missing month');
  await assertFails(owner.write([change(`${root}/ledgerMonths`, revise(month, { marks: {} }))]));
  await assertFails(
    owner.write([
      change(
        `${root}/ledgerMonths`,
        revise(month, { marks: { ...month.marks, market: entry('O', { amount: -1 }) } }),
      ),
    ]),
  );
  const books = await owner.read<BaseDocument & { marks: object }>(
    `${root}/ledgerBalances/current`,
  );
  if (!books) throw Error('Missing balances');
  await assertFails(
    owner.write([change(`${root}/ledgerBalances`, revise(books, { marks: { cash: 1e9 } }))]),
  );
  const posted = await owner.read<BaseDocument>(`${root}/transactions/market`);
  if (!posted) throw Error('Missing entry');
  await assertFails(owner.write([change(`${root}/transactions`, revise(posted, {}))]));
  const item = await owner.read<ReturnType<typeof wallet>>(`${root}/modules/money/items/cash`);
  if (!item) throw Error('Missing wallet');
  await assertFails(
    owner.write([
      change(
        `${root}/modules/money/items`,
        revise(item, { payload: { ...item.payload, currency: 'USD' } }),
      ),
    ]),
  );
  await owner.write([
    change(
      `${root}/modules/money/items`,
      revise(item, { payload: { ...item.payload, title: 'Pocket' } }),
    ),
  ]);
});
it('undoes an entry once, only as its exact opposite, and the books still add up', async () => {
  const root = 'users/O';
  const old: Posted = { ...entry('O'), id: 'market' };
  const saved = await owner.read<BaseDocument & { entry: Entry }>(`${root}/transactions/market`);
  Object.assign(old, saved?.entry);
  const back = reversal(old, 'O', new Date().toISOString());
  await assertFails(
    owner.write(posting(root, reversalId('market'), { ...back, amount: 9999, homeAmount: 9999 })),
  );
  await assertFails(
    owner.write(posting(root, reversalId('market'), { ...back, category: 'Travel' })),
  );
  await assertFails(owner.write(posting(root, 'another-name', back)));
  await owner.write([
    ...posting(root, reversalId('market'), back),
    audited(root, 'O', 'ledger.undo', 'market'),
  ]);
  await assertFails(owner.write(posting(root, reversalId('market'), back)));
  await assertFails(
    owner.write(
      posting(
        root,
        reversalId(reversalId('market')),
        reversal({ ...back, id: reversalId('market') }, 'O', new Date().toISOString()),
      ),
    ),
  );
  const months = await collect<MonthDoc>(owner, `${root}/ledgerMonths`);
  expect(audit(months, (await balance(owner, root)) ?? {})).toMatchObject({ ok: true, entries: 4 });
});
it('keeps personal money, journal and insights closed, whatever a grant says', async () => {
  const grant: Grant = {
    ...base('O_E'),
    owner: 'O',
    viewer: 'E',
    label: 'Olive',
    ownerJoin: founder.requestId,
    viewerJoin: joined.E?.requestId ?? '',
    circle: founder.circle,
    name: founder.name,
    role: 'editor',
    scopes: every('full_edit'),
  };
  await owner.write([
    change('grants', grant),
    change('users/O/modules/journal/items', { ...makeItem('O', { title: 'Mine' }, true), id: day }),
    change('users/O/modules/analytics/items', { ...makeItem('O', { title: 'N' }, true), id: 'n' }),
    change('users/O/modules/scripture/items', {
      ...makeItem('O', { title: 'Ps 23' }, true),
      id: 'v',
    }),
    change('users/O/modules/goals/items', { ...makeItem('O', { title: 'Walk' }), id: 'g' }),
  ]);
  for (const repo of [editor, viewer, stranger, nobody])
    for (const path of [
      'users/O/transactions/open',
      'users/O/ledgerMonths/2026-12',
      'users/O/ledgerBalances/current',
      'users/O/modules/money/items/cash',
      `users/O/modules/journal/items/${day}`,
      'users/O/modules/analytics/items/n',
      'users/O/journalRollups/2026-12',
      // Granted module, but this goal was never marked as shared.
      'users/O/modules/goals/items/g',
    ])
      await assertFails(repo.read(path));
  expect(await editor.read('users/O/modules/scripture/items/v')).toBeTruthy();
  await assertFails(stranger.read('users/O/modules/scripture/items/v'));
  await assertFails(editor.write(posting('users/O', 'theirs', entry('E'))));
});
it('lets contributors split costs in a circle and nobody else', async () => {
  const split = (by: string, patch: Partial<Entry> = {}) =>
    entry(by, { wallet: '', split: { paidBy: by, shares: { O: 625, E: 625 } }, ...patch });
  await owner.write(posting(circle, 's1', split('O')));
  await editor.write(posting(circle, 's2', split('E')));
  expect(
    Object.keys((await viewer.read<MonthDoc>(`${circle}/ledgerMonths/2026-12`))?.marks ?? {}),
  ).toHaveLength(2);
  await assertFails(viewer.write(posting(circle, 's3', split('V'))));
  await assertFails(editor.write(posting(circle, 's4', split('O'))));
  await assertFails(editor.write(posting(circle, 's5', split('E', { split: undefined }))));
  for (const repo of [counter, removed, stranger, nobody]) {
    await assertFails(repo.read(`${circle}/ledgerMonths/2026-12`));
    await assertFails(repo.page(`${circle}/transactions`));
  }
  for (const [uid, repo] of [
    ['S', counter],
    ['R', removed],
    ['X', stranger],
  ] as const)
    await assertFails(repo.write(posting(circle, `no-${uid}`, split(uid))));
  // Contributors undo their own entries. Undoing someone else's needs full access.
  const theirs = await owner.read<BaseDocument & { entry: Entry }>(`${circle}/transactions/s1`);
  if (!theirs) throw Error('Missing entry');
  const now = new Date().toISOString();
  await assertFails(
    editor.write(posting(circle, 'r_s1', reversal({ ...theirs.entry, id: 's1' }, 'E', now))),
  );
  await owner.write(posting(circle, 'r_s1', reversal({ ...theirs.entry, id: 's1' }, 'O', now)));
});
it('shares one well-formed rate table per day (bounded across 32 currencies) and never rewrites it', async () => {
  const today = new Date().toISOString().slice(0, 10);
  const rates = Object.fromEntries(
    Object.keys(ISO_4217_CURRENCIES).map((c) => [c, REFERENCE_EUR_RATES_MICROS[c] ?? 1_100_000]),
  );
  const table: FxTable = {
    date: today,
    asOf: today,
    source: 'frankfurter',
    rates: { ...rates, EUR: 1_000_000, INR: 98_000_000, IDR: 19_694_000_000 },
  };
  const put = (repo: FirestoreDocuments, id: string, patch: object) =>
    repo.write([change('fxRates', { ...base(id), ...table, by: 'O', ...patch } as BaseDocument)]);
  await assertFails(put(nobody, today, {}));
  await assertFails(put(owner, '2020-01-01', { date: '2020-01-01' }));
  await assertFails(put(owner, today, { by: 'E' }));
  await assertFails(put(owner, today, { source: 'me' }));
  await assertFails(put(owner, today, { note: 'extra' }));
  await assertFails(put(owner, today, { rates: { ...table.rates, USD: 1 } }));
  await assertFails(put(owner, today, { rates: { ...table.rates, JPY: 100 } }));
  await assertFails(put(owner, today, { rates: { ...table.rates, GBP: 999_000_000 } }));
  await assertFails(put(owner, today, { rates: { EUR: 1_000_000 } }));
  await put(owner, today, {});
  await assertFails(put(owner, today, { revision: 2 }));
  await assertFails(put(stranger, today, { by: 'X' }));
  expect(await stranger.read(`fxRates/${today}`)).toMatchObject({ source: 'frankfurter' });
  await assertFails(nobody.read(`fxRates/${today}`));
  await assertFails(owner.page('fxRates'));
});
it('keeps a sealed letter closed to everyone but its author until the moment it opens', async () => {
  const unlockAt = Date.now() + 86_400_000;
  const items = `${circle}/modules/notes/items`;
  const note = {
    ...makeItem('E', { title: 'Next year', body: 'Secret words' }, true),
    id: 'letter',
  };
  await editor.write([change(items, note)]);
  const id = `letter_${unlockAt}`;
  const capsule = { ...base(id), author: 'E', unlockAt, body: 'Secret words', links: [] };
  const sealed = revise(note, {
    payload: {
      title: 'Next year',
      body: '',
      capsule: { unlockDate: day, unlockAt, timezone: 'UTC', opened: false },
    } as unknown as typeof note.payload,
  });
  await assertFails(editor.write([change(`${circle}/capsules`, capsule)]));
  await assertFails(
    editor.write([
      change(`${circle}/capsules`, { ...capsule, unlockAt: Date.now() - 1 } as BaseDocument),
      change(items, sealed),
    ]),
  );
  await editor.write([change(`${circle}/capsules`, capsule), change(items, sealed)]);
  expect(await editor.read(`${circle}/capsules/${id}`)).toMatchObject({ body: 'Secret words' });
  for (const repo of [owner, viewer, counter, removed, stranger, nobody])
    await assertFails(repo.read(`${circle}/capsules/${id}`));
  await assertFails(owner.page(`${circle}/capsules`));
  expect(JSON.stringify(await viewer.read(`${items}/letter`))).not.toContain('Secret words');
  await assertFails(
    editor.write([change(`${circle}/capsules`, revise(capsule, { unlockAt: 1 } as object))]),
  );
  await env.withSecurityRulesDisabled(async (ctx) => {
    await ctx
      .firestore()
      .doc(`${circle}/capsules/${id}`)
      .update({ unlockAt: Date.now() - 60_000 });
  });
  expect(await viewer.read(`${circle}/capsules/${id}`)).toMatchObject({ body: 'Secret words' });
  for (const repo of [counter, removed, stranger, nobody])
    await assertFails(repo.read(`${circle}/capsules/${id}`));
});
it('reveals an answer only to someone who has written their own', async () => {
  const question = 'What made you laugh?';
  await owner.write(answering(circle, 'O', day, question, 'The kettle song'));
  const path = `${circle}/answers/${day}_O`;
  // Everyone in the circle can see that Olive answered, and not a word of what she wrote.
  const receipts = await editor.page(`${circle}/receipts`, { prompt: day });
  expect(receipts).toHaveLength(1);
  expect(JSON.stringify(receipts)).not.toContain('kettle');
  for (const repo of [editor, viewer, counter, removed, stranger, nobody])
    await assertFails(repo.read(path));
  await assertFails(editor.page(`${circle}/answers`));
  await assertFails(editor.page(`${circle}/answers`, { prompt: day }));
  const [answer, receipt] = answering(circle, 'E', day, question, 'Our cat') as [Change, Change];
  await assertFails(editor.write([answer]));
  await assertFails(editor.write([receipt]));
  await assertFails(
    editor.write([answer, { ...receipt, data: { ...receipt.data, body: 'leak' } as BaseDocument }]),
  );
  await assertFails(viewer.write(answering(circle, 'V', day, question, 'Peek')));
  await assertFails(editor.write(answering(circle, 'O', '2026-12-29', question, 'Not me')));
  await assertFails(editor.read(path));
  await editor.write([answer, receipt]);
  expect(await editor.read(path)).toMatchObject({ body: 'The kettle song' });
  expect(await owner.read(`${circle}/answers/${day}_E`)).toMatchObject({ body: 'Our cat' });
  // Answers from another day stay closed, and nothing can be rewritten after seeing the others.
  await owner.write(answering(circle, 'O', '2026-12-28', question, 'Earlier'));
  await assertFails(editor.read(`${circle}/answers/2026-12-28_O`));
  await assertFails(editor.write([{ ...answer, data: revise(answer.data, {}) }]));
  for (const repo of [viewer, counter, removed, stranger, nobody])
    await assertFails(repo.read(path));
  expect(await editor.page(`${circle}/answers`, { author: 'E' })).toHaveLength(1);
  const ask = { ...base('2027-01-01'), author: 'E', question: 'Where next?' };
  await editor.write([change(`${circle}/prompts`, ask)]);
  await assertFails(owner.write([change(`${circle}/prompts`, { ...ask, author: 'O' })]));
  await assertFails(stranger.read(`${circle}/prompts/2027-01-01`));
});
it('keeps an append-only access history that only managers can read', async () => {
  const [log] = [audited(circle, 'E', 'access.change', 'V', 'viewer')];
  await editor.write([log]);
  await assertFails(editor.write([{ ...log, data: revise(log.data, {}) }]));
  await assertFails(editor.write([audited(circle, 'O', 'access.change', 'V')]));
  for (const repo of [stranger, removed, nobody])
    await assertFails(repo.write([audited(circle, 'X', 'access.change', 'V')]));
  expect(await owner.page(`${circle}/auditLogs`)).toHaveLength(1);
  for (const repo of [editor, viewer, counter, removed, stranger, nobody])
    await assertFails(repo.page(`${circle}/auditLogs`));
});
it('never lets raw goals through a totals-only share, and refuses modules that cannot be shared', async () => {
  const totals = { ...base(`O_${day}`), actor: 'O', day, done: 1, total: 3 };
  await owner.write([
    change(`${circle}/modules/goals/items`, {
      ...makeItem('O', { title: 'Lisbon' }, true),
      id: 'l',
    }),
    change(`${circle}/modules/goals/summaries`, totals),
  ]);
  expect(await counter.read(`${circle}/modules/goals/summaries/O_${day}`)).toMatchObject({
    done: 1,
  });
  await assertFails(counter.read(`${circle}/modules/goals/items/l`));
  expect(await viewer.read(`${circle}/modules/goals/items/l`)).toBeTruthy();
  for (const p of ['journal', 'analytics', 'unknown'])
    await assertFails(
      owner.write([change(`${circle}/modules/${p}/items`, makeItem('O', { title: 'No' }, true))]),
    );
  const odd = { ...founder.scopes, passwords: 'full_edit' } as Scopes;
  await assertFails(issue(owner, founder, 'editor', odd, 1));
  await assertFails(
    issue(
      owner,
      founder,
      'editor',
      { ...every('private'), notes: 'everything' as PermissionScope },
      1,
    ),
  );
});
it('measures the reads and writes of the busiest pages', async () => {
  const user = client('Q');
  const root = 'users/Q';
  await user.write([change(`${root}/modules/money/items`, wallet('cash', 'EUR', 'Q'))]);
  for (let m = 1; m <= 12; m++) {
    const date = `2026-${String(m).padStart(2, '0')}-10` as const;
    await user.write(posting(root, `m${m}`, entry('Q', { day: date })));
  }
  const money = client('Q');
  for (let m = 1; m <= 12; m++)
    await money.page(
      `${root}/ledgerMonths`,
      { id: `2026-${String(m).padStart(2, '0')}` },
      undefined,
      1,
    );
  await money.page(`${root}/ledgerBalances`, {}, undefined, 1);
  await money.page(`${root}/modules/money/items`);
  await money.read(`fxRates/${new Date().toISOString().slice(0, 10)}`);
  expect(money.operations.reads).toBeLessThanOrEqual(15);
  const { saveRevision } = await import('@core/data/drafts');
  const { blankDay } = await import('@plugins/journal/engine');
  await import('@core/plugins/catalog');
  const journal = client('Q');
  const page = blankDay('Q', day);
  await saveRevision(journal, `${root}/modules/journal/items`, 'Q', {
    ...page,
    payload: { ...page.payload, mood: 4, energy: 3 },
  });
  expect(journal.operations).toEqual({ reads: 1, writes: 2 });
  expect(moodIndex(`${root}/modules/journal/items`, page)).toHaveLength(1);
  expect(await journal.read(`${root}/journalRollups/2026-12`)).toMatchObject({
    marks: { [day]: { mood: 4, energy: 3 } },
  });
});

it('patches one field of a day, also inside its maps, and leaves the rest of the day alone', async () => {
  const path = 'users/O/bodyRollups';
  const send = (repo: Documents, mark: Record<string, unknown>) =>
    repo.write([
      {
        ...change(path, { ...base('2026-11'), marks: { '2026-11-03': mark } } as BaseDocument),
        mergeKey: '2026-11-03',
        patch: true,
      },
    ]);
  const seen = async () =>
    (await owner.read<BaseDocument & { marks: Record<string, unknown> }>(`${path}/2026-11`))?.marks[
      '2026-11-03'
    ];
  // A second device that has not heard of the first one yet.
  const phone = client('O');
  await send(owner, { sleepHours: 7.5, m: { kg100: 7140 }, sym: { sore: 2, tired: 1 } });
  await Promise.all([send(phone, { ml: 250, water: 1 }), send(owner, { m: { pulse: 58 } })]);
  expect(await seen()).toEqual({
    sleepHours: 7.5,
    ml: 250,
    water: 1,
    m: { kg100: 7140, pulse: 58 },
    sym: { sore: 2, tired: 1 },
  });
  // Null takes away one field, at any depth, and is never kept as a value.
  await send(phone, { sleepHours: null, sym: { sore: null }, m: { kg100: null } });
  expect(await seen()).toEqual({ ml: 250, water: 1, m: { pulse: 58 }, sym: { tired: 1 } });
});

it('enforces v2 capability walls (body, personal decisions, custom_* Forge) and zero-cron Trash purge', async () => {
  // Hard personal_only walls: body cannot exist in circles or be read via personal grant;
  // personal decisions cannot be opened via personal grant (only Circle Co-Decisions!).
  await owner.write([
    change('users/O/bodyRollups', {
      ...base('2026-12'),
      marks: { [day]: { sleepHours: 8 } },
    } as BaseDocument),
    change('users/O/modules/decisions/items', {
      ...makeItem('O', { title: 'Private choice' }, true),
      id: 'd1',
    }),
    change('users/O/modules/custom_espresso/items', {
      ...makeItem('O', { title: 'Ethiopia' }, false),
      id: 'e1',
    }),
    change(`${circle}/modules/decisions/items`, {
      ...makeItem('O', { title: 'Move house' }, true),
      id: 'cd1',
    }),
  ]);
  await assertFails(
    owner.write([change(`${circle}/modules/body/items`, makeItem('O', { title: 'No' }, true))]),
  );
  await assertFails(
    owner.write([
      change('users/O/modules/custom_BAD!/items', makeItem('O', { title: 'No' }, false)),
    ]),
  );
  for (const repo of [editor, viewer, stranger, nobody]) {
    await assertFails(repo.read('users/O/bodyRollups/2026-12'));
    await assertFails(repo.read('users/O/modules/decisions/items/d1'));
    await assertFails(repo.read('users/O/modules/custom_espresso/items/e1'));
  }
  expect(await viewer.read(`${circle}/modules/decisions/items/cd1`)).toBeTruthy();

  // Zero-cron Trash permanent purge: forbidden on live items, allowed ONLY for owner on soft-deleted items.
  await assertFails(owner.remove(['users/O/modules/custom_espresso/items/e1']));
  const liveItem = await owner.read<BaseDocument>('users/O/modules/custom_espresso/items/e1');
  if (!liveItem) throw Error('Missing Forge item');
  await owner.write([
    change(
      'users/O/modules/custom_espresso/items',
      revise(liveItem, { deletedAt: new Date().toISOString(), deletedBy: 'O' }),
    ),
  ]);
  await assertFails(editor.remove(['users/O/modules/custom_espresso/items/e1']));
  await owner.remove(['users/O/modules/custom_espresso/items/e1']);
  expect(await owner.read('users/O/modules/custom_espresso/items/e1')).toBeNull();
});

it('enforces Secret Wishlist anti-peek, Appreciation Jar clock lock, and monthly State of Us blind reveal', async () => {
  // 1. Secret Wishlist Claim: E claims gift for O; O cannot read claim before revealAt, V can!
  const futureReveal = Date.now() + 2 * 86_400_000;
  // The server compares a claim with the wish itself, so there has to be one.
  await owner.write([
    change(`${circle}/modules/hearth/items`, {
      ...makeItem('O', { title: 'Kettle', kind: 'wishlist', recipientUid: 'O' }, true),
      id: 'wish1',
    }),
  ]);
  const claim = {
    ...base('wish1'),
    itemId: 'wish1',
    recipientUid: 'O',
    author: 'E',
    claimerLabel: 'Editor',
    revealAt: futureReveal,
  };
  await assertFails(owner.write([change(`${circle}/wishlistClaims`, { ...claim, author: 'O' })]));
  await editor.write([change(`${circle}/wishlistClaims`, claim)]);
  expect(await viewer.read(`${circle}/wishlistClaims/wish1`)).toMatchObject({
    claimerLabel: 'Editor',
  });
  for (const repo of [owner, counter, removed, stranger, nobody]) {
    await assertFails(repo.read(`${circle}/wishlistClaims/wish1`));
  }
  await env.withSecurityRulesDisabled(async (ctx) => {
    await ctx
      .firestore()
      .doc(`${circle}/wishlistClaims/wish1`)
      .update({ revealAt: Date.now() - 60_000 });
  });
  expect(await owner.read(`${circle}/wishlistClaims/wish1`)).toMatchObject({
    claimerLabel: 'Editor',
  });

  // 2. Appreciation Jar: server-clock-locked body + safe metadata receipt
  const unlockAt = Date.now() + 86_400_000;
  const jarMeta = {
    ...base('jar1'),
    author: 'E',
    authorLabel: 'Editor',
    unlockAt,
    unlockDate: '2027-12-31',
  };
  const jarNote = { ...jarMeta, body: 'Thank you for making coffee!' };
  await editor.write([
    change(`${circle}/jarReceipts`, jarMeta),
    change(`${circle}/jarNotes`, jarNote),
  ]);
  expect(await owner.read(`${circle}/jarReceipts/jar1`)).toMatchObject({
    unlockDate: '2027-12-31',
  });
  expect(await editor.read(`${circle}/jarNotes/jar1`)).toMatchObject({
    body: 'Thank you for making coffee!',
  });
  for (const repo of [owner, viewer, stranger, nobody]) {
    await assertFails(repo.read(`${circle}/jarNotes/jar1`));
  }
  await env.withSecurityRulesDisabled(async (ctx) => {
    await ctx
      .firestore()
      .doc(`${circle}/jarNotes/jar1`)
      .update({ unlockAt: Date.now() - 60_000 });
  });
  expect(await owner.read(`${circle}/jarNotes/jar1`)).toMatchObject({
    body: 'Thank you for making coffee!',
  });

  // 3. Monthly State of Us blind reveal (m_YYYY-MM prompt key)
  const monthPrompt = 'm_2026-12';
  const q = 'Monthly State of Us';
  await owner.write([
    change(`${circle}/receipts`, {
      ...base(`${monthPrompt}_O`),
      author: 'O',
      question: q,
      prompt: monthPrompt,
    } as BaseDocument),
    change(`${circle}/answers`, {
      ...base(`${monthPrompt}_O`),
      author: 'O',
      question: q,
      prompt: monthPrompt,
      body: 'So grateful',
    } as BaseDocument),
  ]);
  await assertFails(editor.read(`${circle}/answers/${monthPrompt}_O`));
  await editor.write([
    change(`${circle}/receipts`, {
      ...base(`${monthPrompt}_E`),
      author: 'E',
      question: q,
      prompt: monthPrompt,
    } as BaseDocument),
    change(`${circle}/answers`, {
      ...base(`${monthPrompt}_E`),
      author: 'E',
      question: q,
      prompt: monthPrompt,
      body: 'Me too',
    } as BaseDocument),
  ]);
  expect(await editor.read(`${circle}/answers/${monthPrompt}_O`)).toMatchObject({
    body: 'So grateful',
  });
});
