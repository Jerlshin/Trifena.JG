import {
  complete,
  enter,
  indent,
  insert,
  insertBlock,
  line,
  link,
  outdent,
  paste,
  tick,
  toggleLine,
  type Written,
  wrap,
} from '@core/writing/commands';
import { change } from '@core/writing/field';
import { findPieces, findRecords, pieces, triggerAt } from '@core/writing/suggest';
import { describe, expect, it } from 'vitest';

/** A text with its cursor or selection drawn in: `a|b` or `a‹b›c`. */
function at(drawn: string): Written {
  const start = drawn.search(/[|‹]/);
  const text = drawn.replace(/[|‹›]/g, '');
  const close = drawn.indexOf('›');
  return { text, start, end: close < 0 ? start : close - 1 };
}
function show({ text, start, end }: Written) {
  return start === end
    ? `${text.slice(0, start)}|${text.slice(start)}`
    : `${text.slice(0, start)}‹${text.slice(start, end)}›${text.slice(end)}`;
}
const after = (drawn: string, command: (s: Written) => Written) => show(command(at(drawn)));
const untouched = (drawn: string, command: (s: Written) => Written) => {
  const s = at(drawn);
  expect(command(s)).toBe(s);
};

describe('bold, italic, code and highlight', () => {
  it.each([
    ['say ‹this› now', 'say **‹this›** now'],
    ['say **‹this›** now', 'say ‹this› now'],
    ['say ‹**this**› now', 'say ‹this› now'],
    ['say **this ‹whole› thing** now', 'say this ‹whole› thing now'],
    ['‹ this › now', ' **‹this›**  now'],
    ['‹**this›** now', '‹this› now'],
    ['**‹one** two›', '**‹one two›**'],
    ['‹one **two› three**', '**‹one two three›**'],
    ['***‹one*** two›', '**‹*one* two›**'],
    ['th|is', '**th|is**'],
    ['**th|is**', 'th|is'],
    ['a | b', 'a **|** b'],
    ['a **|** b', 'a | b'],
    ['a **word|**', 'a **word**|'],
    ['*‹both›*', '***‹both›***'],
    ['***‹both›***', '*‹both›*'],
    ['‹one **two** three›', '**‹one two three›**'],
  ])('bold: %s', (before, expected) => {
    expect(after(before, (s) => wrap(s, '**'))).toBe(expected);
  });
  it.each([
    ['‹this›', '*‹this›*'],
    ['*‹this›*', '‹this›'],
    ['**‹this›**', '***‹this›***'],
    ['***‹this›***', '**‹this›**'],
    ['‹***this***›', '‹**this**›'],
    ['‹**this**›', '*‹**this**›*'],
    ['‹a **b** c›', '*‹a **b** c›*'],
    ['**‹one**\n**two›**', '***‹one***\n***two›***'],
  ])('italic: %s', (before, expected) => {
    expect(after(before, (s) => wrap(s, '*'))).toBe(expected);
  });
  it('marks each line for itself and leaves list markers outside', () => {
    expect(after('‹- one\n\n- [ ] two\n## three›', (s) => wrap(s, '**'))).toBe(
      '- **‹one**\n\n- [ ] **two**\n## **three›**',
    );
    expect(after('- **‹one**\n- **two›**', (s) => wrap(s, '**'))).toBe('- ‹one\n- two›');
    expect(after('‹**one**\ntwo›', (s) => wrap(s, '**'))).toBe('‹**one**\n**two›**');
  });
  it('knows code and highlight, and gives up on empty selections', () => {
    expect(after('‹x›', (s) => wrap(s, '`'))).toBe('`‹x›`');
    expect(after('==‹x›==', (s) => wrap(s, '=='))).toBe('‹x›');
    untouched('a‹  \n ›b', (s) => wrap(s, '**'));
  });
  it('takes back what it did, for every mark and place', () => {
    for (const mark of ['**', '*', '`', '==', '~~'] as const)
      for (const drawn of ['‹word›', 'a ‹few words› here', '- ‹item›', '‹one\ntwo›', 'é‹ñ›ü']) {
        const once = wrap(at(drawn), mark);
        expect(show(wrap(once, mark))).toBe(drawn);
      }
  });
});

describe('Enter', () => {
  it.each([
    ['- one|', '- one\n- |'],
    ['* one|', '* one\n* |'],
    ['- [x] done|', '- [x] done\n- [ ] |'],
    ['9. nine|', '9. nine\n10. |'],
    ['1) one|', '1) one\n2) |'],
    ['  - deep|', '  - deep\n  - |'],
    ['- one| two', '- one\n- |two'],
    ['- |one', '- \n- |one'],
    ['- o‹n›e', '- o\n- |e'],
  ])('continues %s', (before, expected) => {
    expect(after(before, enter)).toBe(expected);
  });
  it.each([
    ['- one\n- |', '- one\n|'],
    ['- [ ] |', '|'],
    ['1. one\n2. |\nafter', '1. one\n|\nafter'],
    ['- one\n  - two\n  - |', '- one\n  - two\n- |'],
    ['1. one\n   - two\n   - |\n2. three', '1. one\n   - two\n2. |\n3. three'],
  ])('leaves at an empty item: %s', (before, expected) => {
    expect(after(before, enter)).toBe(expected);
  });
  it('counts on, unless someone numbers their own way', () => {
    expect(after('1. a|\n2. b\n3. c', enter)).toBe('1. a\n2. |\n3. b\n4. c');
    expect(after('1. a|\n1. b\n1. c', enter)).toBe('1. a\n2. |\n1. b\n1. c');
    expect(after('9. a|\n10. b', enter)).toBe('9. a\n10. |\n11. b');
  });
  it('is only Enter everywhere else', () => {
    for (const drawn of ['words|', '|- one', '-| one', '2026. A year|', '```\n- code|\n```', '|'])
      untouched(drawn, enter);
  });
});

describe('Tab inside a list', () => {
  it('goes one level deeper, as far as there is something to hang under', () => {
    expect(after('- a\n- b|', indent)).toBe('- a\n  - b|');
    untouched('- a\n  - b|', indent);
    untouched('- a|\n- b', indent);
    untouched('words|', indent);
    untouched('```\n- a\n- b|\n```', indent);
  });
  it('takes everything under an item along', () => {
    expect(after('- a\n- b|\n  - c\n- d', indent)).toBe('- a\n  - b|\n    - c\n- d');
    expect(after('- a\n  - b|\n    - c', outdent)).toBe('- a\n- b|\n  - c');
  });
  it('moves a selection and numbers it again', () => {
    expect(after('1. a\n2. ‹b\n3. c›\n4. d', indent)).toBe('1. a\n   1. ‹b\n   2. c›\n2. d');
    expect(after('1. a\n   1. ‹b\n   2. c›\n2. d', outdent)).toBe('1. a\n2. ‹b\n3. c›\n4. d');
  });
  it('joins the level that is already there', () => {
    expect(after('- a\n    - b\n- c|', indent)).toBe('- a\n    - b\n    - c|');
    expect(after('- a\n\t- b|', outdent)).toBe('- a\n- b|');
  });
  it('has nowhere to go from the outermost level, so Tab moves on', () => {
    untouched('- a|', outdent);
    untouched('words|', outdent);
  });
});

describe('links', () => {
  it('wraps words and waits for the address', () => {
    expect(after('see ‹this›', link)).toBe('see [this](‹https://›)');
    expect(after('see |', link)).toBe('see [|](https://)');
    expect(after('‹https://a.example›', link)).toBe('[|](https://a.example)');
    expect(after('see [th‹i›s](https://a.example)', link)).toBe('see [this](‹https://a.example›)');
  });
  it('makes a link of an address pasted over words', () => {
    const over = (drawn: string, clip: string) => after(drawn, (s) => paste(s, clip));
    expect(over('see ‹this›', ' https://a.example/x \n')).toBe('see [this](https://a.example/x)|');
    expect(over('‹this ›one', 'https://a.example')).toBe('[this](https://a.example)| one');
    expect(over('‹this›', 'mailto:me@a.example')).toBe('[this](mailto:me@a.example)|');
  });
  it.each([
    ['this|', 'https://a.example'],
    ['‹this›', 'javascript:alert(1)'],
    ['‹this›', 'http://a.example'],
    ['‹this›', 'two words'],
    ['‹https://b.example›', 'https://a.example'],
    ['‹one\ntwo›', 'https://a.example'],
    ['`‹[[Plan]]›`', 'https://a.example'],
    ['[‹this›](https://b.example)', 'https://a.example'],
  ])('pastes as usual: %s with %s', (drawn, clip) => untouched(drawn, (s) => paste(s, clip)));
});

describe('lines and pieces', () => {
  it('switches a line between kinds and back', () => {
    expect(after('wo|rds', (s) => line(s, 'heading'))).toBe('## wo|rds');
    expect(after('## wo|rds', (s) => line(s, 'heading'))).toBe('wo|rds');
    expect(after('- wo|rds', (s) => line(s, 'check'))).toBe('- [ ] wo|rds');
    expect(after('  - [x] wo|rds', (s) => line(s, 'bullet'))).toBe('  - wo|rds');
    expect(after('‹a\n\nb›', (s) => line(s, 'number'))).toBe('1. ‹a\n\n2. b›');
    expect(after('|', (s) => line(s, 'quote'))).toBe('> |');
  });
  it('ticks by line, also deep in a list', () => {
    const list = '- [ ] a\n  - [x] b\n1. [ ] c\nwords [ ]';
    expect(toggleLine(list, 0)).toContain('- [x] a');
    expect(toggleLine(list, 1)).toContain('  - [ ] b');
    expect(toggleLine(list, 2)).toContain('1. [x] c');
    expect(toggleLine(list, 3)).toBe(list);
    expect(toggleLine(list, 9)).toBe(list);
    expect(after('- [ ] ‹a\n- [ ] b›', tick)).toBe('- [x] ‹a\n- [x] b›');
  });
  it('gives a block lines of its own', () => {
    expect(after('one| two', (s) => insertBlock(s, '---'))).toBe('one\n---|\n two');
    expect(after('a\n|', (s) => insertBlock(s, '```\n\n```', 4))).toBe('a\n```\n|\n```');
    expect(after('a‹b›c', (s) => insert(s, 'xy', 1))).toBe('ax|yc');
    expect(after('see [[Pl|]]', (s) => complete(s, 4, 'Plan'))).toBe('see [[Plan]]|');
  });
});

describe('what the lists offer', () => {
  const trigger = (drawn: string) => {
    const s = at(drawn);
    const found = triggerAt(s.text, s.start);
    return found && [found.kind, found.from, found.query];
  };
  it('opens for a slash after a space or at the start of a line', () => {
    expect(trigger('/|')).toEqual(['block', 0, '']);
    expect(trigger('some words /he|')).toEqual(['block', 11, 'he']);
    expect(trigger('a\n/numbered li|')).toEqual(['block', 2, 'numbered li']);
    for (const no of ['and/or|', '1/2|', 'https://|', '/ |', '```\n/he|'])
      expect(trigger(no)).toBeUndefined();
  });
  it('opens for two brackets until they close or get other words', () => {
    expect(trigger('see [[Pl|')).toEqual(['link', 4, 'Pl']);
    expect(trigger('[[A]] and [[|')).toEqual(['link', 10, '']);
    for (const no of ['[[Plan]]|', '[[Plan|my|', '[Pl|'])
      expect(triggerAt(no.slice(0, -1), no.length - 1)).toBeUndefined();
  });
  it('finds blocks by name and other words, and records best first', () => {
    expect(findPieces(pieces, 'todo').map((p) => p.id)).toEqual(['check']);
    expect(findPieces(pieces, 'c')[0]?.id).toBe('check');
    expect(findPieces(pieces, 'shrug')).toEqual([]);
    const record = (title: string, updatedAt = '') => ({
      id: title,
      title,
      updatedAt,
      pluginId: 'notes',
      entityType: 'items',
      tags: [],
      routePath: '',
    });
    const index = ['Replant', 'The plan', 'Planning', 'Plan', 'Else'].map((t) => record(t));
    expect(findRecords(index, 'plan').map((i) => i.title)).toEqual([
      'Plan',
      'Planning',
      'The plan',
      'Replant',
    ]);
    expect(findRecords(index, 'plan', 'Plan')[0]?.title).toBe('Planning');
  });
  it('replaces only what changed and never half an emoji', () => {
    expect(change('one two three', 'one 2 three')).toEqual({ from: 4, to: 7, put: '2' });
    expect(change('aa', 'aaa')).toEqual({ from: 2, to: 2, put: 'a' });
    expect(change('a😀b', 'a😁b')).toEqual({ from: 1, to: 3, put: '😁' });
  });
});
