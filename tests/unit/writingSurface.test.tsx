import type { SearchableItem } from '@core/plugins/types';
import { Compare } from '@core/writing/Compare';
import { Writing, type WritingHandle, type WritingProps } from '@core/writing/Writing';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { createRef, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let phone = false;
beforeEach(() => {
  phone = false;
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: phone && query.includes('max-width'),
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

const item = (id: string, title: string): SearchableItem => ({
  id,
  title,
  pluginId: 'notes',
  entityType: 'items',
  tags: [],
  routePath: '',
  updatedAt: '',
});
const index = [item('w', 'Walk'), item('p', 'Planning'), item('q', 'Plan')];
let outside: (value: string) => void;
function Page({ start = '', ...props }: Partial<WritingProps> & { start?: string }) {
  const [value, set] = useState(start);
  outside = set;
  return <Writing label="Note body" value={value} onChange={set} index={index} {...props} />;
}
const box = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Note body' });
/** Puts the cursor somewhere, or selects. */
function choose(start: number, end = start) {
  act(() => {
    box().focus();
    box().setSelectionRange(start, end);
  });
  fireEvent.select(box());
}
/** Types at the cursor, the way a browser would report it. */
function typed(text: string) {
  const el = box();
  act(() => el.focus());
  el.setRangeText(text, el.selectionStart, el.selectionEnd, 'end');
  fireEvent.input(el);
}
const key = (name: string, more = {}) =>
  fireEvent.keyDown(document.activeElement ?? box(), { key: name, ...more });
const options = () => screen.queryAllByRole('option').map((o) => o.textContent);

describe('the lists while writing', () => {
  it('puts a block on the page from the keyboard', () => {
    render(<Page start="Pack " />);
    choose(5);
    typed('/');
    expect(screen.getByRole('listbox', { name: 'Insert' })).toBeInTheDocument();
    typed('ch');
    expect(options()).toEqual(['Checklist']);
    const active = box().getAttribute('aria-activedescendant');
    expect(document.getElementById(active ?? '')).toHaveAttribute('aria-selected', 'true');
    expect(key('Enter')).toBe(false);
    expect(box()).toHaveValue('- [ ] Pack ');
    expect(screen.queryByRole('listbox')).toBe(null);
    expect(box()).toHaveFocus();
  });
  it('links a record that was picked and says which one', () => {
    const [picked, survey] = [vi.fn(), vi.fn()];
    render(<Page onLinked={picked} survey={survey} />);
    typed('See ');
    expect(survey).not.toHaveBeenCalled();
    typed('[[pl');
    typed('an');
    expect(survey).toHaveBeenCalledOnce();
    expect(options()).toEqual(['PlanNotes', 'PlanningNotes']);
    key('ArrowDown');
    key('ArrowDown');
    key('ArrowUp');
    key('Enter');
    expect(box()).toHaveValue('See [[Planning]]');
    expect(picked).toHaveBeenCalledWith(index[1], 'Planning');
  });
  it('offers to make a record only for a title nobody has', () => {
    const make = vi.fn();
    render(<Page onCreate={make} />);
    typed('[[Plan');
    expect(options()).not.toContain('New: Plan');
    typed('et');
    fireEvent.click(screen.getByRole('option', { name: 'New: Planet' }));
    expect(box()).toHaveValue('[[Planet]]');
    expect(make).toHaveBeenCalledWith('Planet');
  });
  it('closes with Escape before anything around it hears the key, and stays closed', () => {
    const around = vi.fn();
    document.addEventListener('keydown', around, true);
    render(<Page />);
    typed('/h');
    key('Escape');
    expect(options()).toEqual([]);
    expect(around).not.toHaveBeenCalled();
    typed('e');
    expect(options()).toEqual([]);
    typed('\n/h');
    expect(options()).not.toEqual([]);
    document.removeEventListener('keydown', around, true);
  });
  it('leaves Enter alone when nothing fits', () => {
    render(<Page />);
    typed('/shrug');
    expect(key('Enter')).toBe(true);
  });
});

describe('keys', () => {
  it('wraps the selection and keeps one-letter shortcuts out', () => {
    const shortcut = vi.fn();
    window.addEventListener('keydown', shortcut);
    render(<Page start="one two" />);
    choose(0, 3);
    key('b', { ctrlKey: true });
    expect(box()).toHaveValue('**one** two');
    key('k', { ctrlKey: true });
    expect(box()).toHaveValue('**[one](https://)** two');
    expect(shortcut).not.toHaveBeenCalled();
    key('n');
    expect(shortcut).not.toHaveBeenCalled();
    // The palette still opens when no words are selected.
    choose(0);
    key('k', { ctrlKey: true });
    expect(shortcut).toHaveBeenCalledOnce();
    window.removeEventListener('keydown', shortcut);
  });
  it('uses Tab in lists only, and lets go after Escape', () => {
    render(<Page start={'words\n- a\n- b'} />);
    choose(2);
    expect(key('Tab')).toBe(true);
    choose(11);
    key('Escape');
    expect(key('Tab')).toBe(true);
    act(() => box().blur());
    choose(11);
    expect(key('Tab')).toBe(false);
    expect(box()).toHaveValue('words\n- a\n  - b');
    expect(key('Tab')).toBe(true);
    expect(key('Tab', { shiftKey: true })).toBe(false);
    expect(box()).toHaveValue('words\n- a\n- b');
  });
  it('does not touch keys that finish a word in another script', () => {
    render(<Page start="- 漢" />);
    choose(3);
    expect(key('Enter', { isComposing: true })).toBe(true);
    expect(box()).toHaveValue('- 漢');
  });
  it('makes a link of a pasted address, and says when a paste does not fit', () => {
    render(<Page start="see this" max={60} />);
    choose(4, 8);
    const paste = (text: string) =>
      fireEvent.paste(box(), { clipboardData: { getData: () => text } });
    expect(paste('https://a.example')).toBe(false);
    expect(box()).toHaveValue('see [this](https://a.example)');
    expect(paste('x'.repeat(50))).toBe(true);
    expect(screen.getByRole('status')).toHaveTextContent('The last 19 characters did not fit');
  });
});

describe('the text and what is around it', () => {
  it('keeps the cursor on its word when the text changes elsewhere', () => {
    render(<Page start="one two three" />);
    choose(8);
    act(() => outside('zero one two three'));
    expect(box()).toHaveValue('zero one two three');
    expect([box().selectionStart, box().selectionEnd]).toEqual([13, 13]);
    act(() => outside('0 one two 3'));
    expect(box().selectionStart).toBe(box().selectionEnd);
    // A field nobody is in starts over, with the cursor still at its word.
    const before = box();
    act(() => before.blur());
    act(() => outside('And 0 one two 3'));
    expect(box()).not.toBe(before);
    expect(box()).toHaveValue('And 0 one two 3');
    expect(box().selectionStart).toBe(before.selectionStart + 4);
    expect(before).not.toHaveFocus();
  });
  it('reads, ticks and opens links by address, title or not at all', () => {
    const [open, missing] = [vi.fn(), vi.fn()];
    render(
      <Page
        start={'- [ ] tea\n\n[[Old name]] [[Walk]] [[Not loaded]] [[Nowhere]]'}
        mode="read"
        links={[
          { targetPlugin: 'notes', targetId: 'q', label: 'Old name' },
          { targetPlugin: 'tasks', targetId: 't', label: 'Not loaded' },
        ]}
        onOpen={open}
        onMissing={missing}
      />,
    );
    expect(screen.queryByRole('textbox')).toBe(null);
    fireEvent.click(screen.getByRole('checkbox', { name: 'tea' }));
    expect(screen.getByRole('checkbox', { name: 'tea' })).toBeChecked();
    for (const name of ['Old name', 'Walk', 'Not loaded', 'Nowhere'])
      fireEvent.click(screen.getByRole('button', { name }));
    expect(open.mock.calls.map(([i]) => i.id)).toEqual(['q', 'w', 't']);
    // A new record under a title that already has an address would be a double.
    expect(missing.mock.calls).toEqual([['Nowhere']]);
    fireEvent.click(screen.getByRole('button', { name: 'Write' }));
    expect(box().value).toContain('- [x] tea');
  });
  it('gives the selected words to what stands beside them', () => {
    const hand = vi.fn();
    render(
      <Page start="call Anna soon">
        {(words) => (
          <button type="button" onClick={() => hand(words)}>
            Make a task
          </button>
        )}
      </Page>,
    );
    expect(screen.queryByText('Make a task')).toBe(null);
    choose(5, 9);
    act(() => void document.dispatchEvent(new Event('selectionchange')));
    fireEvent.click(screen.getByText('Make a task'));
    expect(hand).toHaveBeenCalledWith('Anna');
  });
  it('mentions the end before it comes', () => {
    render(
      <Page start={'x'.repeat(75)} max={100} nearEnd={<button type="button">Continue</button>} />,
    );
    expect(screen.queryByText('Continue')).toBe(null);
    act(() => outside('x'.repeat(80)));
    expect(screen.getByText('20 characters left')).toBeInTheDocument();
    expect(screen.getByText('Continue')).toBeInTheDocument();
  });
  it('has one stop in its tools and arrows between them', () => {
    render(<Page start="word" />);
    const tools = screen.getByRole('toolbar').querySelectorAll('button');
    expect([...tools].filter((t) => t.tabIndex === 0)).toHaveLength(1);
    tools[0]?.focus();
    key('ArrowLeft');
    expect(tools[tools.length - 1]).toHaveFocus();
    key('Home');
    expect(tools[0]).toHaveFocus();
    choose(0, 4);
    fireEvent.click(screen.getByRole('button', { name: 'Highlight' }));
    expect(box()).toHaveValue('==word==');
    choose(2, 6);
    fireEvent.click(screen.getByRole('button', { name: 'Link to a record' }));
    expect(box()).toHaveValue('== [[word==');
  });
  it('goes to a line and writes where asked', () => {
    const ref = createRef<WritingHandle>();
    render(<Page ref={ref} start={'# a\nb\n## c'} />);
    act(() => ref.current?.jump(2));
    expect(box().selectionStart).toBe(6);
    act(() => ref.current?.insert('> '));
    expect(box()).toHaveValue('# a\nb\n> ## c');
  });
  it('shows six keys on a phone while typing, with levels inside a list', () => {
    phone = true;
    render(<Page start={'- a\n- b'} />);
    expect(screen.queryByRole('button', { name: 'Split' })).toBe(null);
    expect(screen.queryByRole('toolbar')).toBe(null);
    expect(screen.queryByRole('group', { name: 'Formatting' })).toBe(null);
    choose(0);
    const keys = screen.getByRole('group', { name: 'Formatting' });
    expect(keys.querySelectorAll('button')).toHaveLength(6);
    choose(7);
    fireEvent.click(screen.getByRole('button', { name: 'One level deeper' }));
    expect(box()).toHaveValue('- a\n  - b');
    act(() => box().blur());
    expect(screen.queryByRole('group', { name: 'Formatting' })).toBe(null);
  });
  it('only reads when nothing may be changed', () => {
    render(<Page start="- [ ] tea" readOnly />);
    expect(screen.queryByRole('textbox')).toBe(null);
    expect(screen.getByRole('checkbox')).toBeDisabled();
  });
});

describe('comparing', () => {
  const calls = { merged: vi.fn(), trash: vi.fn(), close: vi.fn() };
  const open = () => {
    for (const call of Object.values(calls)) call.mockClear();
    render(
      <Compare
        left={{ name: 'Saved by Maya', body: 'same\nMonday\nend' }}
        right={{ name: 'Your copy', body: 'same\nSunday\nend\nextra' }}
        onMerge={calls.merged}
        onTrash={calls.trash}
        onClose={calls.close}
      />,
    );
  };
  const press = (name: string | RegExp, at = 0) =>
    fireEvent.click(screen.getAllByRole('button', { name })[at] as HTMLElement);
  it('needs an answer for each difference, then a second one before Trash', () => {
    open();
    expect(screen.getByRole('button', { name: 'Save this text' })).toBeDisabled();
    press('Keep this: Saved by Maya');
    expect(screen.getByRole('status')).toHaveTextContent('One difference is still open');
    press('Leave it out: Saved by Maya');
    press('Save this text');
    expect(calls.merged).toHaveBeenCalledWith('same\nMonday\nend');
    expect(calls.trash).not.toHaveBeenCalled();
    expect(screen.getByRole('heading')).toHaveFocus();
    press('Move to Trash');
    expect(calls.trash).toHaveBeenCalledOnce();
    expect(calls.close).toHaveBeenCalledOnce();
  });
  it('can keep both sides, or everything from one', () => {
    open();
    press('Keep this: Saved by Maya');
    press('Keep this: Your copy');
    press('Keep this: Your copy', 1);
    press('Save this text');
    expect(calls.merged).toHaveBeenCalledWith('same\nMonday\nSunday\nend\nextra');
    press('Keep it');
    expect(calls.trash).not.toHaveBeenCalled();
    open();
    press('Keep all: Your copy');
    press('Save this text');
    expect(calls.merged).toHaveBeenCalledWith('same\nSunday\nend\nextra');
  });
});
