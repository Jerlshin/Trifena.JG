import { InMemoryDataStore } from '@adapters/memory/memoryDataStore';
import { draftKey, flushDraft, keepDraft } from '@core/data/drafts';
import { blankDay, copiesOf, type Moods, questionFor } from '@plugins/journal/engine';
import {
  canonOf,
  dailyCursor,
  label,
  overlaps,
  parsePassage,
  portionLabel,
  portions,
  unusual,
} from '@plugins/scripture/engine';
import {
  addDaysLocalDate,
  addMonthsLocalDate,
  daysInMonth,
  localMidnightMillis,
  shiftMonth,
} from '@shared/dates/localDate';
import { describe, expect, it } from 'vitest';
import '@core/plugins/catalog';

describe('canon', () => {
  const total = (size: 66 | 73) =>
    canonOf(size).reduce((sum, b) => sum + b.chapters.reduce((a, c) => a + c, 0), 0);
  it('has both canons with the well-known counts', () => {
    expect(canonOf(66)).toHaveLength(66);
    expect(canonOf(73)).toHaveLength(73);
    expect(canonOf(66).reduce((n, b) => n + b.chapters.length, 0)).toBe(1189);
    expect(total(66)).toBe(31_102);
    const psalms = canonOf(73).find((b) => b.id === 'PSA');
    expect(psalms?.chapters).toHaveLength(150);
    expect(psalms?.chapters[118]).toBe(176);
    expect(canonOf(73).find((b) => b.id === 'DAN')?.chapters).toHaveLength(14);
    expect(canonOf(66).find((b) => b.id === 'DAN')?.chapters).toHaveLength(12);
  });
  it.each([
    ['John 3:16', 'John 3:16'],
    ['1 cor 13:4-7', '1 Corinthians 13:4–7'],
    ['1cor13', '1 Corinthians 13'],
    ['ps 23', 'Psalms 23'],
    ['Gen 1:1-2:3', 'Genesis 1:1–2:3'],
    ['Sir. 2:1–6', 'Sirach 2:1–6'],
    ['song of songs 8:6', 'Song of Songs 8:6'],
    ['Romans 8, 28', 'Romans 8:28'],
    ['Mt 5-7', 'Matthew 5–7'],
    ['wis 3:1', 'Wisdom 3:1'],
  ])('reads %s', (typed, expected) => {
    const passage = parsePassage(typed);
    expect(passage && label(passage)).toBe(expected);
  });
  it.each(['', 'John', 'Nowhere 3:4', 'John 0:1', 'John 5:9-3', 'j 3:16', '3:16'])(
    'does not guess at "%s"',
    (typed) => expect(parsePassage(typed)).toBeNull(),
  );
  it('hints about unusual numbers without refusing them', () => {
    const verse = parsePassage('John 3:99');
    expect(verse && unusual(verse, 73)).toContain('usually has 36 verses');
    const book = parsePassage('Tobit 1:1');
    expect(book && unusual(book, 66)).toContain('73-book');
    const fine = parsePassage('Ps 119:176');
    expect(fine && unusual(fine, 66)).toBe('');
  });
  it('knows when two passages touch', () => {
    const at = (text: string) => {
      const passage = parsePassage(text);
      if (!passage) throw Error(text);
      return passage;
    };
    expect(overlaps(at('John 3:16-18'), at('John 3:18'))).toBe(true);
    expect(overlaps(at('John 3'), at('John 3:18'))).toBe(true);
    expect(overlaps(at('John 3:16'), at('John 3:17'))).toBe(false);
    expect(overlaps(at('John 3:16'), at('Luke 3:16'))).toBe(false);
  });
  it('spreads a plan evenly, in order, without losing or repeating a chapter', () => {
    const books = canonOf(73).map((b) => b.id);
    for (const days of [1, 30, 90, 365, 1200]) {
      const parts = portions({ books, days, canon: 73 });
      expect(parts).toHaveLength(days);
      expect(parts.every((p) => p.length > 0)).toBe(true);
      expect(parts.flat()).toHaveLength(canonOf(73).reduce((n, b) => n + b.chapters.length, 0));
    }
    const month = portions({ books: ['PRO'], days: 31, canon: 66 });
    expect(month.map(portionLabel)[30]).toBe('Proverbs 31');
    const year = portions({ books, days: 365, canon: 73 }).map((p) =>
      p.reduce((n, c) => n + c.verses, 0),
    );
    const average = year.reduce((a, b) => a + b, 0) / year.length;
    expect(Math.max(...year)).toBeLessThan(average * 2.5);
  });
  it('picks one steady starting point per person and day, spread over the whole collection', () => {
    expect(dailyCursor('a', '2026-12-30')).toBe(dailyCursor('a', '2026-12-30'));
    expect(dailyCursor('a', '2026-12-30')).toMatch(/^[0-9a-f]{8}$/);
    const first = new Set(
      Array.from({ length: 365 }, (_, i) => dailyCursor('a', addDaysLocalDate('2026-01-01', i))[0]),
    );
    expect(first.size).toBe(16);
  });
});
describe('calendar helpers', () => {
  it('handles short months, leap years and year ends', () => {
    expect(daysInMonth('2028-02')).toBe(29);
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -13)).toBe('2024-12');
    expect(addMonthsLocalDate('2026-12-31', 2)).toBe('2027-02-28');
    expect(addMonthsLocalDate('2027-02-28', 1, 31)).toBe('2027-03-31');
  });
  it('opens a capsule at local midnight, also around clock changes', () => {
    expect(localMidnightMillis('2026-12-30', 'Asia/Jakarta')).toBe(Date.UTC(2026, 11, 29, 17));
    expect(localMidnightMillis('2026-03-29', 'Europe/Berlin')).toBe(Date.UTC(2026, 2, 28, 23));
    expect(localMidnightMillis('2026-03-30', 'Europe/Berlin')).toBe(Date.UTC(2026, 2, 29, 22));
    expect(localMidnightMillis('2026-07-01', 'America/New_York')).toBe(Date.UTC(2026, 6, 1, 4));
  });
});
describe('journal', () => {
  it('asks a circle the same question all day and a different one tomorrow', () => {
    const asked = Array.from({ length: 50 }, (_, i) =>
      questionFor('circles/home', addDaysLocalDate('2026-12-01', i)),
    );
    expect(new Set(asked).size).toBe(50);
    expect(asked[0]).toBe(questionFor('circles/home', '2026-12-01'));
  });
  it('keeps the month index in step with every saved page, and out of conflict copies', async () => {
    const { documents } = new InMemoryDataStore({ persistToBrowserStorage: false });
    const path = 'users/a/modules/journal/items';
    const page = blankDay('a', '2026-12-30');
    const key = draftKey('a', path, page.id);
    keepDraft(key, { ...page, payload: { ...page.payload, mood: 4, energy: 2 } });
    const saved = await flushDraft<typeof page.payload>(documents, key, 'a');
    expect(saved?.revision).toBe(1);
    const index = () => documents.read<Moods>('users/a/journalRollups/2026-12');
    expect((await index())?.marks).toEqual({ '2026-12-30': { mood: 4, energy: 2 } });
    // Another device writes the same day without having seen this page. Both moods are kept.
    keepDraft(key, { ...page, payload: { ...page.payload, mood: 1, body: 'Mine' } });
    const joined = await flushDraft<typeof page.payload>(documents, key, 'a');
    expect(joined?.payload.moments?.map((m) => m.mood)).toEqual([4, 1]);
    // By hand: (4 + 1) / 2 = 2.5, rounded up. The range says what the average hides.
    expect((await index())?.marks['2026-12-30']).toMatchObject({ mood: 3, lo: 1, hi: 4 });
    // A third one has another text. The page goes on, and the text it cannot take is a copy.
    keepDraft(key, { ...page, payload: { ...page.payload, body: 'Another text' } });
    await flushDraft(documents, key, 'a');
    const copies = (await documents.page<typeof page>(path)).filter((p) => p.payload.conflictOf);
    expect(copies.map((c) => [c.payload.conflictOf, c.payload.body])).toEqual([
      ['2026-12-30', 'Mine'],
    ]);
    const mark = (await index())?.marks['2026-12-30'];
    expect([mark?.mood, copiesOf(mark)]).toEqual([3, [copies[0]?.id]]);
  });
});
