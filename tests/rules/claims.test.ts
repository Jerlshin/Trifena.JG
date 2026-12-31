import { assertFails } from '@firebase/rules-unit-testing';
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
  runTransaction,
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
  openHouse,
  outsiders,
  put,
} from './house';

let h: House;
beforeAll(async () => {
  h = await openHouse('demo-trifena-claims');
});
afterAll(async () => {
  await h?.env.cleanup();
});
const claims = `${circle}/wishlistClaims`;
const wishes = items('hearth');
const wish = (id: string, author: string, payload: Fields = {}, more: Fields = {}) =>
  item(id, author, { kind: 'wishlist', recipientUid: author, ...payload }, more);
const claim = (id: string, author: string, recipientUid: string, more: Fields = {}) => ({
  ...base(id),
  itemId: id,
  recipientUid,
  author,
  claimerLabel: author,
  revealAt: Date.now() + 30 * DAY,
  ...more,
});

it('takes a claim that names the right person and a day still to come', async () => {
  await h.seed(wishes, wish('kettle', 'O'));
  for (const bad of [
    { recipientUid: 'V' },
    { recipientUid: 'E' },
    { recipientUid: '' },
    { recipientUid: null },
    { author: 'V' },
    { itemId: 'other' },
    { id: 'other' },
    { claimerLabel: 'x'.repeat(81) },
    { claimerLabel: 5 },
    { revealAt: Date.now() - DAY },
    { revealAt: Date.now() },
    { revealAt: Date.now() + DAY - 60_000 },
    { revealAt: '2030-01-01' },
    { schemaVersion: 2 },
  ])
    await assertFails(setDoc(doc(h.editor, claims, 'kettle'), claim('kettle', 'E', 'O', bad)));
  await put(h.editor, claims, claim('kettle', 'E', 'O', { revealAt: Date.now() + DAY + 60_000 }));
  // The first one has it. Nobody rewrites a claim, not even its author.
  await assertFails(put(h.full, claims, claim('kettle', 'F', 'O')));
  await assertFails(put(h.editor, claims, { ...claim('kettle', 'E', 'O'), revision: 2 }));
  await assertFails(updateDoc(doc(h.editor, claims, 'kettle'), { revealAt: 1 }));
  await assertFails(updateDoc(doc(h.owner, claims, 'kettle'), { revealAt: 1 }));
  // Everyone else may know, so nobody buys it twice.
  for (const db of [h.editor, h.full, h.viewer])
    expect((await getDoc(doc(db, claims, 'kettle'))).data()).toMatchObject({ author: 'E' });
  await assertFails(getDoc(doc(h.owner, claims, 'kettle')));
});
it('takes a claim only for a wish that is there, and not in Trash', async () => {
  await h.seed(
    wishes,
    wish('binned', 'O', {}, { deletedAt: new Date().toISOString() }),
    item('milk', 'O', { kind: 'grocery', recipientUid: 'O' }),
    item('soup', 'O', { recipientUid: 'O' }),
    // Written before the field existed: it belongs to whoever wrote it.
    item('old', 'O', { kind: 'wishlist' }),
  );
  await h.seed(items('notes'), wish('elsewhere', 'O'));
  await h.seed(items('hearth', 'users/O'), wish('private', 'O'));
  for (const id of ['binned', 'milk', 'soup', 'elsewhere', 'private', 'missing'])
    await assertFails(put(h.editor, claims, claim(id, 'E', 'O')));
  await assertFails(put(h.editor, claims, claim('old', 'E', 'V')));
  await put(h.editor, claims, claim('old', 'E', 'O'));
});
it('opens a claim to its recipient on the day the giver chose, whatever happens to the wish', async () => {
  const row = wish('scarf', 'O', { revealAt: '2027-06-01' });
  await h.seed(wishes, row);
  await put(h.editor, claims, claim('scarf', 'E', 'O'));
  const sooner = edit(row, { revealAt: '2020-01-01' });
  await put(h.owner, wishes, sooner);
  await assertFails(getDoc(doc(h.owner, claims, 'scarf')));
  await put(h.owner, wishes, edit(sooner, {}, { deletedAt: new Date().toISOString() }));
  await assertFails(getDoc(doc(h.owner, claims, 'scarf')));
  await h.seed(claims, claim('scarf', 'E', 'O', { revealAt: Date.now() - 1000 }));
  expect((await getDoc(doc(h.owner, claims, 'scarf'))).data()).toMatchObject({ author: 'E' });
});
it('keeps claims closed to viewers’ pens and to everyone outside', async () => {
  await h.seed(wishes, wish('lamp', 'O'), wish('book', 'O'));
  await h.seed(claims, claim('lamp', 'F', 'O'));
  await assertFails(put(h.viewer, claims, claim('book', 'V', 'O')));
  await assertFails(deleteDoc(doc(h.viewer, claims, 'lamp')));
  await assertFails(deleteDoc(doc(h.editor, claims, 'lamp')));
  for (const [uid, db] of outsiders(h)) {
    await assertFails(getDoc(doc(db, claims, 'lamp')));
    await assertFails(put(db, claims, claim('book', uid, 'O')));
    await assertFails(deleteDoc(doc(db, claims, 'lamp')));
  }
  // There is no list of claims, for anyone.
  for (const db of [h.owner, h.editor, h.full, h.viewer, h.stranger])
    for (const by of [
      query(collection(db, claims), limit(1)),
      query(collection(db, claims), where('recipientUid', '==', 'O'), limit(1)),
      query(collection(db, claims), where('author', '==', 'F'), limit(1)),
      query(collectionGroup(db, 'wishlistClaims'), limit(1)),
    ]) {
      await assertFails(getDocs(by));
      await assertFails(getCountFromServer(by));
    }
});
it('lets a claim be taken back, and frees one whose giver has left, but not for the recipient', async () => {
  await h.seed(wishes, wish('vase', 'V'), wish('globe', 'V'), wish('map', 'O'));
  await put(h.editor, claims, claim('vase', 'E', 'V'));
  await deleteDoc(doc(h.editor, claims, 'vase'));
  await put(h.full, claims, claim('vase', 'F', 'V'));
  // While the giver is still here, nobody else decides.
  await assertFails(deleteDoc(doc(h.editor, claims, 'vase')));
  await assertFails(deleteDoc(doc(h.owner, claims, 'vase')));
  // Rory claimed two gifts and is no longer a member.
  await h.seed(claims, claim('globe', 'R', 'V'), claim('map', 'R', 'O'));
  await assertFails(deleteDoc(doc(h.removed, claims, 'globe')));
  await assertFails(deleteDoc(doc(h.viewer, claims, 'globe')));
  await assertFails(deleteDoc(doc(h.owner, claims, 'map')));
  await deleteDoc(doc(h.owner, claims, 'globe'));
  await deleteDoc(doc(h.editor, claims, 'map'));
  await put(h.editor, claims, claim('map', 'E', 'O'));
});

/** What a call told whoever made it. Refusals all look alike to an app. */
const told = async (call: Promise<unknown>) => {
  try {
    return JSON.stringify((await call) ?? 'done');
  } catch (error) {
    return (error as { code: string }).code;
  }
};
it('tells the recipient nothing: every call ends the same with and without a claim', async () => {
  // Olive owns the circle and wrote her wish herself. Faye may edit everything. Two wishes for
  // Olive and Faye were written by Eve, which leaves them free to change the record.
  const cases: [name: string, db: Firestore, uid: string, author: string][] = [
    ['owner', h.owner, 'O', 'O'],
    ['member', h.full, 'F', 'F'],
    ['owner-for', h.owner, 'O', 'E'],
    ['member-for', h.full, 'F', 'E'],
  ];
  for (const [name, db, uid, author] of cases) {
    const pair = [`${name}-claimed`, `${name}-free`];
    for (const id of pair) await h.seed(wishes, wish(id, author, { recipientUid: uid }));
    await h.seed(claims, claim(pair[0] ?? '', 'V', uid));
    const path = (id: string) => doc(db, claims, id);
    const row = async (id: string) =>
      (await getDoc(doc(db, wishes, id))).data() as ReturnType<typeof wish>;
    const change = async (id: string, payload: Fields, more: Fields = {}) =>
      put(db, wishes, edit(await row(id), payload, more));
    const probes: [string, (id: string) => Promise<unknown>][] = [
      ['read', (id) => getDoc(path(id)).then((d) => d.exists())],
      [
        'read in a transaction',
        (id) => runTransaction(db, async (tx) => (await tx.get(path(id))).id),
      ],
      ['list', (id) => getDocs(query(collection(db, claims), where('id', '==', id), limit(1)))],
      [
        'count',
        (id) => getCountFromServer(query(collection(db, claims), where('id', '==', id), limit(1))),
      ],
      ...['O', 'E', 'F', 'V', 'nobody', ''].map(
        (to): [string, (id: string) => Promise<unknown>] => [
          `claim as if for ${to}`,
          (id) => put(db, claims, claim(id, uid, to)),
        ],
      ),
      ['claim in the name of someone else', (id) => put(db, claims, claim(id, 'E', uid))],
      ['change', (id) => updateDoc(path(id), { revealAt: 1 })],
      ['release', (id) => deleteDoc(path(id))],
      ['hand the wish to someone else', (id) => change(id, { recipientUid: 'V' })],
      ['drop the name', (id) => change(id, { recipientUid: undefined })],
      ['turn it into something else', (id) => change(id, { kind: 'grocery' })],
      ['rename', (id) => change(id, { title: 'Changed' })],
      ['claim after that', (id) => put(db, claims, claim(id, uid, 'V'))],
      [
        'hand over and claim in one commit',
        async (id) => {
          const batch = writeBatch(db);
          batch.set(doc(db, wishes, id), edit(await row(id), { recipientUid: 'V' }));
          batch.set(path(id), claim(id, uid, 'V'));
          await batch.commit();
        },
      ],
      ['put in Trash', (id) => change(id, {}, { deletedAt: 'now', deletedBy: uid })],
      ['claim in Trash', (id) => put(db, claims, claim(id, uid, 'V'))],
      ['purge', (id) => deleteDoc(doc(db, wishes, id))],
      [
        'write it anew for someone else',
        (id) => put(db, wishes, wish(id, uid, { recipientUid: 'V' })),
      ],
      ['claim the new one', (id) => put(db, claims, claim(id, uid, 'V'))],
      ['release at last', (id) => deleteDoc(path(id))],
    ];
    for (const [what, probe] of probes) {
      const [claimed, free] = [await told(probe(pair[0] ?? '')), await told(probe(pair[1] ?? ''))];
      expect(claimed, `${name}: ${what}`).toBe(free);
      // Without a name a wish falls back to its author, so dropping their own name changes nothing.
      if (/read|list|count|claim|change$|release|hand|turn/.test(what))
        expect(claimed, `${name}: ${what}`).toBe('permission-denied');
    }
    // The claim is still there, untouched by all of it.
    expect((await getDoc(doc(h.viewer, claims, pair[0] ?? ''))).data()).toMatchObject({
      author: 'V',
      recipientUid: uid,
    });
  }
});
it('keeps the person a shared wish is for, and nothing else about it', async () => {
  const row = wish('coat', 'O');
  const old = item('hat', 'O', { kind: 'wishlist' });
  await h.seed(wishes, row, old, item('tea', 'O', { kind: 'grocery' }));
  await put(h.owner, wishes, edit(row, { title: 'Warm coat', size: 'M', priceHint: '€90' }));
  // Apps fill in the name on wishes from before the field, and that must go through.
  await assertFails(put(h.owner, wishes, edit(old, { recipientUid: 'V' })));
  await put(h.owner, wishes, edit(old, { recipientUid: 'O' }));
  // In one's own space there are no claims, and nothing to protect.
  const own = wish('own', 'O');
  await put(h.owner, items('hearth', 'users/O'), own);
  await put(h.owner, items('hearth', 'users/O'), edit(own, { recipientUid: '' }));
});
