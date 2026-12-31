import { assertFails } from '@firebase/rules-unit-testing';
import {
  collection,
  collectionGroup,
  deleteDoc,
  deleteField,
  doc,
  FieldPath,
  type Firestore,
  getDoc,
  getDocs,
  increment,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { afterAll, beforeAll, expect, it } from 'vitest';
import {
  base,
  circle,
  DAY,
  day,
  type Fields,
  type House,
  item,
  items,
  log,
  logged,
  logs,
  openHouse,
  outsiders,
  put,
} from './house';

let h: House;
beforeAll(async () => {
  h = await openHouse('demo-trifena-logs');
});
afterAll(async () => {
  await h?.env.cleanup();
});
const marksIn = async (db: Firestore, path: string, year = '2026') =>
  (await getDoc(doc(db, path, year))).data()?.marks as Record<string, Fields>;
/** One mark, merged into its year the way the app sends it. */
const mark = (db: Firestore, path: string, key: string, value: unknown, more: Fields = {}) =>
  setDoc(
    doc(db, path, '2026'),
    {
      ...base('2026'),
      revision: increment(1),
      last: key,
      marks: { [key]: value },
      syncedAt: serverTimestamp(),
      ...more,
    },
    { merge: true },
  );

it('takes one signed mark per commit in a circle, from those who may contribute', async () => {
  for (const p of logged) {
    const path = logs(p);
    await assertFails(mark(h.editor, path, 'k1', { by: 'O', n: 1 }));
    await assertFails(mark(h.editor, path, 'k1', { n: 1 }));
    await assertFails(mark(h.editor, path, 'k1', 'E'));
    await assertFails(mark(h.viewer, path, 'k1', { by: 'V', n: 1 }));
    await mark(h.editor, path, 'k1', { by: 'E', n: 1 });
    await mark(h.owner, path, 'k2', { by: 'O', n: 2 });
    await mark(h.full, path, 'k3', { by: 'F', n: 3 });
    // The same rules hold for a year that already exists.
    await assertFails(mark(h.editor, path, 'k4', { by: 'O' }));
    await assertFails(mark(h.owner, path, 'k4', { by: 'E' }));
    await assertFails(mark(h.viewer, path, 'k4', { by: 'V' }));
    expect(await marksIn(h.viewer, path)).toEqual({
      k1: { by: 'E', n: 1 },
      k2: { by: 'O', n: 2 },
      k3: { by: 'F', n: 3 },
    });
  }
});
it('refuses two marks at once in a circle, and a mark that is not the one named', async () => {
  const path = logs('home');
  const before = await marksIn(h.editor, path);
  const all = (marks: Fields, last: string) =>
    setDoc(doc(h.editor, path, '2026'), log({ ...before, ...marks }, last));
  await assertFails(all({ x: { by: 'E' }, y: { by: 'E' } }, 'x'));
  await assertFails(all({ x: { by: 'E' } }, 'y'));
  await assertFails(all({ x: { by: 'E' }, k2: { by: 'O', n: 99 } }, 'x'));
  await assertFails(put(h.editor, path, log({ a: { by: 'E' }, b: { by: 'E' } }, 'a', {}, '2027')));
  await all({ x: { by: 'E' } }, 'x');
});
it('lets a mark be corrected by its writer or with full access, always under the same name', async () => {
  const path = logs('goals');
  await mark(h.editor, path, 'k1', { by: 'E', n: 10 });
  await assertFails(mark(h.editor, path, 'k2', { by: 'O', n: 0 }));
  await assertFails(mark(h.editor, path, 'k2', { by: 'E', n: 0 }));
  await assertFails(mark(h.viewer, path, 'k1', { by: 'E', n: 0 }));
  for (const db of [h.full, h.owner]) {
    await mark(db, path, 'k1', { by: 'E', n: 11 });
    await assertFails(mark(db, path, 'k1', { by: db === h.full ? 'F' : 'O', n: 11 }));
    await assertFails(mark(db, path, 'k1', { by: deleteField() }));
  }
  await assertFails(mark(h.editor, path, 'k1', { by: 'O', n: 12 }));
});
it('never lets a mark or a whole year go in a circle', async () => {
  const path = logs('people');
  const { k2: _, ...without } = await marksIn(h.owner, path);
  for (const db of [h.editor, h.full, h.owner]) {
    await assertFails(deleteDoc(doc(db, path, '2026')));
    await assertFails(put(db, path, log(without, 'k2')));
    await assertFails(put(db, path, log({}, 'k2')));
    await assertFails(mark(db, path, 'k1', deleteField()));
    // Nor may a year be put away as a whole.
    for (const away of [{ deletedAt: 'now' }, { deletedBy: 'E' }, { purgeAfter: 'now' }])
      await assertFails(mark(db, path, 'n', { by: 'E' }, away));
  }
  // Put out of sight instead, by whoever wrote it.
  await mark(h.editor, path, 'k1', { by: 'E', gone: true });
  expect((await marksIn(h.owner, path)).k1).toEqual({ by: 'E', gone: true, n: 1 });
});
it('keeps the shape of a log, in a circle and in one’s own space', async () => {
  for (const [root, db, by] of [
    [circle, h.editor, 'E'],
    ['users/O', h.owner, 'O'],
  ] as const) {
    const path = logs('library', root);
    const good = (period = '2028') => log({ a: { by } }, 'a', {}, period);
    for (const period of ['28', '20288', '2028-12', '2028bb', '2028a', '2028B', 'x2028'])
      await assertFails(put(db, path, good(period)));
    await assertFails(setDoc(doc(db, path, '2028'), good('2029')));
    for (const bent of [
      { note: 'An extra field' },
      { author: by },
      { marks: 'none' },
      { marks: [] },
      { schemaVersion: 2 },
      { revision: 0 },
      { createdAt: 5 },
      { syncedAt: Timestamp.fromMillis(Date.now() - DAY) },
      { syncedAt: Timestamp.fromMillis(Date.now() + DAY) },
    ])
      await assertFails(put(db, path, { ...good(), ...bent }));
    await put(db, path, good());
    await put(db, path, good('2028b'));
    await put(db, path, { ...good('2028z'), syncedAt: { seconds: 1, nanoseconds: 0 } } as never);
    await assertFails(
      mark(db, path, 'a', { by }, { syncedAt: Timestamp.fromMillis(Date.now() - DAY) }),
    );
    for (const p of ['tasks', 'notes', 'money', 'habits', 'journal', 'body', 'custom_tea', 'odd'])
      await assertFails(put(db, logs(p, root), good()));
  }
  await assertFails(put(h.owner, logs('goals', 'teams/home'), log({ a: { by: 'O' } }, 'a')));
});
it('restores a whole year in one write in one’s own space, and for nobody else', async () => {
  const year = Object.fromEntries(
    Array.from({ length: 400 }, (_, i) => [`m${i}`, { by: i % 2 ? 'O' : 'E', n: i }]),
  );
  for (const p of logged) {
    const path = logs(p, 'users/O');
    await put(h.owner, path, log(year, 'm0', { syncedAt: serverTimestamp() }));
    await put(h.owner, path, log({ ...year, m1: { by: 'O' }, m2: { by: 'O' } }, 'm1'));
    await assertFails(deleteDoc(doc(h.owner, path, '2026')));
  }
});
it('never opens someone’s own log to a partner, whatever the grant says', async () => {
  // The grant itself works: a shared person is there to read and to change.
  await put(h.owner, items('people', 'users/O'), item('ada', 'O'));
  expect((await getDoc(doc(h.partner, items('people', 'users/O'), 'ada'))).exists()).toBe(true);
  for (const p of logged) {
    const path = logs(p, 'users/O');
    for (const [uid, db] of [...outsiders(h), ['E', h.editor], ['F', h.full], ['V', h.viewer]] as [
      string,
      Firestore,
    ][]) {
      await assertFails(getDoc(doc(db, path, '2026')));
      // Nor does it say whether there is one.
      await assertFails(getDoc(doc(db, path, '1999')));
      await assertFails(getDocs(query(collection(db, path), limit(50))));
      await assertFails(getDocs(query(collection(db, path), where('id', '==', '2026'), limit(1))));
      await assertFails(mark(db, path, 'new', { by: uid }));
      await assertFails(put(db, path, log({ a: { by: uid } }, 'a', {}, '2031')));
      await assertFails(deleteDoc(doc(db, path, '2026')));
    }
  }
  await assertFails(getDocs(query(collectionGroup(h.partner, 'logs'), limit(1))));
});
it('opens a circle’s log to its members only, a page at a time', async () => {
  for (const p of logged) {
    const path = logs(p);
    for (const db of [h.owner, h.editor, h.full, h.viewer]) {
      expect((await getDocs(query(collection(db, path), limit(50)))).size).toBeGreaterThan(0);
      await assertFails(getDocs(collection(db, path)));
      await assertFails(getDocs(query(collection(db, path), limit(51))));
    }
    for (const [uid, db] of outsiders(h)) {
      await assertFails(getDoc(doc(db, path, '2026')));
      await assertFails(getDocs(query(collection(db, path), limit(50))));
      await assertFails(mark(db, path, 'new', { by: uid }));
      await assertFails(put(db, path, log({ a: { by: uid } }, 'a', {}, '2031')));
    }
  }
});

it('merges a patch into one mark and leaves its other fields and the other marks alone', async () => {
  const own = logs('people', 'users/O');
  const ours = logs('hearth');
  const body = 'users/O/bodyRollups';
  for (const [db, path, by] of [
    [h.owner, own, 'O'],
    [h.owner, body, 'O'],
    [h.editor, ours, 'E'],
  ] as const) {
    const ref = doc(db, path, '2026');
    const send = (value: Fields) => mark(db, path, 'k', value);
    await mark(db, path, 'other', { by, a: 1 });
    await send({ by, a: 1, b: 2, deep: { x: 1, y: 2 }, list: [1, 2] });
    // A nested merge changes the fields it names, at every depth. Lists are replaced whole.
    await send({ a: 5, deep: { y: 9 }, list: [3] });
    expect(await marksIn(db, path)).toMatchObject({ other: { by, a: 1 } });
    expect((await marksIn(db, path)).k).toEqual({
      by,
      a: 5,
      b: 2,
      deep: { x: 1, y: 9 },
      list: [3],
    });
    // One field of a mark can be taken away.
    await send({ b: deleteField() });
    expect((await marksIn(db, path)).k).toEqual({ by, a: 5, deep: { x: 1, y: 9 }, list: [3] });
    // Naming the mark replaces all of it, and only it. Two marks of one document stay apart.
    const whole = { last: 'k', syncedAt: serverTimestamp(), marks: { k: { by, c: 3 } } };
    await setDoc(
      ref,
      { ...whole, updatedAt: new Date().toISOString(), revision: increment(1) },
      { mergeFields: ['last', 'syncedAt', 'updatedAt', 'revision', new FieldPath('marks', 'k')] },
    );
    expect(await marksIn(db, path)).toMatchObject({ other: { by, a: 1 } });
    expect((await marksIn(db, path)).k).toEqual({ by, c: 3 });
  }
});
it('creates a year from a patch, and keeps both of two patches sent at the same moment', async () => {
  const path = logs('scripture');
  const at = (db: Firestore, key: string, value: Fields) =>
    setDoc(
      doc(db, path, '2030'),
      { ...base('2030'), revision: increment(1), last: key, marks: { [key]: value } },
      { merge: true },
    );
  await Promise.all([at(h.editor, 'one', { by: 'E' }), at(h.full, 'two', { by: 'F' })]);
  await Promise.all([at(h.editor, 'one', { a: 1 }), at(h.owner, 'one', { b: 2 })]);
  expect(await marksIn(h.viewer, path, '2030')).toEqual({
    one: { by: 'E', a: 1, b: 2 },
    two: { by: 'F' },
  });
  expect((await getDoc(doc(h.viewer, path, '2030'))).data()?.revision).toBe(4);
});
it('shows what a careless merge does: an empty map takes everything under it away', async () => {
  const path = 'users/O/bodyRollups';
  await mark(h.owner, path, 'k', { a: 1, b: 2 });
  await mark(h.owner, path, 'k', {});
  expect((await marksIn(h.owner, path)).k).toEqual({});
  await setDoc(doc(h.owner, path, '2026'), { ...base('2026'), marks: {} }, { merge: true });
  expect(await marksIn(h.owner, path)).toEqual({});
  // In a circle the rules refuse it, because marks would disappear.
  await assertFails(
    setDoc(doc(h.owner, logs('hearth'), '2026'), { ...base('2026'), marks: {} }, { merge: true }),
  );
  // Naming the path to one field reaches that field and nothing beside it.
  await mark(h.owner, path, day, { a: 1, b: 2 });
  await updateDoc(doc(h.owner, path, '2026'), new FieldPath('marks', day, 'a'), 8);
  expect((await marksIn(h.owner, path))[day]).toEqual({ a: 8, b: 2 });
});
