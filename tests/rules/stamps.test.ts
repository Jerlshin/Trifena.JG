import { assertFails } from '@firebase/rules-unit-testing';
import {
  collection,
  doc,
  documentId,
  endAt,
  type Firestore,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  type QueryConstraint,
  query,
  serverTimestamp,
  startAfter,
  Timestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeAll, expect, it } from 'vitest';
import {
  base,
  circle,
  DAY,
  edit,
  entry,
  type House,
  item,
  items,
  logged,
  logs,
  openHouse,
  outsiders,
  post,
  put,
} from './house';

let h: House;
beforeAll(async () => {
  h = await openHouse('demo-trifena-stamps');
});
afterAll(async () => {
  await h?.env.cleanup();
});
const now = () => ({ syncedAt: serverTimestamp() });
/**
 * What a clock on a device might say. Never closer than some seconds: the emulator keeps whole
 * milliseconds, so the right time guessed by chance would be taken, as it should be.
 */
const forged = () => [
  ...[-5000, 5000, -DAY, DAY].map((off) => Timestamp.fromMillis(Date.now() + off)),
  new Date(Date.now() - 5000),
];
/** An app that does not know the field reads a timestamp, copies its parts and sends them back. */
const copied = (stamp: Timestamp) => ({ seconds: stamp.seconds, nanoseconds: stamp.nanoseconds });

it('takes the stamp from the server clock and from no other, on new and changed records', async () => {
  for (const [root, id] of [
    ['users/O', 'own'],
    [circle, 'ours'],
  ] as const) {
    const path = items('notes', root);
    const note = item(id, 'O');
    for (const syncedAt of forged())
      await assertFails(put(h.owner, path, { ...note, syncedAt } as typeof note));
    await put(h.owner, path, { ...note, ...now() } as typeof note);
    const saved = (await getDoc(doc(h.owner, path, id))).data();
    expect(saved?.syncedAt).toBeInstanceOf(Timestamp);
    // The time already there is as false as any other once the record changes again.
    for (const syncedAt of [...forged(), saved?.syncedAt])
      await assertFails(put(h.owner, path, edit(note, {}, { syncedAt })));
    await put(h.owner, path, edit(note, { title: 'Later' }, now()));
  }
});
it('still takes records without a stamp, and a stamp an older app copied', async () => {
  const path = items('notes');
  const note = item('older', 'E');
  await put(h.editor, path, note);
  const second = edit(note, { title: 'Two' }, now());
  await put(h.editor, path, second);
  const stamp = (await getDoc(doc(h.editor, path, 'older'))).data()?.syncedAt as Timestamp;
  const third = edit(second, { title: 'Three' }, { syncedAt: copied(stamp) });
  await put(h.editor, path, third);
  expect((await getDoc(doc(h.editor, path, 'older'))).data()).toMatchObject({
    payload: { title: 'Three' },
    syncedAt: copied(stamp),
  });
  // No range over timestamps finds it, so it cannot pass for a fresh change.
  const found = query(
    collection(h.editor, path),
    where('syncedAt', '>=', Timestamp.fromMillis(0)),
    orderBy('syncedAt'),
    limit(50),
  );
  expect((await getDocs(found)).docs.map((d) => d.id)).not.toContain('older');
  await put(h.editor, path, edit(third, { title: 'Four' }, now()));
  expect((await getDocs(found)).docs.map((d) => d.id)).toContain('older');
  // Leaving the field out altogether is what every app did before.
  await put(h.editor, path, edit(edit(third), { title: 'Five' }, { syncedAt: null }));
  const bare = edit(edit(edit(note)), {}, { revision: 6 });
  await put(h.editor, path, bare);
  expect((await getDoc(doc(h.editor, path, 'older'))).data()).not.toHaveProperty('syncedAt');
});
it('lets everyone stamp what they may edit, and opens nothing else with it', async () => {
  const path = items('notes');
  const theirs = item('hers', 'O');
  await h.seed(path, theirs);
  await assertFails(put(h.editor, path, edit(theirs, { title: 'Mine now' }, now())));
  await assertFails(put(h.viewer, path, edit(theirs, { title: 'Mine now' }, now())));
  await assertFails(put(h.full, path, edit(theirs, {}, { ...now(), shared: false })));
  await assertFails(put(h.full, path, edit(theirs, {}, { ...now(), cap: 'view_only' })));
  await assertFails(put(h.full, path, edit(theirs, {}, { ...now(), author: 'F' })));
  await put(h.full, path, edit(theirs, { title: 'Better' }, now()));
  const open = item('open', 'O');
  await h.seed(items('notes', 'users/O'), open);
  await assertFails(
    put(h.partner, items('notes', 'users/O'), edit(open, {}, { syncedAt: forged()[0] })),
  );
  await put(h.partner, items('notes', 'users/O'), edit(open, { title: 'With you' }, now()));
});
it('stamps a ledger month, and an older app can still post to it afterwards', async () => {
  for (const [root, db, by] of [
    [circle, h.editor, 'E'],
    ['users/O', h.owner, 'O'],
  ] as const) {
    const wallet = item('cash', by, { kind: 'wallet', currency: 'EUR' });
    await put(db, items('money', root), wallet);
    const money = entry(by, { wallet: 'cash' });
    for (const syncedAt of forged())
      await assertFails(post(db, root, 'first', money, { syncedAt }));
    await post(db, root, 'first', money, now());
    for (const syncedAt of forged())
      await assertFails(post(db, root, 'second', money, { syncedAt }));
    const month = () => getDoc(doc(db, root, 'ledgerMonths', '2026-12'));
    const stamp = (await month()).data()?.syncedAt as Timestamp;
    expect(stamp).toBeInstanceOf(Timestamp);
    // Months are merged, so a stamp that is left out stays as it was.
    await post(db, root, 'second', money);
    expect((await month()).data()?.syncedAt).toEqual(stamp);
    await post(db, root, 'third', money, now());
    const last = (await month()).data();
    expect(last?.syncedAt.toMillis()).toBeGreaterThanOrEqual(stamp.toMillis());
    expect(Object.keys(last?.marks ?? {})).toHaveLength(3);
  }
});

const changes = (since: Timestamp, ...also: QueryConstraint[]) => [
  ...also,
  where('syncedAt', '>=', since),
  orderBy('syncedAt'),
];
const soon = (...also: QueryConstraint[]) => [
  ...also,
  where('deletedAt', '==', null),
  orderBy('payload.soon'),
];
const list = (db: Firestore, path: string, size: number, ...by: QueryConstraint[]) =>
  getDocs(query(collection(db, path), ...by, limit(size)));
/** The first answer of a listener, from the server. */
const heard = (db: Firestore, path: string, size: number, ...by: QueryConstraint[]) =>
  new Promise<string[]>((resolve, reject) => {
    const stop = onSnapshot(
      query(collection(db, path), ...by, limit(size)),
      { includeMetadataChanges: true },
      (snap) => {
        if (snap.metadata.fromCache) return;
        stop();
        resolve(snap.docs.map((d) => d.id));
      },
      reject,
    );
  });
it('answers "what changed" and "what is soon" for those who may look, and for nobody else', async () => {
  const since = Timestamp.fromMillis(Date.now() - 60_000);
  for (const root of ['users/O', circle]) {
    const path = items('tasks', root);
    await put(h.owner, path, item('b', 'O', { soon: '2027-01-02' }, now()));
    await put(h.owner, path, item('a', 'O', { soon: '2027-01-03' }, now()));
    await put(h.owner, path, item('c', 'O', { soon: '2027-01-01' }, { ...now(), shared: false }));
    await put(h.owner, path, item('undated', 'O', {}, now()));
    const gone = { ...now(), deletedAt: new Date().toISOString() };
    await put(h.owner, path, item('gone', 'O', { soon: '2026-12-31' }, gone));
    for (const db of root === circle ? [h.owner, h.editor, h.full, h.viewer] : [h.owner]) {
      expect(await heard(db, path, 50, ...changes(since))).toEqual([
        'b',
        'a',
        'c',
        'undated',
        'gone',
      ]);
      expect(await heard(db, path, 8, ...soon())).toEqual(['c', 'b', 'a']);
      for (const size of [51, 1000]) {
        await assertFails(list(db, path, size, ...changes(since)));
        await assertFails(list(db, path, size, ...soon()));
      }
      await assertFails(getDocs(query(collection(db, path), ...changes(since))));
      await assertFails(getDocs(query(collection(db, path), ...soon())));
    }
    const closed = outsiders(h).filter(([, db]) => root === circle || db !== h.partner);
    for (const [, db] of root === circle
      ? closed
      : [...closed, ['E', h.editor] as const, ['V', h.viewer] as const]) {
      await assertFails(list(db, path, 50, ...changes(since)));
      await assertFails(list(db, path, 8, ...soon()));
    }
  }
  // A partner must ask for shared records by name, and then gets those only.
  const path = items('tasks', 'users/O');
  const shared = where('shared', '==', true);
  await assertFails(list(h.partner, path, 50, ...changes(since)));
  await assertFails(list(h.partner, path, 8, ...soon()));
  expect(await heard(h.partner, path, 8, ...soon(shared))).toEqual(['b', 'a']);
  expect(await heard(h.partner, path, 50, ...changes(since, shared))).not.toContain('c');
  for (const p of ['money', 'journal', 'body', 'decisions', 'analytics'])
    await assertFails(list(h.partner, items(p, 'users/O'), 50, ...changes(since, shared)));
});

const count = async (db: Firestore, path: string, ...by: QueryConstraint[]) =>
  (await getCountFromServer(query(collection(db, path), ...by))).data().count;
/**
 * Compares every identifier known here with the server, in parts of 49. A part is bounded by names
 * on both sides, so with a limit of 50 one record too many or too few always shows.
 */
async function differs(db: Firestore, path: string, known: string[], ...by: QueryConstraint[]) {
  const ids = [...known].sort();
  for (let at = 0; at === 0 || at < ids.length; at += 49) {
    const part = ids.slice(at, at + 49);
    const before = ids[at - 1];
    const until = at + 49 < ids.length ? part.at(-1) : undefined;
    const found = await count(
      db,
      path,
      ...by,
      orderBy(documentId()),
      ...(before ? [startAfter(before)] : []),
      ...(until ? [endAt(until)] : []),
      limit(50),
    );
    if (found !== part.length) return true;
  }
  return false;
}
it('counts within the same limit as any list, for those who may look', async () => {
  const known = Array.from({ length: 120 }, (_, i) => `r${String(i).padStart(3, '0')}`);
  for (const root of ['users/O', circle]) {
    const path = items('library', root);
    const batch = writeBatch(h.owner);
    for (const id of known) batch.set(doc(h.owner, path, id), item(id, 'O'));
    await batch.commit();
    for (const db of root === circle ? [h.owner, h.viewer] : [h.owner]) {
      // A count looks to the rules exactly like a list, so an open one is refused as an open list is.
      await assertFails(count(db, path));
      await assertFails(count(db, path, limit(51)));
      await assertFails(count(db, path, limit(1000)));
      await assertFails(count(db, path, where('updatedAt', '>=', '2026')));
      expect(await count(db, path, limit(50))).toBe(50);
      expect(await count(db, path, where('updatedAt', '>=', '2026'), limit(50))).toBe(50);
      expect(await count(db, path, where('updatedAt', '>=', '2999'), limit(50))).toBe(0);
      expect(await differs(db, path, known)).toBe(false);
      for (const at of [0, 48, 49, 97, 119]) {
        expect(
          await differs(
            db,
            path,
            known.filter((_, i) => i !== at),
          ),
        ).toBe(true);
        expect(await differs(db, path, [...known, `${known[at]}x`])).toBe(true);
      }
    }
    for (const [, db] of outsiders(h)) {
      await assertFails(count(db, path, limit(50)));
      await assertFails(count(db, path, where('updatedAt', '>=', '2026'), limit(50)));
    }
  }
  const mine = items('library', 'users/O');
  const shared = where('shared', '==', true);
  expect(await differs(h.partner, mine, known, shared)).toBe(false);
  expect(await differs(h.owner, items('goals', 'users/O'), [])).toBe(false);
});
it('keeps every new path closed to sessions that are signed out or anonymous', async () => {
  await h.seed(logs('people', 'users/O'), { ...base('2026'), marks: {}, last: '' });
  for (const db of [h.nobody, h.anonymous, h.ghost])
    for (const root of ['users/O', circle])
      for (const p of logged) {
        await assertFails(getDoc(doc(db, logs(p, root), '2026')));
        await assertFails(list(db, logs(p, root), 50));
        await assertFails(put(db, items(p, root), item('new', 'O', {}, now())));
      }
});
