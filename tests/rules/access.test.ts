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
    for (const path of [
      root,
      'users/A',
      'users/A/meta/preferences',
      'fxRates/2026-12-30',
      `${tasks}/one`,
    ])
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
  await b.write([change(`${tasks}/one/comments`, doc('message', 'B'))]);
  await assertFails(b.write([change(tasks, doc('three', 'B'))]));
});
it('revocation immediately closes membership and grants', async () => {
  await a.write([change('memberships', revise(member, { active: false }))]);
  await assertFails(b.read(root));
  await assertFails(b.page(tasks));
  await assertFails(b.read('users/A/summaries/A_2026-12-30'));
});
it('blocks future ledgers and protects append-only history', async () => {
  const log = base('log');
  await a.write([change('users/A/auditLogs', log)]);
  await assertFails(a.write([change('users/A/auditLogs', revise(log, {}))]));
  await assertFails(a.write([change(`${root}/transactions`, log)]));
});
it('measures 2 writes per private check-in and at most 12 reads per year', async () => {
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
  expect(db.operations).toEqual({ reads: 0, writes: 2 });
  const marks = await year(db, 'A', '2026');
  expect(Object.keys(marks)).toHaveLength(1);
  expect(db.operations.reads).toBe(12);
});
