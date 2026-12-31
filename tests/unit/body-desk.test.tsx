import { MemoryDocuments } from '@adapters/memory/documents';
import { base, type Change, change, type Filter, type Order } from '@core/data/documents';
import { makeItem } from '@core/data/item';
import { useShellStore } from '@core/state/shellStore';
import Body from '@plugins/body/Body';
import type { BodyMonth, Care, Mark } from '@plugins/body/engine';
import { type Diary, useBody } from '@plugins/body/useBody';
import { Widget } from '@plugins/body/Widget';
import type { LocalDateString as Day } from '@shared/dates/localDate';
import type { BaseDocument, WidgetSize } from '@shared/schemas/base';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { device, settle } from './mount';

const today: Day = '2026-12-18';
const rollups = 'users/me/bodyRollups';
/** Counts what is asked and written, and can keep the months back like a slow line. */
class Slow extends MemoryDocuments {
  asked: string[] = [];
  sent: Change[][] = [];
  open = () => {};
  private gate: Promise<void> = Promise.resolve();
  hold() {
    this.gate = new Promise((resolve) => {
      this.open = resolve;
    });
  }
  override watch<T extends BaseDocument>(
    path: string,
    filter: Filter,
    receive: (docs: T[], settled: boolean) => void,
    size?: number,
    after?: string,
    order?: Order,
  ) {
    this.asked.push(path);
    let stop = () => {};
    let over = false;
    void this.gate.then(() => {
      if (!over) stop = super.watch(path, filter, receive, size, after, order);
    });
    return () => {
      over = true;
      stop();
    };
  }
  override async write(changes: Change[]) {
    this.sent.push(changes);
    await super.write(changes);
  }
}
let server: Slow;
const open: { close: () => Promise<unknown> }[] = [];
const seed = (marks: Record<string, Mark>, month = '2026-12') =>
  server.write([change(rollups, { ...base(month), marks } as BodyMonth)]);
const dayOf = async (day: Day = today) =>
  (await server.read<BodyMonth>(`${rollups}/${day.slice(0, 7)}`))?.marks[day];
const care = (id: string, more: Partial<Care>) =>
  server.write([
    change('users/me/modules/body/items', {
      ...makeItem('me', {
        kind: 'care',
        title: id,
        category: 'Care',
        targetMins: 0,
        body: '',
        tags: [],
        links: [],
        activity: {},
        ...more,
      }),
      id,
    }),
  ]);
async function on(features: Record<string, boolean> = {}) {
  const here = await device(server, { route: '/p/body', settings: { body: { features } } });
  open.push(here);
  return here;
}
/** Nothing on screen but the model the page works with, and a way to turn to another day. */
async function desk() {
  const here = await on();
  let model: Diary | undefined;
  let turn: (day: Day) => void = () => {};
  const Probe = () => {
    const [day, set] = useState<Day>(today);
    turn = set;
    model = useBody(day);
    return null;
  };
  const { unmount } = await here.show(<Probe />);
  return {
    unmount,
    turn: (day: Day) => act(() => turn(day)),
    get diary() {
      if (!model) throw Error('nothing mounted');
      return model;
    },
  };
}
const undo = () => {
  const toast = useShellStore.getState().toasts.at(-1);
  act(() => void toast?.onUndo?.());
};

beforeEach(async () => {
  localStorage.clear();
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-18T09:30:00.000Z'));
  server = new Slow();
});
afterEach(async () => {
  cleanup();
  server.open();
  for (const each of open.splice(0)) await each.close();
  useShellStore.setState({ toasts: [] });
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('a tap before the month has arrived', () => {
  const old: Mark = {
    sleepHours: 7.5,
    ml: 500,
    water: 2,
    moves: [{ id: 'a', kind: 'Walk', mins: 20 }],
    moveMins: 20,
    moveType: 'Walk',
    factors: ['sun'],
    meds: { d: ['08:00'] },
  };
  it('shows at once and is added to what the day held', async () => {
    await seed({ [today]: old });
    server.hold();
    const here = await desk();
    const { diary } = here;
    expect(diary.ready).toBe(false);
    act(() => {
      diary.drink(250);
      diary.addMove({ kind: 'Run', mins: 30 }, 'Run noted');
      diary.save(({ factors = [] }) => ({ factors: [...factors, 'late'] }));
      diary.save(({ meds }) => ({ meds: { d: [...(meds?.d ?? []), '20:00'] } }));
    });
    expect(here.diary.noted).toMatchObject({ ml: 250, moved: 30, factors: ['late'] });
    server.open();
    await settle(60);
    expect(here.diary.noted).toMatchObject({ slept: 450, ml: 750, moved: 50 });
    expect(await dayOf()).toMatchObject({
      sleepHours: 7.5,
      ml: 750,
      moves: [{ id: 'a' }, { kind: 'Run' }],
      moveMins: 50,
      factors: ['sun', 'late'],
      meds: { d: ['08:00', '20:00'] },
    });
    undo();
    await settle(60);
    expect((await dayOf())?.moves).toEqual(old.moves);
    expect((await dayOf())?.ml).toBe(750);
  });
  it('is kept when the page is left, on the day it was tapped', async () => {
    await seed({ [today]: { sleepHours: 7.5 } });
    server.hold();
    const here = await desk();
    act(() => here.diary.drink(250));
    here.turn('2026-11-30');
    act(() => here.diary.drink(500));
    here.unmount();
    server.open();
    await settle(60);
    expect(await dayOf()).toEqual({ sleepHours: 7.5, ml: 250, water: 1 });
    expect(await dayOf('2026-11-30')).toEqual({ ml: 500, water: 2 });
  });
});
describe('one day on two devices', () => {
  it('keeps both, because each names only its own field', async () => {
    const [phone, laptop] = [await desk(), await desk()];
    server.sent = [];
    act(() => {
      phone.diary.save({ recovery: 'Strong' });
      laptop.diary.save({ m: { kg100: 7140 } });
      phone.diary.save({ m: { pulse: 58 } });
    });
    await settle(60);
    expect(await dayOf()).toEqual({ recovery: 'Strong', m: { kg100: 7140, pulse: 58 } });
    // One tap is one write of one document.
    expect(server.sent.map((s) => s.length)).toEqual([1, 1, 1]);
    act(() => phone.diary.save({ m: { pulse: null } }));
    await settle(60);
    expect((await dayOf())?.m).toEqual({ kg100: 7140 });
  });
});
describe('the page', () => {
  const click = (name: string | RegExp) =>
    fireEvent.click(screen.getAllByRole('button', { name })[0] as HTMLElement);
  it('notes a dose, moves an old tick into the day, and takes one back', async () => {
    await care('Drops', { times: ['08:00', '20:00'], activity: { [today]: 1 } });
    await (await on()).show(<Body />);
    await settle();
    click('Drops, planned for 20:00: note as taken');
    await settle(60);
    expect((await dayOf())?.meds).toEqual({ Drops: ['', '10:30'] });
    const item = await server.read<ReturnType<typeof makeItem<Care>>>(
      'users/me/modules/body/items/Drops',
    );
    expect(item?.payload.activity).toEqual({});
  });
  it('finishes a workout with one write', async () => {
    await care('Legs', {
      kind: 'workout',
      category: 'Strength',
      targetMins: 30,
      moves: [{ id: 'x', name: 'Squat', sets: 1, reps: 5, kg10: 600 }],
    });
    await seed({ [today]: { moves: [{ id: 'a', kind: 'Walk', mins: 20 }], moveMins: 20 } });
    await (await on()).show(<Body />);
    await settle();
    click('Workouts');
    click('Start Legs');
    await settle(60);
    server.sent = [];
    click('Squat, set 1 done');
    fireEvent.change(screen.getByLabelText('Minutes'), { target: { value: '40' } });
    click('Finish');
    await settle(60);
    expect(server.sent).toHaveLength(1);
    expect(await dayOf()).toMatchObject({
      moves: [{ id: 'a' }, { kind: 'Strength', mins: 40 }],
      moveMins: 60,
      lifts: [{ x: 'Squat', sets: [{ reps: 5, kg10: 600 }] }],
    });
  });
  it('shows no trace of a part that is off', async () => {
    await care('Drops', { times: ['08:00'] });
    await seed({
      [today]: { sleepHours: 7, ml: 500, m: { kg100: 7140 }, flow: 2, factors: ['sun'] },
    });
    const off = { sleep: false, hydration: false, care: false, workouts: false };
    const { container } = await (await on(off)).show(<Body />);
    for (const tab of ['Today', 'Look back']) {
      click(tab);
      await settle();
      expect(container.textContent).not.toMatch(
        /sleep|slept|night|water|\bml\b|drops|factor|symptom|workout|weight|cycle|bleeding/i,
      );
    }
    expect(screen.queryByRole('button', { name: /^(Care|Workouts)$/ })).toBeNull();
  });
});
describe('the widget', () => {
  const show = async (size: WidgetSize, features = {}) =>
    (await (await on(features)).show(<Widget size={size} />)).container.textContent ?? '';
  beforeEach(() =>
    seed({
      [today]: { sleepHours: 7.5, ml: 500, water: 2, moves: [{ id: 'a', kind: 'Run', mins: 28 }] },
    }),
  );
  it('answers one question for each size', async () => {
    expect(await show('1x1')).toMatch(/Water today500 ml/);
    cleanup();
    expect(await show('2x1')).toMatch(/Last night7 h 30/);
    cleanup();
    expect(await show('2x2')).toMatch(/Sleep7 h 30Movement28 minWater500 ml/);
  });
  it('says nothing of what is off', async () => {
    for (const size of ['1x1', '2x1', '2x2', '4x2'] as WidgetSize[]) {
      const text = await show(size, { sleep: false, hydration: false });
      expect(text).toContain('28 min');
      expect(text).not.toMatch(/sleep|night|water|ml/i);
      cleanup();
    }
  });
  it('asks for one month, never for the weeks behind it', async () => {
    server.asked = [];
    await show('4x2');
    expect(server.asked.filter((p) => p === rollups)).toHaveLength(1);
    expect(server.asked.filter((p) => p.includes('/modules/'))).toEqual([]);
  });
});
