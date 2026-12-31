import { MemoryDocuments } from '@adapters/memory/documents';
import { change } from '@core/data/documents';
import { draftKey, recover } from '@core/data/drafts';
import { type Item, makeItem } from '@core/data/item';
import { keepItem } from '@core/data/save';
import { resolve } from '@core/links/graph';
import { defaultPluginRegistry as registry } from '@core/plugins/catalog';
import type { CaptureContext, SearchableItem, SpaceContext } from '@core/plugins/types';
import { append, opened } from '@plugins/notes/append';
import { commit, match } from '@plugins/notes/capture';
import {
  added,
  blanksFor,
  cleanFolder,
  dayId,
  dayOf,
  expandTemplate,
  fileName,
  fits,
  folders,
  mentionsOf,
  monthWords,
  moved,
  type Note,
  neighbours,
  note,
  opensIn,
  saying,
  sealedWords,
  search,
  searchSlowly,
  tagIndex,
  waiting,
  withAliases,
  written,
  writtenDays,
} from '@plugins/notes/engine';
import { digest, facts, metrics, readMetric, series, timeline } from '@plugins/notes/insights';
import {
  formatLocalDate,
  type LocalDateString,
  localMidnightMillis,
} from '@shared/dates/localDate';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const uid = 'me';
const root = `users/${uid}`;
const path = `${root}/modules/notes/items`;
const manifest = registry.getById('notes');
const day = (d: string) => d as LocalDateString;
let count = 0;
function made(patch: Partial<Note> = {}, meta: Partial<Item<Note>> = {}): Item<Note> {
  const n = String(++count).padStart(4, '0');
  const payload = { ...note(`Note ${n}`, '', '2026-05-03', []), ...patch };
  return {
    ...makeItem(uid, payload),
    id: `n${n}`,
    createdAt: '2026-05-03T09:00:00.000Z',
    updatedAt: '2026-05-03T09:00:00.000Z',
    ...meta,
  };
}
const entry = ({ id, payload, updatedAt }: Item<Note>): SearchableItem => ({
  id,
  pluginId: 'notes',
  entityType: 'items',
  title: payload.title,
  tags: payload.tags,
  links: payload.links,
  routePath: '/p/notes',
  updatedAt,
});
const toNote = (target: Item<Note>) => ({
  targetPlugin: 'notes',
  targetId: target.id,
  label: target.payload.title,
});
const sealedUntil = (unlockDate: string, timezone = 'Europe/Berlin') => ({
  unlockDate: day(unlockDate),
  unlockAt: localMidnightMillis(day(unlockDate), timezone),
  timezone,
  opened: false,
});
const capture = (index: SearchableItem[] = []): CaptureContext => ({
  today: day('2026-05-03'),
  timezone: 'Europe/Berlin',
  currency: 'EUR',
  spaceType: 'personal',
  weekStart: 'monday',
  index,
});
function space(repo: MemoryDocuments, items: Item<Note>[], more: Partial<SpaceContext> = {}) {
  return {
    repo,
    manifest,
    records: { notes: items },
    complete: { notes: true },
    index: items.map(entry),
    timezone: 'Europe/Berlin',
    spaceType: 'personal',
    spaceId: uid,
    viewerUid: uid,
    effectiveScope: 'full_edit',
    readOnly: false,
    ...more,
  } as SpaceContext;
}
let repo: MemoryDocuments;
beforeEach(() => {
  repo = new MemoryDocuments();
  localStorage.clear();
  count = 0;
});

describe('folders', () => {
  it('counts a note in every level above it', () => {
    const notes = ['Work/Clients', 'Work', ' work / x', '', 'Ideas', 'Work/Clients/2026'].map(
      (folder) => made({ folder }),
    );
    expect(folders(notes).map((f) => [f.path, f.level, f.count])).toEqual([
      ['Ideas', 0, 1],
      ['Work', 0, 3],
      ['Work/Clients', 1, 2],
      ['Work/Clients/2026', 2, 1],
      ['work', 0, 1],
      ['work/x', 1, 1],
    ]);
  });
  it('moves the notes below it too, and nothing that only begins the same way', () => {
    const notes = ['Work', 'Work/Clients', 'Workshop', ''].map((folder) => made({ folder }));
    expect(moved(notes, 'Work', 'Job / Now').map((m) => m.folder)).toEqual([
      'Job/Now',
      'Job/Now/Clients',
    ]);
    expect(moved(notes, 'Work', '').map((m) => m.folder)).toEqual(['', 'Clients']);
    expect(moved(notes, 'Work', 'Work')).toEqual([]);
  });
  it('reads one folder from several ways of typing it', () => {
    expect(cleanFolder(' Work // Clients / ')).toBe('Work/Clients');
    expect(cleanFolder(' / ')).toBe('');
  });
});

describe('finding', () => {
  const many = () =>
    Array.from({ length: 200 }, (_, i) =>
      made({ title: `Note ${i + 1}`, body: `Line one.\nThe kettle number ${i + 1} is blue. End.` }),
    );
  it('finds number 173 of 200 by a word in its text, and shows the sentence', () => {
    const found = search(many(), 'number 173');
    expect(found.map((f) => f.item.payload.title)).toEqual(['Note 173']);
    expect(found[0]?.snippet).toEqual({
      before: 'The kettle ',
      hit: 'number 173',
      after: ' is blue.',
    });
  });
  it('gives the same answer in slices and can be stopped', () => {
    const notes = many();
    let clock = 0;
    const steps: (() => void)[] = [];
    const pace = { now: () => (clock += 5), later: (step: () => void) => void steps.push(step) };
    let found: unknown;
    searchSlowly(notes, 'kettle', (f) => (found = f), pace);
    let turns = 0;
    while (steps.length) {
      steps.shift()?.();
      turns++;
    }
    expect(turns).toBeGreaterThan(5);
    expect(found).toEqual(search(notes, 'kettle'));
    const stopped = vi.fn();
    searchSlowly(notes, 'kettle', stopped, pace)();
    while (steps.length) steps.shift()?.();
    expect(stopped).not.toHaveBeenCalled();
  });
  it('puts titles before text, and needs every word', () => {
    const [text, title, exact] = [
      made({ title: 'Trip', body: 'Pack the solar kettle' }),
      made({ title: 'Solar kettle, second try' }),
      made({ title: 'Solar kettle' }),
    ] as const;
    const all = [text, title, exact];
    expect(search(all, 'solar kettle').map((f) => f.item.id)).toEqual(
      [exact, title, text].map((n) => n.id),
    );
    expect(search(all, 'kettle trip').map((f) => f.item.id)).toEqual([text.id]);
    expect(search(all, 'kettle moon')).toEqual([]);
  });
  it('finds other names, tags and scripts beyond Latin', () => {
    const a = made({ title: 'Plan', alias: ['Roadmap'], tags: ['வீடு'] });
    expect(search([a], 'roadmap')).toHaveLength(1);
    expect(search([a], '#வீடு')).toHaveLength(1);
  });
  it('never finds the words of a sealed note, only its title', () => {
    const letter = made({ title: 'To me', body: '', capsule: sealedUntil('2027-05-03') });
    expect(search([letter], 'to me')).toHaveLength(1);
    expect(search([letter], 'secret')).toEqual([]);
  });
  it('filters by folder, tag, month, link and shelf', () => {
    const plan = made({ title: 'Plan', folder: 'Work/Clients', tags: ['x'], pinned: true });
    const other = made({ links: [toNote(plan)], activity: { '2026-04-30': 1 } });
    const at = { today: day('2026-06-20'), timezone: 'Europe/Berlin' };
    const ids = (filter: Parameters<typeof fits>[1], mentions?: Set<string>) =>
      [plan, other].filter((n) => fits(n, filter, { ...at, mentions })).map((n) => n.id);
    expect(ids({ folder: 'Work' })).toEqual([plan.id]);
    expect(ids({ tag: 'x' })).toEqual([plan.id]);
    expect(ids({ month: '2026-04' })).toEqual([other.id]);
    expect(ids({ linked: plan.id }, new Set([other.id]))).toEqual([other.id]);
    expect(ids({ shelf: 'pinned' })).toEqual([plan.id]);
    expect(ids({ shelf: 'unsorted' })).toEqual([other.id]);
    expect(ids({ shelf: 'recent' })).toEqual([]);
    expect(ids({ shelf: 'sealed' })).toEqual([]);
  });
});

describe('text', () => {
  it('takes the first line as the title and loses nothing', () => {
    expect(written('Solar kettle')).toEqual({ title: 'Solar kettle', body: '' });
    expect(written('Solar kettle\n\nBuy glass')).toEqual({
      title: 'Solar kettle',
      body: 'Buy glass',
    });
    expect(written('# Plan\n- one')).toEqual({ title: 'Plan', body: '# Plan\n- one' });
    const long = 'word '.repeat(60).trim();
    expect(written(long).body).toBe(long);
    expect(written(long).title.length).toBeLessThanOrEqual(81);
    expect(written('Ask [[Walk]] again')).toEqual({
      title: 'Ask Walk again',
      body: 'Ask [[Walk]] again',
    });
  });
  it('adds a line as text, and to a list as an entry', () => {
    expect(added('', 'kettle')).toBe('kettle');
    expect(added('Some text\n', 'kettle')).toBe('Some text\n\nkettle');
    expect(added('- one', 'kettle')).toBe('- one\n- kettle');
    expect(added('- [x] one', 'kettle')).toBe('- [x] one\n- [ ] kettle');
    expect(added('- one', '- two')).toBe('- one\n- two');
  });
  it('fills in templates and leaves unknown names alone', () => {
    const blanks = blanksFor(day('2026-05-03'), {
      space: 'Mine',
      title: 'Call',
      timezone: 'Europe/Berlin',
      now: new Date('2026-05-03T12:05:00Z'),
    });
    expect(expandTemplate('{{date}} {{ time }} {{title}} {{space}} {{else}}', blanks)).toBe(
      '2026-05-03 14:05 Call Mine {{else}}',
    );
    expect(expandTemplate('{{weekday}}', blanks)).toBe('Sunday');
    expect(expandTemplate('{{title}}', { date: '', space: '' })).toBe('{{title}}');
    // A dollar sign in a title is a dollar sign.
    expect(expandTemplate('{{title}}', { date: '', space: '', title: "$& $'" })).toBe("$& $'");
  });
  it('names files safely in every script', () => {
    expect(fileName('a/b:c?')).toBe('a b c.md');
    expect(fileName('../..')).toBe('note.md');
    expect(fileName('நினைவுகள்')).toBe('நினைவுகள்.md');
  });
});

describe('links', () => {
  it('opens exactly the note that is named', () => {
    const plan = made({ title: 'Planning the wedding' });
    expect(resolve('Plan', [], [entry(plan)])).toBeUndefined();
  });
  it('finds a note by another name of it', () => {
    const plan = made({ title: 'Plan', alias: ['Roadmap'] });
    const index = withAliases([entry(plan)], [plan]);
    expect(resolve('roadmap', [], index)?.id).toBe(plan.id);
    const plain = [entry(plan)];
    expect(withAliases(plain, [made()])).toBe(plain);
  });
  it('knows which notes say the old title', () => {
    const plan = made({ title: 'Plan B' });
    const says = [1, 2, 3].map(() => made({ links: [{ ...toNote(plan), label: 'Plan' }] }));
    const already = made({ links: [toNote(plan)] });
    expect(saying([plan, ...says, already], plan.id, 'Plan').map((n) => n.id)).toEqual(
      says.map((n) => n.id),
    );
  });
  it('counts a title that was written before its note existed, when only one note has it', () => {
    const plan = made({ title: 'Plan' });
    const early = made({ body: 'First [[plan|the idea]], then the rest.' });
    const longer = made({ body: 'See [[Planning the wedding]].' });
    const notes = [plan, early, longer];
    expect(mentionsOf(plan.id, 'Plan', notes)).toEqual([early]);
    expect(saying(notes, plan.id, 'Plan')).toEqual([early]);
    // Two notes of one name: nobody can tell which one is meant.
    expect(mentionsOf(plan.id, 'Plan', [...notes, made({ title: 'plan' })])).toEqual([]);
  });
  it('draws at most twelve notes a side and counts the rest', () => {
    const plan = made({ title: 'Plan' });
    const mentions = Array.from({ length: 15 }, () => made({ links: [toNote(plan)] }));
    const linked = made();
    const me = { ...plan, payload: { ...plan.payload, links: [toNote(linked), toNote(plan)] } };
    const { links, mentions: into } = neighbours(me, [me, linked, ...mentions]);
    expect(links).toEqual({ notes: [linked], more: 0 });
    expect(into.notes).toHaveLength(12);
    expect(into.more).toBe(3);
  });
});

describe('overviews, checked by hand', () => {
  it('counts tags, days and months', () => {
    const notes = [
      made({ tags: ['bee', 'apple'], activity: { '2026-05-03': 1 } }),
      made({ tags: ['apple', 'apple'], activity: { '2026-05-03': 1 } }),
      made({ tags: ['7up'], activity: { '2026-05-31': 1 } }),
    ];
    expect(tagIndex(notes)).toEqual([
      { letter: '#', tags: [{ tag: '7up', count: 1 }] },
      { letter: 'A', tags: [{ tag: 'apple', count: 2 }] },
      { letter: 'B', tags: [{ tag: 'bee', count: 1 }] },
    ]);
    expect([...writtenDays(notes)]).toEqual([
      ['2026-05-03', 2],
      ['2026-05-31', 1],
    ]);
    expect(monthWords('2026-05', 11)).toBe('11 notes in May 2026');
    expect(monthWords('2026-05', 1)).toBe('1 note in May 2026');
    expect(monthWords('2026-05', 0)).toBe('No notes in May 2026');
  });
  it('dates an old note without activity by the calendar of its writer', () => {
    const late = made({ activity: {} }, { createdAt: '2026-05-03T23:30:00.000Z' });
    expect(dayOf(late, 'Europe/Berlin')).toBe('2026-05-04');
    expect(dayOf(late, 'America/New_York')).toBe('2026-05-03');
  });
});

describe('time capsules', () => {
  it('want to be seen on the day they open, until they are opened', () => {
    const letter = made({ capsule: sealedUntil('2026-12-24') });
    const at = (item: Item<Note>) => manifest?.soon?.(item.payload as never, '2026-05-03');
    expect(at(letter)).toBe('2026-12-24');
    expect(at(made())).toBeUndefined();
    expect(at(made({ capsule: { ...sealedUntil('2026-12-24'), opened: true } }))).toBeUndefined();
  });
  it('open at midnight where they were sealed', () => {
    const berlin = sealedUntil('2026-12-24', 'Europe/Berlin').unlockAt;
    const samoa = sealedUntil('2026-12-24', 'Pacific/Apia').unlockAt;
    expect(new Date(berlin).toISOString()).toBe('2026-12-23T23:00:00.000Z');
    expect(new Date(samoa).toISOString()).toBe('2026-12-23T11:00:00.000Z');
  });
  it('say what is true about who can read them', () => {
    const date = formatLocalDate(day('2026-12-24'), undefined, {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    expect(sealedWords(day('2026-12-24'), true)).toBe(`Nobody else can open this before ${date}`);
    expect(sealedWords(day('2026-12-24'), false)).toBe(`Hidden until ${date}`);
    expect(opensIn(day('2026-06-13'), day('2026-05-03'))).toBe('Opens in 41 days');
    expect(opensIn(day('2026-05-04'), day('2026-05-03'))).toBe('Opens tomorrow');
    expect(opensIn(day('2026-05-03'), day('2026-05-03'))).toBe('Ready to open');
  });
  it('stand in the order they open', () => {
    const [late, open, soon] = [
      made({ capsule: sealedUntil('2028-01-01') }),
      made(),
      made({ capsule: sealedUntil('2027-01-01') }),
    ] as const;
    expect(waiting([late, open, soon])).toEqual([soon, late]);
  });
  it('announce only the moment they are opened', () => {
    const sealed = made({ capsule: sealedUntil('2026-01-01') }).payload;
    const open = { ...sealed, capsule: { ...sealedUntil('2026-01-01'), opened: true } };
    const happened = (a: Note | undefined, b: Note) => manifest?.happened?.(a as never, b as never);
    expect(happened(sealed, open)).toEqual(['capsule.opened']);
    expect(happened(open, open)).toEqual([]);
    expect(happened(sealed, sealed)).toEqual([]);
    expect(happened(undefined, open)).toEqual([]);
  });
});

describe('records from before', () => {
  const old = { ...note('Plan', 'Text', '2024-01-01', []), folder: 'Notebook' };
  it('are read, and an edit leaves everything else as it was', () => {
    expect(manifest?.payloadSchema?.safeParse(old).success).toBe(true);
    const item = makeItem(uid, old);
    const desk = { repo, root, plugin: 'notes', uid, owner: true, personal: true, manifest };
    const { item: saved } = keepItem(desk, { ...item, payload: { ...old, pinned: true } });
    expect(saved.payload).toEqual({ ...old, pinned: true });
  });
  it('take the new fields', () => {
    const next = {
      ...old,
      template: true,
      day: '2026-05-03',
      alias: ['Roadmap'],
      changed: { by: uid, revision: 3 },
      soon: '2026-05-03',
    };
    expect(manifest?.payloadSchema?.safeParse(next).success).toBe(true);
    expect(dayId(day('2026-05-03'))).toBe('day-2026-05-03');
  });
});

describe('what other rooms hear', () => {
  const range = { startDate: '2026-05-01', endDate: '2026-05-31' };
  const letter = () =>
    made({ title: 'To me', body: '', capsule: sealedUntil('2026-05-20'), tags: ['home'] });
  it('says when notes were begun and when a letter opens', async () => {
    const notes = [
      made({ title: 'Plan', body: '\nFirst line\nSecond', activity: { '2026-05-03': 1 } }),
      made({ title: 'Later', activity: { '2026-06-01': 1 } }),
      letter(),
    ];
    const events = await timeline?.(space(repo, notes), range);
    expect(events?.map((e) => [e.date, e.title, e.subtitle, e.kind])).toEqual([
      ['2026-05-03', 'Plan', 'First line', 'reflection'],
      ['2026-05-20', 'Time capsule opens: To me', undefined, 'memory'],
    ]);
    expect(events?.[0]?.routePath).toBe(`/p/notes/item/${notes[0]?.id}`);
  });
  it('counts notes written, checked by hand', async () => {
    const notes = [
      made({ activity: { '2026-05-03': 1 } }),
      made({ activity: { '2026-05-03': 1 } }),
      made({ activity: { '2026-05-09': 1 } }),
      made({ activity: { '2026-06-09': 1 } }),
    ];
    const ctx = space(repo, notes);
    const rows = await series(ctx, range);
    expect(rows[0]?.points).toEqual([
      { date: '2026-05-03', value: 2 },
      { date: '2026-05-09', value: 1 },
    ]);
    expect((await digest?.(ctx, range, rows))?.headline).toBe('3 notes written');
    expect((await readMetric?.(ctx, 'written', range))?.value).toBe(3);
    expect(await metrics?.(ctx)).toEqual([
      { id: 'written', label: 'Notes written', unit: 'notes', scale: 0 },
    ]);
  });
  it('answers for a day and a tag', async () => {
    const notes = [made({ title: 'Plan', tags: ['home'] }), letter(), made({ tags: ['home'] })];
    const ctx = space(repo, notes);
    expect(await facts?.(ctx, { about: { day: day('2026-05-20') } })).toMatchObject([
      { label: 'To me', formatted: 'Opens' },
    ]);
    expect(await facts?.(ctx, { about: { day: day('2026-05-03') } })).toHaveLength(2);
    expect(await facts?.(ctx, { about: { tag: 'home' } })).toMatchObject([
      { formatted: '3 notes', value: 3 },
    ]);
    expect(await facts?.(ctx, { about: { tag: 'nothing' } })).toEqual([]);
  });
});

describe('a typed line', () => {
  const plan = made({ title: 'Ideas' });
  const task = { ...entry(made({ title: 'Walk' })), pluginId: 'tasks', id: 't' };
  it('becomes a note when it asks for one', () => {
    expect(match('note solar kettle #garden', capture())).toMatchObject({
      previewTitle: 'solar kettle',
      previewChips: [{ label: 'Note' }, { label: '#garden' }],
    });
    expect(match('idea: solar kettle', capture())?.previewTitle).toBe('solar kettle');
    expect(match('note constructor', capture())?.previewTitle).toBe('constructor');
  });
  it('is left to others when it does not', () => {
    for (const line of [
      'buy milk',
      'notebook 12 euro',
      'notes',
      'note',
      'ideas for tomorrow',
      'no',
      '[[Walk]] at noon',
      '[[Ideas]]',
    ])
      expect(match(line, capture([entry(plan), task])), line).toBeNull();
  });
  it('is added to the note it names exactly', () => {
    const index = [entry(plan), entry(made({ title: 'Ideas for later' }))];
    expect(match('[[ideas]] solar kettle', capture(index))).toMatchObject({
      confidence: 0.96,
      previewChips: [{ label: 'Added to Ideas' }],
      parsedPayload: { id: plan.id, line: 'solar kettle' },
    });
    expect(match('[[Idea]] solar kettle', capture(index))).toMatchObject({
      previewChips: [{ label: 'New note: Idea' }],
    });
  });
  it('is stored on the day of the person, not of Greenwich', async () => {
    vi.useFakeTimers({ now: new Date('2026-05-03T22:30:00Z'), toFake: ['Date'] });
    const result = await commit(space(repo, []), { text: 'Late thought #sky', tags: ['sky'] });
    vi.useRealTimers();
    expect(result).toMatchObject({ ok: true, label: 'Late thought #sky' });
    const [saved] = await repo.page<Item<Note>>(path);
    expect(saved?.payload).toMatchObject({ activity: { '2026-05-04': 1 }, tags: ['sky'] });
  });
  it('adds to a note, keeps what is there, and can be taken back', async () => {
    const item = made({ title: 'Ideas', body: '- tent' });
    await repo.write([change(path, item)]);
    const body = async () => (await repo.read<Item<Note>>(`${path}/${item.id}`))?.payload.body;
    const result = await commit(space(repo, [item]), { to: 'ideas', line: 'solar kettle' });
    expect(result).toMatchObject({ ok: true, label: 'solar kettle · added to Ideas' });
    await vi.waitFor(async () => expect(await body()).toBe('- tent\n- solar kettle'));
    if (result.ok) result.undo?.();
    await vi.waitFor(async () => expect(await body()).toBe('- tent'));
  });
  it('makes the note when nobody has that title yet', async () => {
    await commit(space(repo, []), { to: 'Ideas', line: 'solar kettle' });
    const [saved] = await repo.page<Item<Note>>(path);
    expect(saved?.payload).toMatchObject({ title: 'Ideas', body: 'solar kettle' });
  });
  it('says why it cannot be added', async () => {
    const letter = made({ title: 'To me', capsule: sealedUntil('2099-01-01') });
    const full = made({ title: 'Full', body: 'x'.repeat(39_999) });
    await repo.write([change(path, letter), change(path, full)]);
    const ctx = space(repo, [letter, full]);
    expect(await commit(ctx, { to: 'To me', line: 'more' })).toMatchObject({ ok: false });
    expect(await commit(ctx, { to: 'Full', line: 'more' })).toEqual({
      ok: false,
      why: '“Full” is full. Start a second note.',
    });
    const theirs = made({ title: 'Theirs' }, { author: 'maya' });
    const reader = { effectiveScope: 'contribute', spaceType: 'circle', spaceId: 'c' } as const;
    expect(await commit(space(repo, [theirs], reader), { to: 'Theirs', line: 'x' })).toEqual({
      ok: false,
      why: 'You can read “Theirs”, but not write in it.',
    });
  });
});

describe('adding a line', () => {
  const shelf = () => ({ repo, uid, path, root, index: [] });
  it('never writes over what another device saved', async () => {
    const old = made({ title: 'Ideas', body: 'one' });
    await repo.write([change(path, { ...old, revision: 1 })]);
    const newer = { ...old, revision: 2, payload: { ...old.payload, body: 'one\n\ntwo' } };
    await repo.write([change(path, newer, 1)]);
    // This device still has the first revision.
    await append(shelf(), old, 'three');
    await vi.waitFor(async () =>
      expect((await repo.read<Item<Note>>(`${path}/${old.id}`))?.payload.body).toBe(
        'one\n\ntwo\n\nthree',
      ),
    );
    expect(await repo.page(path)).toHaveLength(1);
  });
  it('waits on this device while there is no connection', async () => {
    const item = made({ title: 'Ideas', body: 'one' });
    await repo.write([change(path, item)]);
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await append(shelf(), item, 'two');
    await append(shelf(), item, 'three');
    online.mockRestore();
    expect(recover<Note>(draftKey(uid, path, item.id))?.payload.body).toBe('one\n\ntwo\n\nthree');
  });
  it('is written on the page while that note is open', async () => {
    const item = made({ title: 'Ideas', body: 'one' });
    const write = vi.fn(() => true);
    const close = opened(path, item.id, write);
    expect(await append(shelf(), item, 'two')).toBeTypeOf('function');
    expect(write).toHaveBeenCalledOnce();
    expect(recover(draftKey(uid, path, item.id))).toBeUndefined();
    close();
  });
});
