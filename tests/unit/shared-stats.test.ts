import { parseCsv, toCsv } from '@shared/csv';
import { apportion, mean, median, quantile, usual } from '@shared/stats';
import { describe, expect, it } from 'vitest';

describe('stats', () => {
  it('finds quantiles between neighbours', () => {
    expect(quantile([1, 2, 3, 4], 0.5)).toBe(2.5);
    expect(quantile([1, 2, 3, 4, 5], 0.25)).toBe(2);
    expect(quantile([7], 0.9)).toBe(7);
    expect(quantile([1, 2], 2)).toBe(2);
    expect(quantile([], 0.5)).toBeNull();
  });

  it('finds the middle without sorting what it was given', () => {
    const values = [5, 1, 10, 3];
    expect(median(values)).toBe(4);
    expect(values).toEqual([5, 1, 10, 3]);
    expect(median([10, 9, 100])).toBe(10);
    expect(median([])).toBeNull();
  });

  it('describes the usual range', () => {
    expect(usual([420, 480, 450, 500, 390])).toEqual({ low: 420, mid: 450, high: 480, n: 5 });
    expect(usual([4])).toEqual({ low: 4, mid: 4, high: 4, n: 1 });
    expect(usual([4, Number.NaN])?.n).toBe(1);
    expect(usual([])).toBeNull();
    expect(mean([1, 2, 6])).toBe(3);
    expect(mean([])).toBeNull();
  });

  it.each<[number, number[], number[]]>([
    [100, [1, 1, 1], [34, 33, 33]],
    [10, [3, 0, 1], [8, 0, 2]],
    [-100, [1, 1, 1], [-34, -33, -33]],
    [5, [0, 0], [0, 0]],
    [0, [2, 3], [0, 0]],
    [7, [], []],
    [9007199254740991, [1, 1], [4503599627370496, 4503599627370495]],
  ])('shares %d by %j', (total, weights, parts) => {
    expect(apportion(total, weights)).toEqual(parts);
  });

  it('refuses parts of units', () => {
    expect(() => apportion(1.5, [1])).toThrow(RangeError);
    expect(() => apportion(10, [0.5, 0.5])).toThrow(RangeError);
  });
});

describe('CSV', () => {
  it.each<[string, string, string[][]]>([
    [
      'plain rows',
      'a,b\r\n1,2\r\n',
      [
        ['a', 'b'],
        ['1', '2'],
      ],
    ],
    [
      'no line at the end',
      'a,b\n1,2',
      [
        ['a', 'b'],
        ['1', '2'],
      ],
    ],
    [
      'old Mac lines',
      'a,b\r1,2',
      [
        ['a', 'b'],
        ['1', '2'],
      ],
    ],
    [
      'a byte order mark',
      '\uFEFFa,b\n1,2',
      [
        ['a', 'b'],
        ['1', '2'],
      ],
    ],
    [
      'quoted breaks',
      'a,b\n"x\r\ny","p,q"',
      [
        ['a', 'b'],
        ['x\r\ny', 'p,q'],
      ],
    ],
    ['quotes in quotes', '"say ""hi""",b', [['say "hi"', 'b']]],
    ['only quotes', '"""",""', [['"', '']]],
    [
      'empty cells',
      'a,,c\n,,\n1,2,',
      [
        ['a', '', 'c'],
        ['', '', ''],
        ['1', '2', ''],
      ],
    ],
    [
      'blank lines',
      'a,b\n\n1,2\n\n',
      [
        ['a', 'b'],
        ['1', '2'],
      ],
    ],
    [
      'semicolons with decimal commas',
      'Tag;Betrag\n1.2.;12,50\n2.2.;3,00',
      [
        ['Tag', 'Betrag'],
        ['1.2.', '12,50'],
        ['2.2.', '3,00'],
      ],
    ],
    [
      'tabs',
      'a\tb\n1,5\t2',
      [
        ['a', 'b'],
        ['1,5', '2'],
      ],
    ],
    ['a named separator', 'sep=;\na;b', [['a', 'b']]],
    [
      'a heading above the table',
      'My account, 2027\nDay;Text;Sum\n1;x;2,5\n2;y;3,5',
      [['My account, 2027'], ['Day', 'Text', 'Sum'], ['1', 'x', '2,5'], ['2', 'y', '3,5']],
    ],
    [
      'semicolons inside text',
      'a,b\nx;y,1\nz,2',
      [
        ['a', 'b'],
        ['x;y', '1'],
        ['z', '2'],
      ],
    ],
    ['one column', 'a\nb', [['a'], ['b']]],
    ['an open quote', 'a,"b\nc', [['a', 'b\nc']]],
    ['nothing', '', []],
  ])('reads %s', (_, text, rows) => expect(parseCsv(text)).toEqual(rows));

  it('reads what it wrote', () => {
    const rows = [
      ['Café, "au lait"', '12.50'],
      ['two\nlines', ''],
      ['', 'x'],
    ];
    expect(parseCsv(toCsv(['name', 'value'], rows))).toEqual([['name', 'value'], ...rows]);
  });
});
