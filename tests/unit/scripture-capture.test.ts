import { MemoryDocuments } from '@adapters/memory/documents';
import type { Item } from '@core/data/item';
import { LocalDocuments } from '@core/data/local';
import { entriesOfLog, type Log } from '@core/data/logs';
import type { CaptureContext, SearchableItem, SpaceContext } from '@core/plugins/types';
import { commit, match } from '@plugins/scripture/capture';
import type { Entry } from '@plugins/scripture/engine';
import { scripture } from '@plugins/scripture/manifest';
import { assertLocalDate as day } from '@shared/dates/localDate';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// A Wednesday.
const today = day('2026-05-20');
const person = (id: string, title: string): SearchableItem => ({
  id,
  pluginId: 'people',
  title,
  entityType: 'items',
  tags: [],
  routePath: '/p/people',
  updatedAt: '',
});
const index = [
  person('anna', 'Anna'),
  person('ben1', 'Ben Holt'),
  person('ben2', 'Ben Reed'),
  person('cleo', 'Cleo Park'),
];
const ctx: CaptureContext = {
  today,
  timezone: 'Europe/Berlin',
  currency: 'EUR',
  spaceType: 'personal',
  weekStart: 'monday',
  index,
};
const without = (key: string): CaptureContext => ({
  ...ctx,
  settings: { features: { [key]: false } },
});
const chips = (raw: string, given = ctx) => match(raw, given)?.previewChips.map((c) => c.label);

describe('a reference at the start of the line', () => {
  it.each(
    `Rom 8:28=Romans 8:28|Romans 8:28=Romans 8:28|romans 8:28-30=Romans 8:28–30|Rom. 8,28=Romans 8:28
    Ps 23=Psalms 23|Psalm 23=Psalms 23|Psalms 119:105=Psalms 119:105|psalm 121=Psalms 121
    1 Cor 13:4-7=1 Corinthians 13:4–7|1Cor 13=1 Corinthians 13|2 Cor 5:17=2 Corinthians 5:17|1 Cor 13:4–7=1 Corinthians 13:4–7
    Gen 1:1=Genesis 1:1|Genesis 1:1-2:3=Genesis 1:1–2:3|Exodus 20=Exodus 20|Lev 19:18=Leviticus 19:18
    Deut 6:4-9=Deuteronomy 6:4–9|Joshua 1:9=Joshua 1:9|Judges 6=Judges 6|Ruth 1:16=Ruth 1:16
    1 Sam 3=1 Samuel 3|2 Sam 7:12=2 Samuel 7:12|1 Kings 19:12=1 Kings 19:12|2 Kings 5=2 Kings 5
    Ezra 3=Ezra 3|Neh 8:10=Nehemiah 8:10|Tobit 4=Tobit 4|Tob 12:8=Tobit 12:8
    Judith 9=Judith 9|Esther 4:14=Esther 4:14|1 Macc 2=1 Maccabees 2|2 Macc 7:28=2 Maccabees 7:28
    Job 19:25=Job 19:25|Prov 3:5-6=Proverbs 3:5–6|Proverbs 31=Proverbs 31|Wisdom 3=Wisdom 3
    Sir 2:1-6=Sirach 2:1–6|Sirach 2=Sirach 2|Isa 43:1=Isaiah 43:1|Isaiah 40=Isaiah 40
    Jer 29:11=Jeremiah 29:11|Lam 3:22-23=Lamentations 3:22–23|Baruch 3=Baruch 3|Ezek 36:26=Ezekiel 36:26
    Dan 3=Daniel 3|Hosea 6=Hosea 6|Jonah 2=Jonah 2|Micah 6:8=Micah 6:8
    Zeph 3:17=Zephaniah 3:17|Mt 5:3-12=Matthew 5:3–12|Matt 5=Matthew 5|Mk 4=Mark 4
    Mark 4:35-41=Mark 4:35–41|Lk 15=Luke 15|Luke 15:11-32=Luke 15:11–32|Jn 3:16=John 3:16|John 14:30=John 14:30
    John 3:16=John 3:16|Acts 2:42=Acts 2:42|Eph 2:8=Ephesians 2:8|Phil 4:6-7=Philippians 4:6–7
    Heb 11:1=Hebrews 11:1|James 1:5=James 1:5|1 Pet 5:7=1 Peter 5:7|1 John 4:8=1 John 4:8
    Jude 5=Jude 5|Rev 21:4=Revelation 21:4|Song of Songs 2:4=Song of Songs 2:4|Philemon 6=Philemon 6`
      .split(/[|\n]/)
      .map((pair) => pair.trim().split('=') as [string, string]),
  )('%s is %s', (typed, name) => {
    const found = match(typed, ctx);
    expect(found).toMatchObject({ actionId: 'keep-verse', previewTitle: `Keep ${name}` });
    expect(chips(typed)).toEqual(['Scripture', 'Reference only']);
  });
  it('takes the words after it, and tags', () => {
    expect(match('John 3:16 words from my own book', ctx)?.parsedPayload).toMatchObject({
      action: 'verse',
      text: 'words from my own book',
      tags: [],
    });
    expect(match('Rom 8:28 – as my book has it #hope', ctx)?.parsedPayload).toMatchObject({
      text: 'as my book has it',
      tags: ['hope'],
    });
    expect(chips('Rom 8:28 as my book has it #hope')).toEqual([
      'Scripture',
      'With your words',
      '#hope',
    ]);
    expect(chips('Ps 23 #rest')).toEqual(['Scripture', 'Reference only', '#rest']);
  });
});

describe('what is not a reference', () => {
  it.each([
    'Dentist 14:30',
    'dentist 14:30 friday',
    'John 14:30 dentist',
    'Mark 10:30 am',
    'Mark 10:30 call',
    'mark 4 eggs',
    'James 3:15 pm',
    'James 3:15 tomorrow',
    'Ruth 4:15 coffee friday',
    'Dan 7:30 squash',
    'Phil 4:15 lunch',
    'Job 9:00 interview',
    'job 5 applications',
    'Acts 5 tickets',
    'numbers 5 and 6',
    'is 5:20 ok',
    'am 5:15 train',
    'bar 7:30 with Tim',
    'mic 2:10 test',
    'song 3:45',
    'sir 2 coffees',
    'Bread 3.50',
    'coffee 4.50',
    'Run 5k 28:30',
    '+20',
    'Psalm 200',
    'John 44:3',
    'Rom 8:99',
    'Jude 40',
    'Movie 20:15',
    'Train 9:41 platform 3',
    'est 5:10 arrival',
    'gal 3:20',
    'Ps 23 tomorrow',
    'Luke 3 birthday presents',
    'habit read 10 minutes',
    'Read 20 pages',
    'read Dune tonight',
    'read Mark tomorrow',
    'read Mark 4 tomorrow',
    'read Mark 4 with Anna',
    'pray',
    'pray for',
    'pray 10 min',
    'pray for 10 minutes',
    'pray for Anna tomorrow',
    'pray for Anna 18:00',
    'prayer meeting friday 19:00',
    'prayer group',
    'answered prayer',
    '',
  ])('%s', (raw) => {
    expect(match(raw, ctx)).toBeNull();
  });
});

describe('a prayer and a reading', () => {
  it('names the person a prayer is for, when there is only one', () => {
    expect(match('pray for Anna', ctx)).toMatchObject({
      actionId: 'keep-prayer',
      previewTitle: 'For Anna',
      parsedPayload: { person: { id: 'anna' } },
    });
    expect(match('pray for cleo', ctx)?.parsedPayload).toMatchObject({ person: { id: 'cleo' } });
    expect(match('pray for Ben', ctx)?.parsedPayload).not.toHaveProperty('person');
    expect(chips('pray for Anna')).toEqual(['Scripture', 'Prayer', 'About Anna']);
    expect(match('Prayer: a calm heart', ctx)?.previewTitle).toBe('For a calm heart');
  });
  it('reads the rhythm of a prayer', () => {
    expect(match('pray for Anna every friday', ctx)?.parsedPayload).toMatchObject({
      title: 'For Anna',
      every: { n: 1, unit: 'week', days: [4] },
    });
    expect(chips('pray for Anna every friday')?.[2]).toMatch(/Friday.*22 May/);
  });
  it('notes a reading today or on a day before', () => {
    expect(match('read Mark 4', ctx)?.parsedPayload).toMatchObject({ action: 'read', day: today });
    expect(match('read Mark 4-5 yesterday', ctx)).toMatchObject({
      previewTitle: 'Read Mark 4–5',
      parsedPayload: { day: '2026-05-19' },
    });
  });
  it('is silent about a part that is switched off', () => {
    expect(match('pray for Anna', without('prayers'))).toBeNull();
    expect(match('read Mark 4', without('record'))).toBeNull();
    expect(match('Rom 8:28', without('memory'))).not.toBeNull();
  });
});

describe('what is stored', () => {
  let repo: LocalDocuments;
  let server: MemoryDocuments;
  const manifest = scripture({ id: 'scripture', routes: [], dashboardWidgets: [] } as never);
  const space = (more: Partial<SpaceContext> = {}): SpaceContext => ({
    repo,
    spaceType: 'personal',
    spaceId: 'me',
    viewerUid: 'me',
    effectiveScope: 'full_edit',
    readOnly: false,
    timezone: 'Europe/Berlin',
    currency: 'EUR',
    manifest,
    index,
    ...more,
  });
  const run = async (raw: string, more: Partial<SpaceContext> = {}) =>
    commit(space(more), match(raw, ctx)?.parsedPayload ?? {});
  const items = (root = 'users/me') =>
    repo.page<Item<Entry>>(`${root}/modules/scripture/items`, { deletedAt: null });
  const marks = async () =>
    Object.entries(entriesOfLog(await repo.page<Log<object>>('users/me/modules/scripture/logs')));
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-05-20T08:00:00Z'));
    localStorage.clear();
    server = new MemoryDocuments();
    repo = new LocalDocuments('me', Promise.resolve(server), { status() {}, refused: vi.fn() });
  });
  afterEach(() => {
    repo.close(false);
    vi.useRealTimers();
  });
  it('keeps a verse with the words and the usual translation, and takes it back', async () => {
    const result = await run('Rom 8:28 as my book has it #hope', {
      settings: { translation: 'My own' },
    });
    expect(result).toMatchObject({ ok: true, label: 'Romans 8:28, with your words' });
    const [kept] = await items();
    expect(kept?.payload).toMatchObject({
      kind: 'verse',
      book: 'ROM',
      translation: 'My own',
      text: 'as my book has it',
      tags: ['hope'],
      activity: { [today]: 1 },
    });
    expect(kept?.payload).not.toHaveProperty('learn');
    expect(manifest.payloadSchema?.safeParse(kept?.payload).success).toBe(true);
    if (result.ok) result.undo?.();
    expect(await items()).toHaveLength(0);
  });
  it('keeps a prayer with its rhythm and the person', async () => {
    await run('pray for Anna every friday');
    const [kept] = await items();
    expect(kept?.payload).toMatchObject({
      kind: 'prayer',
      title: 'For Anna',
      since: '2026-05-22',
      soon: '2026-05-22',
      person: { targetPlugin: 'people', targetId: 'anna', label: 'Anna' },
    });
    expect(manifest.payloadSchema?.safeParse(kept?.payload).success).toBe(true);
  });
  it('puts a reading into the log and nowhere else', async () => {
    const result = await run('read Mark 4 yesterday');
    expect(result).toMatchObject({ ok: true, label: 'Read Mark 4' });
    expect(await items()).toHaveLength(0);
    expect(await marks()).toEqual([
      [expect.stringMatching(/^r_me_/), expect.objectContaining({ from: 'mrk.4', by: 'me' })],
    ]);
    if (result.ok) result.undo?.();
    expect(await marks()).toEqual([]);
  });
  it('keeps nothing where someone may only look', async () => {
    const look = { readOnly: true, effectiveScope: 'view_only' as const };
    for (const raw of ['read Mark 4', 'Rom 8:28', 'pray for Anna'])
      expect(await run(raw, look)).toMatchObject({ ok: false });
    expect(await items()).toHaveLength(0);
    expect(await marks()).toEqual([]);
  });
});
