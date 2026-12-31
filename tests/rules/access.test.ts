import { readFileSync } from 'node:fs';
import { FirestoreDocuments } from '@adapters/firestore/documents';
import {
  approve,
  createCircle,
  type Grant,
  issue,
  type Member,
  privateScopes,
  requestJoin,
  type Scopes,
} from '@core/connections/model';
import { base, change, revise } from '@core/data/documents';
import {
  assertFails,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { afterAll, beforeAll, expect, it } from 'vitest';

let env: RulesTestEnvironment;
function client(uid?: string) {
  const db = (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).firestore();
  return new FirestoreDocuments(
    () => db as unknown as ReturnType<ConstructorParameters<typeof FirestoreDocuments>[0]>,
  );
}
let a: FirestoreDocuments, b: FirestoreDocuments, c: FirestoreDocuments, m: Member;
const scopes: Scopes = { ...privateScopes, habits: 'summary_only', tasks: 'contribute' };
const doc = (id: string, author = 'A') => ({
  ...base(id),
  author,
  cap: 'full_edit',
  shared: false,
  payload: { title: 'Secret' },
});
let root: string, tasks: string;
beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-trifena',
    firestore: { rules: readFileSync('firebase/firestore.rules', 'utf8') },
  });
  await env.clearFirestore();
  a = client('A');
  b = client('B');
  c = client('C');
  m = await createCircle(a, 'A', 'Alex', 'Home');
  root = `circles/${m.circle}`;
  tasks = `${root}/modules/tasks/items`;
});
afterAll(async () => {
  await env?.cleanup();
});
it('blocks signed out sessions and unrelated users', async () => {
  for (const repo of [client(), c])
    for (const path of [root, 'users/A', 'users/A/meta/preferences', `${tasks}/one`])
      await assertFails(repo.read(path));
});
it('owner writes own data and can query a bounded circle collection', async () => {
  await a.write([
    change('users', base('A')),
    change(tasks, doc('one')),
    change('users/A/modules/notes/items', doc('n')),
  ]);
  expect(await a.page(tasks)).toHaveLength(1);
  await assertFails(a.page(tasks, {}, undefined, 51));
});
it('hides the invite index, rejects expired and revoked capabilities', async () => {
  const { invite } = await issue(a, m, 'viewer', scopes, 1);
  await assertFails(c.page('invites'));
  await assertFails(c.write([change('invites', revise(invite, { uses: 1 }))]));
  await assertFails(issue(a, m, 'viewer', scopes, 1, -1));
  await a.write([change('invites', revise(invite, { revoked: true }))]);
  await assertFails(c.read(`invites/${invite.id}`));
  await assertFails(requestJoin(c, invite, 'C', 'C'));
});
let member: Member;
it('requires pending consent and atomic approval, consumes only one use', async () => {
  const { invite } = await issue(a, m, 'viewer', scopes, 1);
  expect(await b.read(`invites/${invite.id}`)).toBeTruthy();
  const j = await requestJoin(b, invite, 'B', 'Bea');
  await assertFails(b.read(root));
  await assertFails(
    b.write([change('memberships', { ...m, id: `${m.circle}_B`, uid: 'B' } as Member)]),
  );
  await assertFails(a.write([change('connectionRequests', revise(j, { status: 'approved' }))]));
  member = await approve(a, j, 'viewer', scopes);
  await assertFails(c.read(`invites/${invite.id}`));
  expect(await b.read(root)).toBeTruthy();
  expect(await b.page('memberships', { uid: 'B' })).toHaveLength(1);
});
it('viewer cannot write or self-promote', async () => {
  expect(await b.page(tasks)).toHaveLength(1);
  await assertFails(b.write([change(tasks, doc('two', 'B'))]));
  await assertFails(b.write([change('memberships', revise(member, { role: 'owner' }))]));
});
it('separates safe counters, personal entries, raw private modules and annotations', async () => {
  const grant: Grant = {
    ...base('A_B'),
    owner: 'A',
    viewer: 'B',
    label: 'Alex',
    ownerJoin: m.requestId,
    viewerJoin: member.requestId,
    circle: m.circle,
    name: m.name,
    role: 'editor',
    scopes,
  };
  const day = '2026-12-30';
  const summary = { ...base(`A_${day}`), actor: 'A', day, done: 2, total: 4 };
  await a.write([change('grants', grant), change('users/A/summaries', summary)]);
  expect(await b.read(`users/A/summaries/${summary.id}`)).toMatchObject({ done: 2 });
  const leak = { ...summary, notes: 'No' };
  await assertFails(a.write([change('users/A/summaries', leak)]));
  for (const path of [
    'users/A/entries/one',
    'users/A/habitLogs/x',
    `${root}/modules/habits/items/x`,
    'users/A/modules/tasks/items/x',
    'users/A/modules/notes/items/n',
  ])
    await assertFails(b.read(path));
});
it('contributor edits own only, comment scope appends without mutation', async () => {
  member = revise(member, { role: 'editor' });
  await a.write([change('memberships', member)]);
  const task = doc('two', 'B');
  await b.write([change(tasks, task)]);
  await b.write([change(tasks, revise(task, { payload: { title: 'Edit' } }))]);
  await assertFails(b.write([change(tasks, revise(doc('one'), {}))]));
  await assertFails(b.page(`${root}/modules/notes/items`));
  member = revise(member, { scopes: { ...scopes, tasks: 'comment' } });
  await a.write([change('memberships', member)]);
  await b.write([change(`${tasks}/one/comments`, { ...doc('message', 'B'), body: 'Great' })]);
  await assertFails(b.write([change(tasks, doc('three', 'B'))]));
});
it('revocation immediately closes membership and grants', async () => {
  await a.write([change('memberships', revise(member, { active: false }))]);
  await assertFails(b.read(root));
  await assertFails(b.page(tasks));
  await assertFails(b.read('users/A/summaries/A_2026-12-30'));
});
it('refuses malformed ledger entries and protects append-only history', async () => {
  const log = base('log');
  await a.write([change('users/A/auditLogs', log)]);
  await assertFails(a.write([change('users/A/auditLogs', revise(log, {}))]));
  await assertFails(a.write([change(`${root}/transactions`, log)]));
});
it('measures 1 write per private check-in and at most 12 reads per year', async () => {
  const { logBatch, clear, year } = await import('@plugins/habits/engine');
  const { makeItem } = await import('@core/data/items');
  const h = makeItem('A', {
    title: 'Walk',
    mode: 'Binary' as const,
    days: [0, 1, 2, 3, 4, 5, 6],
    interval: 1,
    start: '2026-01-01' as const,
    schedule: 'Daily' as const,
    goal: 1,
    unit: '',
    steps: [],
    anchor: 'Anytime',
    area: '',
    cue: '',
    state: 'Active' as const,
    summary: false,
  });
  const { batch } = logBatch(
    'A',
    'Asia/Kolkata',
    'users/A',
    h,
    '2026-12-30',
    { ...clear, value: 1, recorded: true },
    undefined,
    [h],
  );
  const db = client('A');
  await db.write(batch);
  expect(db.operations).toEqual({ reads: 0, writes: 1 });
  const marks = await year(db, 'A', '2026');
  expect(Object.keys(marks)).toHaveLength(1);
  expect(db.operations.reads).toBe(12);
});
it('bounds a populated personal dashboard and a debounced revision save', async () => {
  const { defaultPluginRegistry } = await import('@core/plugins/catalog');
  const { makeItem } = await import('@core/data/items');
  const { saveRevision } = await import('@core/data/drafts');
  const user = 'quota';
  const root = `users/${user}`;
  const day = '2026-12-30';
  const setup = client(user);
  const db = client(user);
  const config = defaultPluginRegistry.buildModuleConfigsForPreset(['habits', 'notes', 'tasks']);
  await setup.write([
    change('users', base(user)),
    change(`${root}/meta`, base('preferences')),
    ...config.map((c) => change(`${root}/moduleConfigs`, c)),
  ]);
  const path = `${root}/modules/notes/items`;
  const n = makeItem(user, { title: 'Day', body: 'First', pinned: true });
  const n2 = makeItem(user, { title: 'Night', body: 'Second', pinned: true });
  await setup.write([change(path, n), change(path, n2)]);
  for (const p of ['tasks', 'habits']) {
    const docs = Array.from({ length: 12 }, () =>
      makeItem(user, { title: 'Hello', state: 'Active', due: day }),
    );
    await setup.write(docs.map((d) => change(`${root}/modules/${p}/items`, d)));
  }
  await db.read(root);
  await db.read(`${root}/meta/preferences`);
  await db.page(`${root}/moduleConfigs`);
  await db.page('memberships', { uid: user });
  await db.page('grants', { viewer: user });
  for (const p of defaultPluginRegistry.getEnabledManifests(config)) {
    const q = p.dashboardQuery?.(day);
    if (!q) throw Error('Missing dashboard query');
    // Habits asks for every active one, because its ring and its shared totals need them all.
    expect(
      await db.page(`${root}/modules/${p.id}/items`, q.filter, undefined, q.size),
    ).toHaveLength(Math.min(q.size, 12));
  }
  await db.page(`${root}/habitRollups`, { id: day.slice(0, 7) }, undefined, 1);
  await db.page(`${root}/cheers`, { day }, undefined, 5);
  expect(db.operations.writes).toBe(0);
  expect(db.operations.reads).toBeLessThanOrEqual(45);
  const writer = client(user);
  await saveRevision(writer, path, user, { ...n, payload: { ...n.payload, body: 'Edited' } });
  expect(writer.operations).toEqual({ reads: 1, writes: 1 });
});
it('enforces editable sharing, single item ceiling, downgrade, and concurrent notes', async () => {
  const { makeItem } = await import('@core/data/items');
  const { saveRevision } = await import('@core/data/drafts');
  const x = client('X'),
    y = client('Y');
  const owner = await createCircle(x, 'X', 'Owner', 'Studio');
  const scopes = { habits: 'contribute', notes: 'full_edit', tasks: 'contribute' } as const;
  const { invite } = await issue(x, owner, 'editor', scopes, 2);
  const join = await requestJoin(y, invite, 'Y', 'Reader');
  const editor = await approve(x, join, 'editor', scopes);
  const path = `circles/${owner.circle}/modules/notes/items`;
  const note = makeItem('X', { title: 'Shared', body: 'First' }, true);
  const capped = makeItem('X', { title: 'View', body: 'Only' }, true, 'view_only');
  await x.write([change(path, note), change(path, capped)]);
  await assertFails(y.write([change(path, revise(capped, {}))]));
  await saveRevision(y, path, 'Y', { ...note, payload: { ...note.payload, body: 'Their edit' } });
  const copy = await saveRevision(x, path, 'X', {
    ...note,
    payload: { ...note.payload, body: 'Local edit' },
  });
  expect(copy.payload).toMatchObject({ conflictOf: note.id });
  const grant: Grant = {
    ...base('X_Y'),
    owner: 'X',
    viewer: 'Y',
    label: 'Owner',
    ownerJoin: owner.requestId,
    viewerJoin: editor.requestId,
    circle: owner.circle,
    name: owner.name,
    role: 'editor',
    scopes,
  };
  await x.write([
    change('grants', grant),
    change('users/X/modules/notes/items', note),
    change('users/X/modules/notes/items', makeItem('X', { title: 'Private' })),
  ]);
  expect(await y.page('users/X/modules/notes/items', { shared: true })).toHaveLength(1);
  await assertFails(y.page('users/X/modules/notes/items'));
  await x.write([
    change('grants', revise(grant, { scopes: privateScopes })),
    change('memberships', revise(editor, { scopes: privateScopes })),
  ]);
  await assertFails(y.read(`${path}/${note.id}`));
  await assertFails(y.read(`users/X/modules/notes/items/${note.id}`));
});

it('rejects anonymous Auth sessions and expired redemptions at server time', async () => {
  const unauth = env
    .authenticatedContext('A', { firebase: { sign_in_provider: 'anonymous', identities: {} } })
    .firestore();
  await assertFails(unauth.doc('users/A').get());
  const { invite } = await issue(a, m, 'viewer', scopes, 1);
  await env.withSecurityRulesDisabled(async (ctx) => {
    await ctx
      .firestore()
      .doc(`invites/${invite.id}`)
      .update({ expires: Date.now() - 10000 });
  });
  await assertFails(c.read(`invites/${invite.id}`));
  await assertFails(requestJoin(c, invite, 'C', 'C'));
});
it('isolates module totals and blocks raw items and comments at summary scope', async () => {
  const x = client('Anya'),
    y = client('Bea');
  const o = await createCircle(x, 'Anya', 'Anya', 'Family');
  const s = { habits: 'summary_only', notes: 'summary_only', tasks: 'summary_only' } as const;
  const { invite } = await issue(x, o, 'viewer', s, 1);
  const j = await requestJoin(y, invite, 'Bea', 'Bea');
  const v = await approve(x, j, 'viewer', s);
  const grant: Grant = {
    ...base('Anya_Bea'),
    owner: 'Anya',
    viewer: 'Bea',
    name: o.name,
    label: 'Anya',
    role: 'editor',
    ownerJoin: o.requestId,
    viewerJoin: v.requestId,
    circle: o.circle,
    scopes: s,
  };
  await x.write([change('grants', grant)]);
  const day = '2026-12-30';
  const n = { ...base(`Anya_${day}`), actor: 'Anya', day, done: 2, total: 5 };
  for (const path of ['users/Anya', `circles/${o.circle}`]) {
    for (const p of ['habits', 'tasks', 'notes']) {
      const module = `${path}/modules/${p}`;
      const agg = p === 'habits' ? `${path}/summaries` : `${module}/summaries`;
      await x.write([
        change(agg, n),
        change(`${module}/items`, { ...doc('demo', 'Anya'), shared: true }),
      ]);
      await assertFails(x.write([change(agg, { ...n, title: 'A private title' })]));
      expect(await y.page(agg, { day })).toHaveLength(1);
      await assertFails(y.read(`${module}/items/demo`));
      await assertFails(y.page(`${module}/items/demo/comments`));
      await assertFails(c.page(agg, { day }));
    }
  }
  await x.write([change('grants', revise(grant, { scopes: { ...s, notes: 'private' } }))]);
  await assertFails(y.page('users/Anya/modules/notes/summaries', { day }));
});
