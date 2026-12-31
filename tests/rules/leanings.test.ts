import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import {
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  type Firestore,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeAll, expect, it } from 'vitest';
import {
  base,
  circle,
  DAY,
  edit,
  type Fields,
  type House,
  item,
  items,
  log,
  logs,
  openHouse,
  outsiders,
  put,
} from './house';

let h: House;
beforeAll(async () => {
  h = await openHouse('demo-trifena-leanings');
});
afterAll(async () => {
  await h?.env.cleanup();
});
const leanings = `${circle}/leanings`;
const later = Date.now() + 2 * DAY;
const question = (id: string, payload: Fields = {}, more: Fields = {}) =>
  item(id, 'O', { kind: 'decision', phase: 'weighing', opensAt: later, ...payload }, more);
const leaning = (decision: string, author: string, more: Fields = {}) => ({
  ...base(`${decision}_${author}`),
  author,
  decision,
  choice: 'Move across the river',
  why: 'It is closer to the choir.',
  opensAt: later,
  ...more,
});
const read = (db: Firestore, id: string) => getDoc(doc(db, leanings, id));
/** The server's clock cannot be moved, so the seal is. */
const open = (id: string) =>
  h.env.withSecurityRulesDisabled((c) =>
    c
      .firestore()
      .doc(`${leanings}/${id}`)
      .update({ opensAt: Date.now() - 60_000 }),
  );

it('keeps a leaning from everybody else until its moment, and then opens it to the circle', async () => {
  const { owner, editor, full, viewer, counter } = h;
  await h.seed(items('decisions'), question('move'));
  await put(editor, leanings, leaning('move', 'E'));
  expect((await read(editor, 'move_E')).data()).toMatchObject({
    why: 'It is closer to the choir.',
  });
  // Neither the owner of the circle nor whoever asked gets around the seal.
  for (const db of [owner, full, viewer, counter, ...outsiders(h).map(([, db]) => db)])
    await assertFails(read(db, 'move_E'));
  await open('move_E');
  for (const db of [owner, full, viewer]) expect((await read(db, 'move_E')).exists()).toBe(true);
  // Totals only, removed, private here, or never a member: still nothing.
  for (const db of [counter, ...outsiders(h).map(([, db]) => db)])
    await assertFails(read(db, 'move_E'));
});

it('answers no list, count or search that reaches the words of others', async () => {
  const { owner, editor, full } = h;
  await h.seed(items('decisions'), question('list'));
  await put(editor, leanings, leaning('list', 'E'));
  await put(full, leanings, leaning('list', 'F'));
  const all = (db: Firestore) => collection(db, leanings);
  for (const db of [owner, editor, full]) {
    await assertFails(getDocs(query(all(db), limit(50))));
    await assertFails(getDocs(query(all(db), where('decision', '==', 'list'), limit(50))));
    await assertFails(getCountFromServer(query(all(db), limit(50))));
    await assertFails(getDocs(query(collectionGroup(db, 'leanings'), limit(50))));
  }
  await assertFails(getDocs(query(all(owner), where('author', '==', 'E'), limit(50))));
  // Guessing at the moment or at the choice finds nothing either.
  await assertFails(getDocs(query(all(owner), where('opensAt', '<=', Date.now()), limit(50))));
  await assertFails(
    getDocs(query(all(owner), where('choice', '==', 'Move across the river'), limit(50))),
  );
  const own = await getDocs(query(all(editor), where('author', '==', 'E'), limit(50)));
  expect(own.docs.every((d) => d.data().author === 'E')).toBe(true);
  await assertFails(getDocs(query(all(editor), where('author', '==', 'E'))));
  // Opening one does not open the list.
  await open('list_E');
  await assertFails(getDocs(query(all(owner), limit(50))));
});

it('refuses a leaning that is not honest about who, what or when', async () => {
  const { full } = h;
  await h.seed(items('decisions'), question('shape'));
  for (const bad of [
    { author: 'O' },
    { decision: 'other' },
    { id: 'shape_O' },
    { opensAt: Date.now() - 1000 },
    { opensAt: later - DAY },
    { opensAt: later + 1 },
    { opensAt: String(later) },
    { opensAt: null },
    { choice: '', why: '' },
    { choice: 'x'.repeat(201) },
    { choice: 5 },
    { why: 'x'.repeat(2001) },
    { why: null },
    { revision: 2 },
    { deletedAt: new Date().toISOString() },
    // A second field to whisper in would be readable by nobody and still be there.
    { note: 'They will say yes' },
    { schemaVersion: 2 },
  ])
    await assertFails(setDoc(doc(full, leanings, 'shape_F'), { ...leaning('shape', 'F'), ...bad }));
  // In somebody else's name, or under a name of one's own choosing.
  await assertFails(setDoc(doc(full, leanings, 'shape_O'), leaning('shape', 'O')));
  await assertFails(
    setDoc(doc(full, leanings, 'shape_F_2'), { ...leaning('shape', 'F'), id: 'shape_F_2' }),
  );
  await assertSucceeds(setDoc(doc(full, leanings, 'shape_F'), leaning('shape', 'F')));
});

it('takes a leaning only for an open question with this very moment', async () => {
  const { full } = h;
  await h.seed(
    items('decisions'),
    question('decided', { phase: 'decided' }),
    question('dropped', { phase: 'let_go' }),
    question('binned', {}, { deletedAt: new Date().toISOString() }),
    question('rule', { kind: 'principle' }),
    question('unsealed', { opensAt: 0 }),
    item('plain', 'O', { kind: 'decision', phase: 'weighing' }),
    // Written by an app that knew no phases.
    item('old', 'O', { kind: 'decision', opensAt: later }),
  );
  for (const id of ['decided', 'dropped', 'binned', 'rule', 'unsealed', 'plain', 'old', 'nowhere'])
    await assertFails(setDoc(doc(full, leanings, `${id}_F`), leaning(id, 'F')));
});

it('lets nobody without a voice in decisions lean', async () => {
  const { viewer, counter } = h;
  await h.seed(items('decisions'), question('voice'));
  for (const [db, uid] of [
    [viewer, 'V'],
    [counter, 'S'],
  ] as const)
    await assertFails(setDoc(doc(db, leanings, `voice_${uid}`), leaning('voice', uid)));
  for (const [, db] of outsiders(h))
    for (const uid of ['R', 'P', 'X', 'E'])
      await assertFails(setDoc(doc(db, leanings, `voice_${uid}`), leaning('voice', uid)));
});

it('keeps a leaning as it was written, before and after it opens', async () => {
  const { owner, editor } = h;
  await h.seed(items('decisions'), question('kept'));
  await put(editor, leanings, leaning('kept', 'E'));
  const tamper = async () => {
    for (const db of [editor, owner]) {
      const at = doc(db, leanings, 'kept_E');
      await assertFails(updateDoc(at, { why: 'I always said so', revision: 2 }));
      await assertFails(updateDoc(at, { opensAt: Date.now() - 1000, revision: 2 }));
      await assertFails(setDoc(at, { ...leaning('kept', 'E'), why: 'Another reason' }));
      await assertFails(deleteDoc(at));
    }
  };
  await tamper();
  await open('kept_E');
  await tamper();
});

it('sets the moment once, so nobody can read the first and seal their own after that', async () => {
  const { owner, full } = h;
  const asked = question('moment');
  const plain = item('nomoment', 'O', { kind: 'decision', phase: 'weighing' });
  await h.seed(items('decisions'), asked, plain);
  for (const db of [owner, full])
    for (const opensAt of [later + DAY, Date.now() + 60_000, 0, null, undefined])
      await assertFails(put(db, items('decisions'), edit(asked, { opensAt })));
  // Everything else about the question can still change, and so can its end.
  await put(full, items('decisions'), edit(asked, { title: 'Where to live', phase: 'decided' }));
  // A question that had no moment may get one.
  await put(owner, items('decisions'), edit(plain, { opensAt: later }));
  // One's own space has nobody to hide from, and other modules never heard of it.
  const own = item('mine', 'O', { kind: 'decision', opensAt: later });
  await h.seed(items('decisions', 'users/O'), own);
  await put(owner, items('decisions', 'users/O'), edit(own, { opensAt: 5 }));
  const task = item('task', 'O', { opensAt: later });
  await h.seed(items('tasks'), task);
  await put(owner, items('tasks'), edit(task, { opensAt: 5 }));
});

it('says who has answered, in the same commit and without a word of the answer', async () => {
  const { editor, viewer } = h;
  await h.seed(items('decisions'), question('told'));
  const batch = writeBatch(editor);
  batch.set(doc(editor, leanings, 'told_E'), leaning('told', 'E'));
  batch.set(doc(editor, logs('decisions'), '2026'), log({ told_E: { by: 'E' } }, 'told_E'));
  await batch.commit();
  const seen = (await getDoc(doc(viewer, logs('decisions'), '2026'))).data();
  expect(seen?.marks).toEqual({ told_E: { by: 'E' } });
});

it('never opens a personal decision through a grant, and has no place for one', async () => {
  const { owner } = h;
  await h.seed(items('decisions', 'users/O'), question('own'));
  await h.seed('users/O/leanings', leaning('own', 'O'));
  for (const db of [owner, h.editor, h.full, ...outsiders(h).map(([, d]) => d)]) {
    if (db !== owner) await assertFails(getDoc(doc(db, items('decisions', 'users/O'), 'own')));
    await assertFails(getDoc(doc(db, 'users/O/leanings', 'own_O')));
    await assertFails(setDoc(doc(db, 'users/O/leanings', 'own_O'), leaning('own', 'O')));
  }
});
