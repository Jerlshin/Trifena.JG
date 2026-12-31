import { assertLocalDate as day } from '@shared/dates/localDate';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { Columns, Trend } from '../../src/design-system/Charts';
import { Freshness, timeLeft } from '../../src/design-system/Freshness';
import { Gauge } from '../../src/design-system/Gauge';
import {
  around,
  bend,
  clock,
  dateTicks,
  freshness,
  lanes,
  lasting,
  length,
  likely,
  lowest,
  pieces,
  roam,
  rows,
  snap,
  ticks,
  unwrap,
  weeks,
} from '../../src/design-system/geometry';
import { Heat } from '../../src/design-system/Heat';
import { Month } from '../../src/design-system/Month';
import { Radar } from '../../src/design-system/Radar';
import { Runway } from '../../src/design-system/Runway';
import { Scatter } from '../../src/design-system/Scatter';
import { Shelf } from '../../src/design-system/Shelf';
import { Spans } from '../../src/design-system/Spans';
import { WeekGrid } from '../../src/design-system/WeekGrid';

const at = (hours: number, minutes = 0) => hours * 60 + minutes;
const count = (v: number) => String(v);

beforeAll(() => {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  }));
  // jsdom lays nothing out. Every box is as wide as a laptop column.
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, value: 900 });
});
afterEach(cleanup);

describe('Scales', () => {
  it('covers the data with clean steps', () => {
    expect(ticks(0, 23)).toEqual([0, 10, 20, 30]);
    expect(ticks(-40, 420)).toEqual([-200, 0, 200, 400, 600]);
    expect(ticks(0, 0.3)).toEqual([0, 0.1, 0.2, 0.3]);
  });
  it('never halves what is counted in whole numbers', () => {
    expect(ticks(0, 7)).toEqual([0, 2.5, 5, 7.5]);
    expect(ticks(0, 7, 3, true)).toEqual([0, 5, 10]);
    expect(ticks(0, 2, 3, true)).toEqual([0, 1, 2]);
  });
  it('starts near the values when zero says nothing', () => {
    // 710 to 720 with 8 % of the spread on both sides.
    expect(around([710, 720])).toEqual([709.2, 720.8]);
    expect(ticks(...around([710, 720]))).toEqual([705, 710, 715, 720, 725]);
    // One value still has a scale around it, and an amount never gets one below zero.
    expect(around([50])).toEqual([49, 51]);
    expect(around([0, 100])[0]).toBe(0);
    expect(around([])).toEqual([0, 1]);
  });
});

describe('Nights across midnight', () => {
  it('measures over midnight', () => {
    expect(lasting(at(23, 20), at(6, 50))).toBe(450);
    expect(lasting(at(9), at(10))).toBe(60);
    expect(lasting(at(9), at(9))).toBe(0);
    expect(clock(1850)).toBe('6:50');
    expect(clock(-40)).toBe('23:20');
    expect(length(220)).toBe('3 h 40');
    expect(length(120)).toBe('2 h');
    expect(length(45)).toBe('45 min');
  });
  it('keeps every night in one piece, before and after midnight', () => {
    const { low, high, placed } = unwrap([
      { from: at(23, 20), to: at(6, 50) },
      { from: at(0, 30), to: at(7, 10) },
    ]);
    // The second began after midnight, so it lies on the next day of the same line.
    expect(placed).toEqual([
      { from: 1400, to: 1850 },
      { from: 1470, to: 1870 },
    ]);
    expect([low, high]).toEqual([at(23), at(32)]);
  });
  it('places a daytime sleep without cutting it, and respects a fixed day', () => {
    const { placed } = unwrap([{ from: at(9), to: at(16) }]);
    expect(placed).toEqual([{ from: 540, to: 960 }]);
    const fixed = unwrap([{ from: at(8), to: at(8) }], [0, 1440]);
    expect([fixed.low, fixed.high, fixed.placed[0]?.from]).toEqual([0, 1440, 480]);
  });
});

describe('Overlapping blocks', () => {
  it('sets clashes side by side and gives lone blocks the whole width', () => {
    const placed = lanes([
      { id: 'dentist', from: at(9), to: at(10) },
      { id: 'report', from: at(9, 30), to: at(11, 30) },
      { id: 'call', from: at(10, 15), to: at(10, 45) },
      { id: 'lunch', from: at(12), to: at(13) },
    ]);
    // The call begins after the dentist ends, so it takes that lane again.
    expect(placed.map((p) => [p.id, p.lane, p.of])).toEqual([
      ['dentist', 0, 2],
      ['report', 1, 2],
      ['call', 0, 2],
      ['lunch', 0, 1],
    ]);
  });
  it('does not call neighbours that only touch a clash', () => {
    const placed = lanes([
      { from: at(9), to: at(10) },
      { from: at(10), to: at(11) },
    ]);
    expect(placed.map((p) => p.of)).toEqual([1, 1]);
  });
  it('cuts a night train at midnight', () => {
    const train = { id: 't', day: day('2026-06-18'), from: at(22, 30), to: at(6, 15) };
    const cut = pieces([train], [day('2026-06-18'), day('2026-06-19')]);
    expect(cut.map((p) => [p.day, p.from, p.to, p.head, p.tail])).toEqual([
      ['2026-06-18', 1350, 1440, true, false],
      ['2026-06-19', 0, 375, false, true],
    ]);
    expect(pieces([train], [day('2026-06-19')])).toHaveLength(1);
  });
  it('snaps to a quarter of an hour', () => {
    expect([snap(52), snap(53), snap(-8)]).toEqual([45, 60, -15]);
  });
});

describe('Dates', () => {
  it('keeps a several-day bar on one line and fills around it', () => {
    const week = weeks('2026-06')[2] ?? [];
    expect(week[0]).toBe('2026-06-15');
    const placed = rows(
      [
        { id: 'lesson', from: day('2026-06-18') },
        { id: 'trip', from: day('2026-06-09'), to: day('2026-06-18') },
        { id: 'rent', from: day('2026-06-20') },
      ],
      week,
    );
    expect(placed.map((p) => [p.item.id, p.lane, p.at, p.span, p.before, p.after])).toEqual([
      ['trip', 0, 0, 4, true, false],
      ['lesson', 1, 3, 1, false, false],
      ['rent', 0, 5, 1, false, false],
    ]);
  });
  it('builds whole weeks around a month', () => {
    // June 2026 begins on a Monday, February 2026 on a Sunday.
    expect(weeks('2026-06')).toHaveLength(5);
    expect(weeks('2026-06')[4]?.at(-1)).toBe('2026-07-05');
    expect(weeks('2026-02')).toHaveLength(5);
    expect(weeks('2026-02', 'sunday')).toHaveLength(4);
  });
  it('draws near days to scale and presses later ones together', () => {
    expect(bend(45, 365, 90)).toBeCloseTo(0.31);
    expect(bend(90, 365, 90)).toBeCloseTo(0.62);
    // Half of the remaining 275 days takes half of the remaining 38 %.
    expect(bend(227.5, 365, 90)).toBeCloseTo(0.81);
    expect(bend(365, 365, 90)).toBe(1);
    expect(bend(30, 60)).toBe(0.5);
  });
  it('names months over a year and days over a week', () => {
    const months = dateTicks(day('2026-01-10'), day('2026-12-31'), 900);
    expect(months[0]?.day).toBe('2026-02-01');
    expect(months).toHaveLength(11);
    expect(dateTicks(day('2026-06-01'), day('2026-06-08'), 900)).toHaveLength(8);
  });
});

describe('Time left, then time past', () => {
  it('is full after the work and empty on the due day', () => {
    expect(freshness(0, 60)).toEqual({ left: 1, past: 0, beyond: false });
    expect(freshness(45, 60)).toEqual({ left: 0.25, past: 0, beyond: false });
    expect(freshness(60, 60)).toEqual({ left: 0, past: 0, beyond: false });
  });
  it('goes on for one more rhythm and then stays', () => {
    expect(freshness(75, 60)).toEqual({ left: 0, past: 0.25, beyond: false });
    expect(freshness(120, 60)).toEqual({ left: 0, past: 1, beyond: false });
    expect(freshness(400, 60)).toEqual({ left: 0, past: 1, beyond: true });
  });
  it('says it without a reproach', () => {
    expect(timeLeft(72, 60)).toBe('Due 12 days ago, usually every 60');
    expect(timeLeft(59, 60)).toBe('Due in 1 day, usually every 60');
    expect(timeLeft(60, 60)).toBe('Due today, usually every 60');
    expect(timeLeft(null, 60)).toBe('Not done yet');
  });
});

describe('Calibration and the lowest point', () => {
  it('gives a wide range for few cases and a narrow one for many', () => {
    // Wilson, p = 0.5, n = 4, z = 1.28: 0.5 ± 1.28 · √(0.0625 + 0.0256) / 1.4096 = 0.5 ± 0.2695.
    const few = likely(0.5, 4);
    expect(few.low).toBeCloseTo(0.2305, 3);
    expect(few.high).toBeCloseTo(0.7695, 3);
    const many = likely(0.5, 400);
    expect(many.high - many.low).toBeLessThan(0.07);
  });
  it('stays between nothing and always', () => {
    expect(likely(0, 5).low).toBe(0);
    expect(likely(1, 5).high).toBeCloseTo(1);
    expect(likely(0, 0)).toEqual({ low: 0, high: 1 });
  });
  it('finds the first of the lowest points', () => {
    const points = [{ value: 900 }, { value: 310, n: 1 }, { value: 2400 }, { value: 310, n: 2 }];
    expect(lowest(points)).toBe(points[1]);
    expect(lowest([])).toBeUndefined();
  });
});

describe('Keyboard', () => {
  it('moves in lists and grids and stops at the edges', () => {
    expect(roam('ArrowRight', 2, 12, 4)).toBe(3);
    expect(roam('ArrowDown', 2, 12, 4)).toBe(6);
    expect(roam('ArrowDown', 10, 12, 4)).toBe(10);
    expect(roam('ArrowLeft', 0, 12)).toBe(0);
    expect([roam('Home', 5, 12), roam('End', 5, 12)]).toEqual([0, 11]);
    expect(roam('a', 5, 12)).toBeUndefined();
  });
});

describe('Forms', () => {
  const labels = ['Mon', 'Tue', 'Wed'];
  const read = (name: string) =>
    screen.getByRole('slider', { name }).getAttribute('aria-valuetext');

  it('reads out both series, the band and the notes of one place', () => {
    render(
      <Trend
        label="Sleep"
        scales="own"
        labels={labels}
        format={count}
        series={[
          { id: 'a', label: 'Hours', slot: 1, values: [7, 6, 8], format: (v) => `${v} h` },
          { id: 'b', label: 'Focus', slot: 2, values: [90, null, 70] },
        ]}
        band={[null, { low: 5, high: 9 }, null]}
        notes={[{ index: 1, label: 'Moved house' }]}
        shade={[{ from: 1, to: 1, label: 'Away' }]}
      />,
    );
    fireEvent.change(screen.getByRole('slider'), { target: { value: '1' } });
    expect(read('Inspect Sleep')).toBe(
      'Tue: Hours 6 h, Focus no entry, usual range 5 to 9, Moved house, Away',
    );
  });
  it('puts the distance to a path into words, and keeps its values in the table', async () => {
    render(
      <Trend
        label="Books"
        labels={labels}
        format={count}
        series={[{ id: 'a', label: 'Read', slot: 'water', values: [2, 5, null] }]}
        target={{
          value: [1, 3, 5],
          label: 'Even pace',
          say: (i) => (i === 1 ? '2 ahead of an even pace' : undefined),
        }}
      />,
    );
    fireEvent.change(screen.getByRole('slider'), { target: { value: '1' } });
    expect(read('Inspect Books')).toBe('Tue: Read 5, 2 ahead of an even pace');
    expect(screen.getByText('2 ahead of an even pace')).toBeInTheDocument();
    fireEvent.change(screen.getByRole('slider'), { target: { value: '2' } });
    expect(read('Inspect Books')).toBe('Wed: Read no entry, even pace 5');
    fireEvent.click(screen.getByText('Show as a table'));
    const row = await screen.findByRole('row', { name: /^Tue/ });
    expect(within(row).getAllByRole('cell')[1]).toHaveTextContent('3');
  });
  it('piles columns up and says the sum', async () => {
    render(
      <Columns
        label="Movement"
        stacked
        labels={labels}
        format={count}
        series={[
          { id: 'a', label: 'Walk', slot: 1, values: [20, 0, 10] },
          { id: 'b', label: 'Bike', slot: 2, values: [15, 30, 5] },
        ]}
      />,
    );
    expect(read('Inspect Movement')).toBe('Wed: Walk 10, Bike 5, together 15');
    fireEvent.click(screen.getByText('Show as a table'));
    const row = await screen.findByRole('row', { name: /^Mon/ });
    expect(
      within(row)
        .getAllByRole('cell')
        .map((c) => c.textContent),
    ).toEqual(['20', '15', '35']);
  });
  it('opens what is behind a place with Enter', () => {
    const open = vi.fn();
    render(
      <Columns
        label="Finished"
        labels={labels}
        format={count}
        series={[{ id: 'a', label: 'Tasks', slot: 1, values: [2, 1, 4] }]}
        open={open}
      />,
    );
    const slider = screen.getByRole('slider');
    fireEvent.focus(slider);
    fireEvent.keyDown(slider, { key: 'Enter' });
    expect(open).toHaveBeenCalledWith(2);
  });
  it('says what is missing instead of drawing too little', () => {
    const need = 'Three more nights and this fills.';
    render(<Trend label="A" need={need} labels={[]} format={count} series={[]} />);
    render(<Gauge label="B" value={null} format={count} />);
    render(<Spans axis="minutes" label="C" rows={[]} />);
    render(<Freshness label="D" rows={[]} />);
    render(<Shelf label="E" spines={[]} open={() => {}} />);
    render(<Heat label="F" range={[]} values={[]} />);
    render(<Runway label="G" points={[]} today={day('2026-06-18')} format={count} />);
    expect(screen.getByText(need)).toBeInTheDocument();
    expect(screen.queryByRole('slider')).not.toBeInTheDocument();
    expect(document.querySelectorAll('.too-few')).toHaveLength(7);
  });
  it('says the size of a work on a shelf in its own words', () => {
    const spines = [
      { id: 'a', title: 'Tide Tables', format: 'Book', length: 90 },
      { id: 'b', title: 'Glass Garden', format: 'Series', size: '12 episodes' },
      { id: 'c', title: 'Untold', format: 'Book' },
    ];
    render(<Shelf label="Works" spines={spines} open={() => {}} />);
    for (const name of [/90 pages$/, /12 episodes$/, /length not known$/])
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
  });
  it('puts a gauge into words, with both parts of a day', () => {
    render(
      <Gauge
        label="Room in today"
        vertical
        value={220}
        valueLabel="Planned"
        second={{ value: 120, label: 'In the calendar' }}
        target={{ value: 360, label: 'Free hours' }}
        format={length}
      />,
    );
    const meter = screen.getByRole('meter', { name: 'Room in today' });
    expect(meter).toHaveAttribute(
      'aria-valuetext',
      'planned 3 h 40, in the calendar 2 h, free hours 6 h',
    );
    expect(meter).toHaveAttribute('aria-valuenow', '340');
  });
  it('offers the shape and the list of the same areas', () => {
    render(
      <Radar
        label="Balance"
        format={count}
        spokes={['Body', 'Work', 'Rest'].map((label, i) => ({
          id: label,
          label,
          now: i + 1,
          usual: 2,
        }))}
      />,
    );
    expect(read('Inspect Balance')).toBe('Body: now 1, usual 2');
    fireEvent.click(screen.getByRole('button', { name: 'List' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
  });
  it('adds up dots in the same place', () => {
    render(
      <Scatter
        label="Mood"
        points={[
          { id: '1', x: 2, y: 3, label: 'Monday' },
          { id: '2', x: 2, y: 3, label: 'Tuesday' },
          { id: '3', x: 4, y: 3, label: 'Friday' },
        ]}
        x={{ label: 'Mood', format: count }}
        y={{ label: 'Energy', format: count }}
      />,
    );
    expect(screen.getByRole('slider')).toHaveAttribute('max', '1');
    expect(read('Inspect Mood')).toBe('Monday, Tuesday: mood 2, energy 3');
  });
  it('names the night and its length, and keeps a gap as a gap', () => {
    render(
      <Spans
        axis="minutes"
        label="Nights"
        usual={{ from: at(23, 20), to: at(6, 50) }}
        rows={[
          { id: '1', label: 'Monday', from: at(23, 40), to: at(6, 40) },
          { id: '2', label: 'Tuesday', from: null, to: null },
        ]}
      />,
    );
    expect(screen.getByRole('button', { name: 'Monday: 23:40 to 6:40, 7 h' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tuesday: no entry' })).toBeInTheDocument();
  });
  it('names the lowest point ahead', () => {
    const june = (n: number) => day(`2026-06-${n}`);
    render(
      <Runway
        label="Money"
        today={june(18)}
        format={(v) => `€${v}`}
        points={[
          { day: june(18), value: 900 },
          { day: june(20), value: 310, low: 220, high: 400, label: 'Rent' },
          { day: june(25), value: 2400, label: 'Salary' },
        ]}
      />,
    );
    fireEvent.change(screen.getByRole('slider'), { target: { value: '1' } });
    expect(read('Inspect Money')).toMatch(/€310, between €220 and €400, Rent, the lowest point$/);
  });
  it('keeps the name of a target inside the plot', () => {
    const name = (value: number) => {
      const { container, unmount } = render(
        <Trend
          label="T"
          labels={['a', 'b']}
          series={[{ id: 's', label: 'S', values: [0, 40], slot: 'water' }]}
          format={String}
          target={{ value, label: 'Target' }}
        />,
      );
      const text = [...container.querySelectorAll('svg text')].find((t) =>
        t.textContent?.startsWith('Target'),
      );
      unmount();
      return Number(text?.getAttribute('y'));
    };
    // The line lies on the uppermost mark, ten below the edge. The letters are eleven high.
    expect(name(40)).toBeGreaterThan(11);
    expect(name(20)).toBeGreaterThan(11);
  });
  it('begins the scale of a runway near its values where zero says nothing', () => {
    const june = (n: number) => day(`2026-06-${n}`);
    const lowest = (from?: 'data') => {
      const { container, unmount } = render(
        <Runway
          label="Weight"
          today={june(18)}
          format={(v) => String(v)}
          low={false}
          from={from}
          target={{ value: 72, label: 'Target' }}
          points={[
            { day: june(18), value: 78 },
            { day: june(28), value: 72 },
          ]}
        />,
      );
      const marks = [...container.querySelectorAll('svg text')].map((t) => Number(t.textContent));
      unmount();
      return Math.min(...marks.filter(Number.isFinite));
    };
    expect(lowest()).toBe(0);
    expect(lowest('data')).toBeGreaterThanOrEqual(70);
  });
  it('keeps the plain calendar of its first callers', () => {
    const range = [day('2026-06-01'), day('2026-06-02')];
    render(<Heat range={range} values={[0.5, null]} />);
    const slider = screen.getByRole('slider', { name: 'Explore calendar' });
    expect(slider.getAttribute('aria-valuetext')).toMatch(/50%$/);
    fireEvent.change(slider, { target: { value: '1' } });
    expect(slider.getAttribute('aria-valuetext')).toMatch(/Rest$/);
    expect(document.querySelector('figure')).toBeNull();
  });
  it('moves a year by day, week and month, and opens the day', () => {
    const range = Array.from({ length: 60 }, (_, i) =>
      day(
        `2026-0${i < 31 ? 1 : i < 59 ? 2 : 3}-${String((i < 31 ? i : i < 59 ? i - 31 : 0) + 1).padStart(2, '0')}`,
      ),
    );
    const open = vi.fn();
    render(
      <Heat
        label="Mood"
        layout="year"
        steps={5}
        range={range}
        values={range.map((_, i) => (i < 40 ? 1 : null))}
        say={(d) => d}
        onOpen={open}
      />,
    );
    const slider = screen.getByRole('slider', { name: 'Explore Mood' });
    // It begins at the last day that has a value: the fortieth, 9 February.
    expect(slider.getAttribute('aria-valuetext')).toMatch(/2026-02-09$/);
    fireEvent.keyDown(slider, { key: 'ArrowUp' });
    fireEvent.keyDown(slider, { key: 'Enter' });
    expect(open).toHaveBeenCalledWith('2026-01-09');
  });
});

describe('Week by keyboard', () => {
  const days = [day('2026-06-18'), day('2026-06-19')];
  const setup = () => {
    const calls = { open: vi.fn(), create: vi.fn(), move: vi.fn() };
    render(
      <WeekGrid
        label="Week"
        days={days}
        today={days[0]}
        now={at(9)}
        blocks={[{ id: 'a', title: 'Dentist', day: day('2026-06-18'), from: at(9), to: at(10) }]}
        {...calls}
      />,
    );
    return { ...calls, grid: screen.getByRole('grid', { name: 'Week' }) };
  };
  const press = (key: string, shiftKey = false) =>
    fireEvent.keyDown(document.activeElement ?? document.body, { key, shiftKey });

  it('names each half hour with its day and what is there', () => {
    setup();
    expect(screen.getByRole('cell', { name: /June,? 9:30 Dentist$/ })).toBeInTheDocument();
    expect(screen.getAllByRole('cell', { name: /10:00 free$/ })).toHaveLength(2);
  });
  it('creates an hour, or as long as it was drawn', () => {
    const { create } = setup();
    act(() => screen.getAllByRole('cell', { name: /12:00 free$/ })[0]?.focus());
    press('ArrowRight');
    press('Enter');
    expect(create).toHaveBeenLastCalledWith('2026-06-19', 720, 780);
    press('ArrowDown');
    press('ArrowDown', true);
    press('ArrowDown', true);
    press('Enter');
    expect(create).toHaveBeenLastCalledWith('2026-06-19', 750, 840);
  });
  it('carries a block, changes its length once, and puts it back', () => {
    const { move, open } = setup();
    const block = () => screen.getByRole('button', { name: /^Dentist/ });
    fireEvent.click(block());
    act(() => block().focus());
    expect(open).toHaveBeenCalledWith('a');
    press(' ');
    press('ArrowRight');
    press('ArrowDown');
    expect(move).not.toHaveBeenCalled();
    press('Escape');
    expect(move).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(block());
    press(' ');
    press('ArrowRight');
    press('ArrowDown');
    press(' ');
    expect(move).toHaveBeenLastCalledWith('a', '2026-06-19', 555, 615);
    press('ArrowDown', true);
    press('ArrowDown', true);
    fireEvent.keyUp(document.activeElement ?? document.body, { key: 'Shift' });
    expect(move).toHaveBeenCalledTimes(2);
    expect(move).toHaveBeenLastCalledWith('a', '2026-06-18', 540, 630);
  });
  it('shows something from outside where it would land, and lets it go again', () => {
    const place = vi.fn();
    render(
      <WeekGrid
        label="Week"
        days={days}
        blocks={[]}
        arriving={{ title: 'Write the report', minutes: 90, place }}
      />,
    );
    // Two days of 400 pixels, 34 half hours of 24 pixels from six o'clock on.
    const box = (left: number, width: number, height: number) => () =>
      ({ left, width, height, top: 0, right: left + width, bottom: height }) as DOMRect;
    const body = document.querySelector('tbody') as HTMLElement;
    const cell = document.querySelector('tbody td') as HTMLElement;
    body.getBoundingClientRect = box(0, 852, 816);
    cell.getBoundingClientRect = box(52, 400, 24);
    const held = () => screen.queryByRole('button', { name: /^Write the report/ });
    fireEvent(body, new MouseEvent('dragover', { bubbles: true, clientX: 500, clientY: 148 }));
    expect(held()).toHaveAccessibleName(/June 19|19 June/);
    fireEvent(body, new MouseEvent('dragleave', { bubbles: true }));
    expect(held()).toBeNull();
    fireEvent(body, new MouseEvent('dragover', { bubbles: true, clientX: 500, clientY: 148 }));
    fireEvent(body, new MouseEvent('drop', { bubbles: true, clientX: 500, clientY: 148 }));
    // 148 pixels are 185 minutes after six, and that lands on the quarter.
    expect(place).toHaveBeenCalledExactlyOnceWith('2026-06-19', 540);
    expect(held()).toBeNull();
  });
});

describe('Month', () => {
  it('writes three titles, counts the rest and moves by day', () => {
    const open = vi.fn();
    const turn = vi.fn();
    render(
      <Month
        label="June"
        month="2026-06"
        today={day('2026-06-30')}
        open={open}
        turn={turn}
        entries={Array.from({ length: 7 }, (_, i) => ({
          id: `${i}`,
          title: `Thing ${i}`,
          from: day('2026-06-23'),
        }))}
      />,
    );
    expect(screen.getAllByRole('button', { name: /^Thing/ })).toHaveLength(3);
    expect(screen.getByText('+4')).toBeInTheDocument();
    const today = document.querySelector<HTMLElement>('[data-day="2026-06-30"]');
    act(() => today?.focus());
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'ArrowUp' });
    expect(document.activeElement).toHaveAttribute('data-day', '2026-06-23');
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Enter' });
    expect(open).toHaveBeenCalledWith('2026-06-23');
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'PageDown' });
    expect(turn).toHaveBeenCalledWith('2026-07');
  });
  it('writes a day in the words of the room, beside the month where there is room', () => {
    render(
      <Month label="June" month="2026-06" entries={[]} about={(d) => <p>Free all of {d}</p>} />,
    );
    expect(document.querySelector('[data-beside="true"][data-narrow="true"]')).not.toBeNull();
    fireEvent.click(document.querySelector('[data-day="2026-06-12"]') as HTMLElement);
    expect(screen.getByRole('region', { name: /June 12|12 June/ })).toHaveTextContent(
      'Free all of 2026-06-12',
    );
  });
  it('finds a day without writing it out', () => {
    const open = vi.fn();
    render(<Month label="June" month="2026-06" entries={[]} about={null} open={open} />);
    fireEvent.click(document.querySelector('[data-day="2026-06-12"]') as HTMLElement);
    expect(open).toHaveBeenCalledExactlyOnceWith('2026-06-12');
    expect(screen.queryByRole('region')).toBeNull();
  });
});
