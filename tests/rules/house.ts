import { readFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, type Firestore, increment, setDoc, writeBatch } from 'firebase/firestore';

/**
 * One circle and everyone who might knock on its door. These tests speak to Firestore directly, so
 * they show what the server does with a write, whatever an app of any age sends.
 */
export type Fields = Record<string, unknown>;
export const modules = [
  'habits',
  'tasks',
  'notes',
  'money',
  'goals',
  'scripture',
  'journal',
  'rhythm',
  'people',
  'travel',
  'home',
  'library',
  'decisions',
  'hearth',
  'custom',
];
export const logged = ['goals', 'scripture', 'decisions', 'library', 'people', 'home', 'hearth'];
export const day = '2026-12-30';
export const DAY = 86_400_000;
export const circle = 'circles/home';
export const items = (module: string, root = circle) => `${root}/modules/${module}/items`;
export const logs = (module: string, root = circle) => `${root}/modules/${module}/logs`;

export function base(id: string) {
  const now = new Date().toISOString();
  return {
    id,
    schemaVersion: 1,
    revision: 1,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    deletedBy: null,
    purgeAfter: null,
  };
}
export const item = (
  id: string,
  author: string,
  payload: Fields = {},
  more: Fields = {},
): ReturnType<typeof base> & {
  author: string;
  shared: boolean;
  cap: string;
  payload: Fields;
} => ({
  ...base(id),
  author,
  shared: true,
  cap: 'full_edit',
  payload: { title: id, ...payload },
  ...more,
});
type Item = ReturnType<typeof item>;
/** The next revision of an item, with some payload fields changed. `undefined` leaves one out. */
export function edit(old: Item, payload: Fields = {}, more: Fields = {}) {
  const next = Object.entries({ ...old.payload, ...payload }).filter(([, v]) => v !== undefined);
  return { ...old, revision: old.revision + 1, payload: Object.fromEntries(next), ...more };
}
export const log = (marks: Fields, last: string, more: Fields = {}, period = '2026') => ({
  ...base(period),
  marks,
  last,
  ...more,
});
export async function put(db: Firestore, path: string, data: Fields & { id: string }) {
  await setDoc(doc(db, path, data.id), data);
}
export const entry = (by: string, patch: Fields = {}) => ({
  kind: 'expense',
  day,
  tz: 'Europe/Berlin',
  at: new Date().toISOString(),
  by,
  title: 'Market',
  category: 'Groceries',
  wallet: '',
  amount: -1250,
  currency: 'EUR',
  home: 'EUR',
  homeAmount: -1250,
  fx: { fxRateMicros: 1_000_000, inverted: false, fxSource: 'same', fxDate: day },
  split: { paidBy: by, shares: { O: 625, E: 625 } },
  ...patch,
});
/** A ledger entry the way every released app sends it. `month` is what it adds to the month. */
export async function post(
  db: Firestore,
  root: string,
  id: string,
  money: ReturnType<typeof entry> & { toWallet?: string; toAmount?: number },
  month: Fields = {},
  also: [path: string, data: Fields & { id: string }][] = [],
) {
  const batch = writeBatch(db);
  const key = day.slice(0, 7);
  batch.set(doc(db, root, 'transactions', id), {
    ...base(id),
    author: money.by,
    month: key,
    entry: money,
  });
  batch.set(
    doc(db, root, 'ledgerMonths', key),
    {
      ...base(key),
      revision: increment(1),
      year: key.slice(0, 4),
      last: id,
      marks: { [id]: money },
      ...month,
    },
    { merge: true },
  );
  if (money.wallet)
    batch.set(
      doc(db, root, 'ledgerBalances', 'current'),
      {
        ...base('current'),
        revision: increment(1),
        last: id,
        marks: {
          [money.wallet]: increment(money.amount),
          ...(money.toWallet ? { [money.toWallet]: increment(money.toAmount ?? 0) } : {}),
        },
      },
      { merge: true },
    );
  for (const [path, data] of also) batch.set(doc(db, path, data.id), data);
  await batch.commit();
}

export async function openHouse(projectId: string) {
  const env = await initializeTestEnvironment({
    projectId,
    firestore: { rules: readFileSync('firebase/firestore.rules', 'utf8') },
  });
  await env.clearFirestore();
  const as = (uid: string) => env.authenticatedContext(uid).firestore() as unknown as Firestore;
  /** Puts something in place that no rule should have to allow. */
  const seed = (path: string, ...rows: (Fields & { id: string })[]) =>
    env.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore() as unknown as Firestore;
      for (const row of rows) await put(db, path, row);
    });
  const every = (level: string) => Object.fromEntries(modules.map((m) => [m, level]));
  const member = (uid: string, role: string, scopes: Fields, active = true) => ({
    ...base(`home_${uid}`),
    circle: 'home',
    uid,
    label: uid,
    name: 'Home',
    role,
    scopes,
    active,
    requestId: `join-${uid}`,
  });
  await seed('circles', { ...base('home'), ...{ owner: 'O', name: 'Home' } });
  await seed(
    'memberships',
    member('O', 'owner', every('full_edit')),
    member('E', 'editor', every('contribute')),
    member('F', 'editor', every('full_edit')),
    member('V', 'viewer', every('view_only')),
    member('S', 'viewer', every('summary_only')),
    // The strongest role anyone but the owner can hold, and then removed.
    member('R', 'admin', every('full_edit'), false),
    // Sees nothing in the circle, but Olive opened her own space to them as far as it goes.
    member('P', 'editor', every('private')),
  );
  await seed('grants', {
    ...base('O_P'),
    ...{ owner: 'O', viewer: 'P', circle: 'home', role: 'editor', label: 'O', name: 'Home' },
    ...{ ownerJoin: 'join-O', viewerJoin: 'join-P', scopes: every('full_edit') },
  });
  const nobody = env.unauthenticatedContext().firestore() as unknown as Firestore;
  /** An anonymous session that even carries the name of someone who belongs here. */
  const anonymous = (uid: string) =>
    env
      .authenticatedContext(uid, {
        firebase: { sign_in_provider: 'anonymous', identities: {} },
      })
      .firestore() as unknown as Firestore;
  const people = {
    owner: as('O'),
    editor: as('E'),
    full: as('F'),
    viewer: as('V'),
    counter: as('S'),
    removed: as('R'),
    partner: as('P'),
    stranger: as('X'),
    nobody,
    anonymous: anonymous('O'),
    ghost: anonymous('E'),
  };
  return { env, as, seed, every, member, ...people };
}
export type House = Awaited<ReturnType<typeof openHouse>>;
/** Everyone the circle's own records are closed to, with the name they would sign with. */
export const outsiders = (h: House): [string, Firestore][] => [
  ['S', h.counter],
  ['R', h.removed],
  ['P', h.partner],
  ['X', h.stranger],
  ['E', h.nobody],
  ['O', h.anonymous],
  ['E', h.ghost],
];
