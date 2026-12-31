import { assertFails } from '@firebase/rules-unit-testing';
import { doc, type Firestore, getDoc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { afterAll, beforeAll, expect, it } from 'vitest';
import {
  base,
  circle,
  day,
  edit,
  entry,
  type Fields,
  type House,
  item,
  items,
  log,
  logs,
  openHouse,
  outsiders,
  post,
  put,
} from './house';

let h: House;
beforeAll(async () => {
  h = await openHouse('demo-trifena-helping');
});
afterAll(async () => {
  await h?.env.cleanup();
});
type Row = ReturnType<typeof item>;
const now = () => ({ syncedAt: serverTimestamp() });
const tick = { checked: true, boughtOn: day, boughtBy: 'E', activity: { [day]: 1 }, soon: day };
const done = {
  ...{ lastDone: day, lastBy: 'E', activity: { [day]: 1 }, soon: '2027-01-13' },
  ...{ snoozeUntil: '2027-01-02', notYet: false, turn: 1 },
};
const finish = {
  ...{ stage: 'Done', subtasks: [{ id: 'a', title: 'One', done: true }], activity: { [day]: 1 } },
  ...{ doneOn: day, doneBy: 'E', due: '2027-01-06', soon: '2027-01-06', spent: { [day]: 25 } },
  moved: { from: day, to: '2027-01-02' },
};
const milk = (id: string, more: Fields = {}) =>
  item(id, 'O', { kind: 'grocery', checked: false, body: '', tags: [] }, more);
const windows = (id: string, more: Fields = {}) =>
  item(id, 'O', { kind: 'chore', room: 'Kitchen', cadenceDays: 14, notYet: true }, more);
const parcel = (id: string, assignee: string, more: Fields = {}) =>
  item(id, 'O', { assignee, stage: 'Inbox', due: day, subtasks: [], priority: 'Low' }, more);
/** The three things a helper may do, each with the record it is done to. */
const helps: [module: string, make: (id: string, more?: Fields) => Row, patch: Fields][] = [
  ['hearth', milk, tick],
  ['home', windows, done],
  ['tasks', (id, more) => parcel(id, 'E', more), finish],
];
let n = 0;
/** Puts a fresh record there that Olive wrote. */
async function given(module: string, row: Row, root = circle) {
  const fresh = { ...row, id: `${row.id}${n++}` };
  await h.seed(items(module, root), fresh);
  return fresh;
}

it('lets a helper tick what someone else wrote: groceries, chores, an assigned task', async () => {
  for (const [module, make, patch] of helps) {
    const path = items(module);
    // All together with a stamp, and every field alone without one, as an older app sends it.
    for (const change of [patch, ...Object.entries(patch).map(([k, v]) => ({ [k]: v }))]) {
      const row = await given(module, make('r'));
      await put(h.editor, path, edit(row, change, change === patch ? now() : {}));
      expect((await getDoc(doc(h.viewer, path, row.id))).data()?.payload).toMatchObject(change);
    }
    // And take the tick back again.
    const row = await given(module, make('r'));
    const ticked = edit(row, patch, now());
    await put(h.editor, path, ticked);
    await put(h.editor, path, { ...edit(ticked, {}, now()), payload: row.payload } as Row);
    // A cap of "contribute" on the record is enough.
    const capped = await given(module, make('r', { cap: 'contribute' }));
    await put(h.editor, path, edit(capped, patch));
  }
});
it('never lets a helper touch words, people, permissions or anything else on the record', async () => {
  for (const [module, make, patch] of helps) {
    const path = items(module);
    const row = await given(module, make('r'));
    for (const bad of [
      { title: 'Renamed' },
      { title: undefined },
      { title: 5 },
      { kind: 'other' },
      { body: 'New words' },
      { tags: ['mine'] },
      { room: 'Attic' },
      { cadenceDays: 1 },
      { priority: 'High' },
      { assignee: 'V' },
      { turns: ['E'] },
      { note: 'x' },
      { anything: true },
    ]) {
      await assertFails(put(h.editor, path, edit(row, { ...patch, ...bad }, now())));
      await assertFails(put(h.editor, path, edit(row, bad)));
    }
    for (const bad of [
      { author: 'E' },
      { shared: false },
      { cap: 'view_only' },
      { summarized: true },
      { createdAt: '2020-01-01' },
      { schemaVersion: 2 },
      { id: 'other' },
      { extra: 1 },
      { deletedAt: new Date().toISOString() },
      { deletedBy: 'E' },
      { purgeAfter: new Date().toISOString() },
      // The whole of the payload, or none of it.
      { payload: { title: row.payload.title, ...patch } },
      { payload: 'none' },
    ])
      await assertFails(put(h.editor, path, { ...edit(row, patch, now()), ...bad } as Row));
    for (const revision of [1, 3, 0])
      await assertFails(put(h.editor, path, { ...edit(row, patch), revision }));
    await put(h.editor, path, edit(row, patch, now()));
    // Two helpers at once: the second one is a revision behind and has to look again.
    await assertFails(put(h.editor, path, edit(row, patch, now())));
  }
});
it('leaves records alone that are in Trash, closed to helpers or assigned to someone else', async () => {
  for (const [module, make, patch] of helps) {
    const path = items(module);
    const away = { deletedAt: new Date().toISOString(), deletedBy: 'O' };
    for (const more of [away, { cap: 'comment' }, { cap: 'view_only' }]) {
      const row = await given(module, make('r', more));
      await assertFails(put(h.editor, path, edit(row, patch, now())));
      await assertFails(
        put(h.editor, path, edit(row, patch, { deletedAt: null, deletedBy: null })),
      );
    }
  }
  for (const assignee of ['', 'O', 'V', 'e']) {
    const row = await given('tasks', parcel('t', assignee));
    await assertFails(put(h.editor, items('tasks'), edit(row, finish, now())));
    await assertFails(put(h.editor, items('tasks'), edit(row, { ...finish, assignee: 'E' })));
  }
  const unnamed = await given('tasks', item('t', 'O', { stage: 'Inbox' }));
  await assertFails(put(h.editor, items('tasks'), edit(unnamed, finish)));
  // The names of fields count only for the kind and the module they were meant for.
  for (const kind of ['recipe', 'wishlist', undefined]) {
    const row = await given('hearth', item('r', 'O', kind ? { kind } : {}));
    await assertFails(put(h.editor, items('hearth'), edit(row, tick)));
  }
  const boiler = await given('home', item('r', 'O', { kind: 'asset' }));
  await assertFails(put(h.editor, items('home'), edit(boiler, done)));
  for (const module of ['notes', 'goals', 'travel', 'library', 'people', 'custom_tea']) {
    const row = await given(module, item('r', 'O', { kind: 'grocery', assignee: 'E' }));
    await assertFails(put(h.editor, items(module), edit(row, { checked: true })));
    await assertFails(put(h.editor, items(module), edit(row, { stage: 'Done' })));
  }
});
it('lets nobody help who may not contribute, and nobody at all in someone’s own space', async () => {
  for (const [module, make, patch] of helps) {
    const row = await given(module, make('r'));
    const path = items(module);
    for (const [, db] of [['V', h.viewer] as [string, Firestore], ...outsiders(h)])
      await assertFails(put(db, path, edit(row, patch, now())));
    // Assigned to them or not, a viewer watches.
    if (module === 'tasks') {
      const hers = await given(module, parcel('t', 'V'));
      await assertFails(put(h.viewer, path, edit(hers, finish)));
    }
    const own = `users/O`;
    const mine = await given(module, make('r', { shared: true }), own);
    await h.seed('grants', {
      ...base('O_P'),
      ...{ owner: 'O', viewer: 'P', circle: 'home', role: 'editor', label: 'O', name: 'Home' },
      ...{ ownerJoin: 'join-O', viewerJoin: 'join-P', scopes: h.every('contribute') },
    });
    expect((await getDoc(doc(h.partner, items(module, own), mine.id))).exists()).toBe(true);
    for (const [, db] of [['E', h.editor] as [string, Firestore], ...outsiders(h)])
      await assertFails(put(db, items(module, own), edit(mine, patch, now())));
  }
});
it('changes nothing for those who could already edit', async () => {
  const path = items('hearth');
  const row = await given('hearth', milk('r'));
  const renamed = edit(row, { title: 'Oat milk' }, now());
  await put(h.full, path, renamed);
  const trashed = edit(renamed, {}, { ...now(), deletedAt: 'now', deletedBy: 'F' });
  await put(h.full, path, trashed);
  await put(h.owner, path, edit(trashed, {}, { ...now(), deletedAt: null, deletedBy: null }));
  // Someone's own record can be renamed, put in Trash and brought back with "contribute".
  const own = item('eggs', 'E', { kind: 'grocery' });
  await put(h.editor, path, { ...own, ...now() } as Row);
  const gone = edit(own, { title: 'Six eggs' }, { ...now(), deletedAt: 'now', deletedBy: 'E' });
  await put(h.editor, path, gone);
  await put(h.editor, path, edit(gone, {}, { deletedAt: null, deletedBy: null }));
  // The currency of a wallet still holds, stamped or not.
  const cash = item('cash', 'O', { kind: 'wallet', currency: 'EUR' });
  await put(h.owner, items('money'), cash);
  for (const bad of [{ currency: 'USD' }, { kind: 'bill' }])
    await assertFails(put(h.owner, items('money'), edit(cash, bad, now())));
  await put(h.owner, items('money'), edit(cash, { title: 'Pocket' }, now()));
  const payday = item('salary', 'O', { kind: 'payday', soon: '2027-01-25', currency: 'EUR' });
  await put(h.owner, items('money'), payday);
  await put(h.owner, items('money'), edit(payday, { soon: '2027-02-25', currency: 'USD' }, now()));
});
it('lets a partner who may contribute change what they wrote, and only that', async () => {
  const path = items('tasks', 'users/O');
  await h.seed('grants', {
    ...base('O_P'),
    ...{ owner: 'O', viewer: 'P', circle: 'home', role: 'editor', label: 'O', name: 'Home' },
    ...{ ownerJoin: 'join-O', viewerJoin: 'join-P', scopes: h.every('contribute') },
  });
  const theirs = item('for-olive', 'P', { stage: 'Inbox' });
  await put(h.partner, path, { ...theirs, ...now() } as Row);
  // The longest way through the rules. It once ran past the 1,000 steps a request may take.
  await put(h.partner, path, edit(theirs, { stage: 'Done' }, now()));
  await assertFails(put(h.partner, path, edit(edit(theirs), {}, { shared: false })));
  const hers = item('olives', 'O');
  await h.seed(path, hers);
  await assertFails(put(h.partner, path, edit(hers, { stage: 'Done' }, now())));
});
it('stays inside the lookup limit for the heaviest changes a member makes at once', async () => {
  // Done with a chore: the record, its log and the day's totals.
  const chore = await given('home', windows('r'));
  const batch = writeBatch(h.owner);
  batch.set(doc(h.owner, items('home'), chore.id), edit(chore, done, now()));
  batch.set(doc(h.owner, logs('home'), '2026'), log({ a: { by: 'O', kind: 'done' } }, 'a', now()));
  batch.set(doc(h.owner, circle, 'modules/home/summaries', `O_${day}`), {
    ...base(`O_${day}`),
    ...{ actor: 'O', day, done: 1, total: 3 },
  });
  await batch.commit();
  // A transfer between two wallets, the bill it belongs to and the note in the history.
  for (const [id, currency] of [
    ['from', 'EUR'],
    ['to', 'IDR'],
  ] as const)
    await put(h.editor, items('money'), item(id, 'E', { kind: 'wallet', currency }));
  const bill = item('rent', 'E', { kind: 'bill', soon: day });
  await put(h.editor, items('money'), bill);
  const { split: _, ...plain } = entry('E');
  const transfer = {
    ...plain,
    ...{ kind: 'transfer', wallet: 'from', amount: -1000, homeAmount: -1000 },
    ...{ toWallet: 'to', toAmount: 190_000, toCurrency: 'IDR' },
  } as unknown as Parameters<typeof post>[3];
  const also = (action: string, item: Row): [string, Fields & { id: string }][] => [
    [items('money'), item],
    [
      `${circle}/auditLogs`,
      { ...base(action), ...{ actor: 'E', action, target: 'rent', detail: '' } },
    ],
  ];
  const paid = edit(bill, { soon: '2027-01-30' }, now());
  await post(h.editor, circle, 'swap', transfer, now(), also('pay', paid));
  const back = {
    ...transfer,
    ...{ title: 'Undo', amount: 1000, homeAmount: 1000, toAmount: -190_000, reverses: 'swap' },
  };
  const undone = edit(paid, { soon: day }, now());
  await post(h.editor, circle, 'r_swap', back, now(), also('undo', undone));
  expect((await getDoc(doc(h.viewer, circle, 'ledgerBalances', 'current'))).data()?.marks).toEqual({
    from: 0,
    to: 0,
  });
});
