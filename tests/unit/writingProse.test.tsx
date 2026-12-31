import {
  linkable,
  linked,
  mentions,
  references,
  related,
  renamed,
  resolve,
} from '@core/links/graph';
import type { SearchableItem } from '@core/plugins/types';
import { outline, Prose } from '@core/ui/Prose';
import { compare, join, merge, paragraphs, words } from '@core/writing/diff';
import { inline, measure, parse, safeHref } from '@core/writing/markdown';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const html = (body: string) => render(<Prose body={body} />).container.firstElementChild as Element;

describe('addresses', () => {
  it('opens https and mail without telling where someone came from', () => {
    html(
      'Read [the **guide**](https://a.example/x_(1)) or https://b.example/y. Or [me](mailto:a@b.c)',
    );
    const links = screen.getAllByRole('link');
    expect(links.map((l) => l.getAttribute('href'))).toEqual([
      'https://a.example/x_(1)',
      'https://b.example/y',
      'mailto:a@b.c',
    ]);
    for (const link of links) {
      expect(link).toHaveAttribute('rel', 'noopener noreferrer');
      expect(link).toHaveAttribute('referrerpolicy', 'no-referrer');
      expect(link).toHaveAttribute('target', '_blank');
    }
    expect(links[0]?.querySelector('strong')).toHaveTextContent('guide');
  });
  it.each([
    '[x](javascript:alert(1))',
    '[x](JaVaScRiPt:alert(1))',
    '[x](java\tscript:alert(1))',
    '[x](data:text/html,<script>alert(1)</script>)',
    '[x](http://a.example)',
    '[x](//a.example)',
    '[x](/p/notes)',
    '[x](vbscript:x)',
    '[x](https://)',
    '[x](https://bank.example@evil.example)',
    '[x](mailto:)',
    '<a href="https://a.example" onclick="x()">x</a',
    '<img src=x onerror=alert(1)>',
    '<script>alert(1)</script>',
  ])('leaves %s as words', (body) => {
    const page = html(body);
    expect(
      page.querySelector('img, script, a[onclick], a[href^="java" i], a[href^="data" i]'),
    ).toBe(null);
    if (body.startsWith('[')) expect(page.querySelector('a')).toBe(null);
    if (!body.includes('https://a')) expect(page.textContent).toBe(body);
  });
  it('never fetches a picture, and offers its address instead', () => {
    const page = html('![A lake](https://a.example/lake.png)');
    expect(page.querySelector('img')).toBe(null);
    expect(screen.getByRole('link', { name: 'A lake' })).toBeInTheDocument();
  });
  it('ends a bare address where the sentence goes on', () => {
    const hrefs = (text: string) =>
      inline(text).flatMap((p) => (typeof p === 'object' && p.kind === 'link' ? [p.href] : []));
    expect(hrefs('(see https://a.example/b).')).toEqual(['https://a.example/b']);
    expect(hrefs('https://a.example/b_(c), and')).toEqual(['https://a.example/b_(c)']);
    expect(hrefs('**https://a.example**')).toEqual([]);
    expect(hrefs('xhttps://a.example')).toEqual([]);
    expect(safeHref('https://a.example/"><b')).toBeUndefined();
  });
});

describe('words', () => {
  it('draws marks inside each other and leaves arithmetic alone', () => {
    expect(html('***both*** **a *b* c** ~~old~~ ==new== `**raw**`').innerHTML).toBe(
      '<p><strong><em>both</em></strong> <strong>a <em>b</em> c</strong> <del>old</del> <mark>new</mark> <code>**raw**</code></p>',
    );
    for (const text of ['2 * 3 * 4', 'a == b == c', '** not **', 'a ** b', '**open', '~ a ~'])
      expect(html(text).innerHTML).toBe(`<p>${text}</p>`);
  });
  it('shows other words for a link and hands over the title', () => {
    const open = vi.fn();
    render(
      <Prose
        body="See [[Plan|the plan]] and [[Lost]]"
        onWikiLink={open}
        leads={(t) => t === 'Plan'}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'the plan' }));
    expect(open).toHaveBeenCalledWith('Plan');
    expect(screen.getByRole('button', { name: 'Lost' })).toHaveAttribute('data-missing', 'true');
    expect(screen.getByRole('button', { name: 'the plan' })).not.toHaveAttribute('data-missing');
  });
  it('stays quick on long and hostile text', () => {
    const start = performance.now();
    for (const bit of [
      '**',
      '*a ',
      '==',
      '[',
      '[[',
      '`',
      '](',
      'https://(',
      '~~x',
      '![',
      '| a ',
      '- ',
    ])
      for (const b of parse(bit.repeat(40_000 / bit.length))) if ('text' in b) inline(b.text);
    expect(performance.now() - start).toBeLessThan(1500);
  });
});

describe('blocks', () => {
  it('nests lists of both kinds and keeps the numbers someone wrote', () => {
    const page = html('- a\n  - b\n    1. c\n    2. d\n  - e\n- f\n\n3. x\n4. y\n9. z');
    const [first, second] = page.querySelectorAll(':scope > ul, :scope > ol');
    expect(first?.outerHTML).toBe(
      '<ul><li>a<ul><li>b<ol><li>c</li><li>d</li></ol></li><li>e</li></ul></li><li>f</li></ul>',
    );
    expect(second?.outerHTML).toBe('<ol start="3"><li>x</li><li>y</li><li value="9">z</li></ol>');
  });
  it('ticks a nested checklist by its line in the source', () => {
    const [toggle, task] = [vi.fn(), vi.fn()];
    render(
      <Prose
        body={'# Day\n\n- [ ] pack\n  - [x] **socks**\n- [ ] (maybe)\n- [ ] '}
        toggle={toggle}
        onLine={task}
      />,
    );
    const boxes = screen.getAllByRole('checkbox');
    expect(boxes.map((b) => (b as HTMLInputElement).checked)).toEqual([false, true, false, false]);
    fireEvent.click(screen.getByRole('checkbox', { name: 'socks' }));
    expect(toggle).toHaveBeenCalledWith(3);
    fireEvent.click(screen.getByRole('button', { name: 'Make a task: socks' }));
    expect(task).toHaveBeenCalledWith(3, 'socks');
    expect(screen.getAllByRole('button')).toHaveLength(3);
  });
  it('draws a table with its alignment, bars in links and code, and short rows', () => {
    html('| Who | [[Plan|n]] |\n| :-- | --: |\n| a \\| b | `x|y` |\n| only |\nafter');
    const table = screen.getByRole('table');
    const cell = (name: string) => within(table).getByRole('cell', { name });
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((h) => h.textContent),
    ).toEqual(['Who', 'n']);
    expect(cell('a | b')).toHaveAttribute('data-align', 'left');
    expect(cell('x|y')).toHaveAttribute('data-align', 'right');
    expect(within(table).getAllByRole('row')).toHaveLength(3);
    expect(screen.getByText('after').tagName).toBe('P');
  });
  it('keeps what was drawn before', () => {
    const page = html(
      '# One\n## Two\n### Three\n---\n> said\n```\n- code\n```\nplain\n\n| not a table |',
    );
    expect([...page.children].map((c) => c.tagName)).toEqual([
      'H2',
      'H2',
      'H3',
      'HR',
      'BLOCKQUOTE',
      'PRE',
      'P',
      'P',
      'P',
    ]);
    expect(page.querySelector('pre')).toHaveTextContent('- code');
  });
  it('lists headings with their lines, without marks and not from code', () => {
    expect(outline('# A **b**\n```\n# no\n```\n### [[C|see]]\n## ')).toEqual([
      { level: 1, text: 'A b', line: 0 },
      { level: 3, text: 'see', line: 4 },
    ]);
  });
  it('shortens to the first lines for a card, with nothing to press', () => {
    const page = render(
      <Prose brief body={'## T\n\n- a\n  1. b\n[x](https://a.example)\n---\nc\nd\ne'} />,
    ).container;
    expect(page.querySelector('a, h2, ul')).toBe(null);
    expect(page.firstElementChild?.children).toHaveLength(6);
    expect(page).toHaveTextContent('T• a1. bxc');
  });
  it('counts words in every script', () => {
    expect(measure('')).toEqual({ words: 0, minutes: 0 });
    expect(measure('One two, three.')).toEqual({ words: 3, minutes: 1 });
    expect(measure('今日は天気がいい').words).toBeGreaterThan(1);
  });
});

const item = (id: string, title: string, links?: SearchableItem['links'], pluginId = 'notes') =>
  ({
    id,
    title,
    links,
    pluginId,
    entityType: 'items',
    tags: [],
    routePath: '',
    updatedAt: '',
  }) satisfies SearchableItem;
const to = (id: string, label: string) => ({ targetPlugin: 'notes', targetId: id, label });

describe('links that survive', () => {
  const index = [
    item('w', 'Planning the wedding'),
    item('p', ' plan '),
    item('t', 'Walk', undefined, 'tasks'),
  ];
  it('opens the exact title only', () => {
    expect(resolve('Plan', [], index)?.id).toBe('p');
    expect(resolve('PLAN |words', [], index)?.id).toBe('p');
    expect(resolve('Plann', [], index)).toBeUndefined();
    expect(references('[[Plan]] [[Planning]]', [index[0] as SearchableItem])).toEqual([]);
  });
  it('follows the stored address after a rename, also when another takes the old title', () => {
    const links = [to('w', 'Plan')];
    expect(resolve('Plan', links, index)?.id).toBe('w');
    expect(resolve('Plan', [to('gone', 'Plan')], index)?.id).toBe('p');
    expect(references('[[plan|it]]', index, links)).toEqual(links);
    // A module that is off for now keeps its links.
    expect(references('[[Old]]', [], [to('o', 'Old')])).toEqual([to('o', 'Old')]);
  });
  it('knows the picked one of two records with the same title', () => {
    const twins = [item('a', 'Tea'), item('b', 'Tea', undefined, 'home')];
    const links = linked([], twins[1] as SearchableItem, undefined, 'users/me');
    expect(resolve('Tea', links, twins)?.id).toBe('b');
    expect(references('[[Tea]]', twins, links, 'users/me')[0]).toMatchObject({
      targetId: 'b',
      uri: 'trifena://users/me/home/items/b',
      snippet: '[[Tea]]',
    });
  });
  it('writes titles that could not stand between brackets', () => {
    const odd = item('x', 'A [b] | c');
    expect(linkable(odd.title)).toBe('A b c');
    expect(resolve('A b c', [], [odd])?.id).toBe('x');
    expect(references('[[A b c]]', [odd])[0]).toEqual(to('x', 'A b c'));
  });
  it('updates the words after a rename and leaves the rest', () => {
    expect(renamed('[[Plan]] [[plan |my plan]] [[Planning]] Plan', 'Plan', 'Trip $& 1')).toBe(
      '[[Trip $& 1]] [[Trip $& 1|my plan]] [[Planning]] Plan',
    );
    expect(renamed('[[Plan]]', 'Plan', '  ')).toBe('[[Plan]]');
  });
  it('says who mentions a record', () => {
    const all = [
      item('p', 'Plan', [to('p', 'Plan')]),
      item('n', 'Note', [to('p', 'Plan')]),
      item('o', 'Else'),
    ];
    expect(mentions(all, 'p').map((i) => i.id)).toEqual(['n']);
    expect(mentions(all, 'p', 'tasks')).toHaveLength(0);
    expect(related(all[0] as SearchableItem, all).map((i) => i.id)).toEqual(['n']);
  });
});

describe('two versions', () => {
  const texts = [
    '',
    'a',
    'a\n',
    '\n\na\n\n\nb',
    'a\n\nb\n```\nx\n\ny\n```\n\nc\n\n',
    '```\nopen\n\n',
  ];
  it('takes a text apart and puts it together again', () => {
    for (const text of texts) expect(join(paragraphs(text))).toBe(text);
    for (const text of texts) expect(merge(compare(text, text), {})).toBe(text);
  });
  it('finds what differs and gives back either side from the choices', () => {
    const [left, right] = ['same\n\nmine\nend', 'same\n\nyours\nnew\nend'];
    const rows = compare(left, right);
    expect(rows.map((r) => r.same)).toEqual([true, false, true]);
    expect(merge(rows, { 1: 'left' })).toBe(left);
    expect(merge(rows, { 1: 'right' })).toBe(right);
    expect(merge(rows, {})).toBe('same\n\nmine\nyours\nnew\nend');
    for (const a of texts)
      for (const b of texts) {
        const both = compare(a, b);
        const all = (side: 'left' | 'right') => Object.fromEntries(both.map((_, i) => [i, side]));
        const trim = (t: string) => t.split('\n').filter((l) => l.trim());
        expect(trim(merge(both, all('left')))).toEqual(trim(a));
        expect(trim(merge(both, all('right')))).toEqual(trim(b));
      }
  });
  it('marks the words that differ when that helps', () => {
    const [a, b] = words('We leave on Monday early', 'We leave on Sunday early');
    expect(a.filter((p) => p.changed).map((p) => p.text)).toEqual(['Monday']);
    expect(b.filter((p) => p.changed).map((p) => p.text)).toEqual(['Sunday']);
    const [more] = words('We leave early\nBring tea', 'We leave early');
    expect(more).toEqual([
      { text: 'We leave early\n', changed: false },
      { text: 'Bring tea', changed: true },
    ]);
    expect(words('one thing', 'completely else')[0]).toEqual([
      { text: 'one thing', changed: false },
    ]);
  });
  it('stays quick with two long texts that share nothing', () => {
    const start = performance.now();
    const long = (sign: string) =>
      Array.from({ length: 10_000 }, (_, i) => `${sign}${i}`).join('\n');
    expect(compare(long('a'), long('b'))).toHaveLength(1);
    expect(performance.now() - start).toBeLessThan(500);
  });
});
