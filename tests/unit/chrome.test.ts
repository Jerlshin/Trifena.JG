import { arrived, type Stance, type Stir, stir } from '@core/layout/chrome';
import { describe, expect, it } from 'vitest';

const after = (from: Stance, ...events: Stir[]) => events.reduce(stir, from);
const home = arrived(true);
const room = arrived(false);

describe('the bars', () => {
  it('stand open at the top of Home, and leave the dock as a thread inside a room', () => {
    expect(home).toEqual({ sky: true, dock: true, underBar: false, near: false, writing: false });
    expect(room).toEqual({ sky: true, dock: false, underBar: false, near: false, writing: false });
  });
  it('clears the returning bar only while Home is scrolled', () => {
    const scrolled = after(home, { is: 'underBar' }, { is: 'down' }, { is: 'sky' });
    expect(scrolled.underBar).toBe(true);
    expect(after(scrolled, { is: 'top', stands: true })).toEqual(home);
    expect(after(scrolled, { is: 'arrive', stands: false })).toEqual(room);
  });
  it('both go when someone reads on, and only the sky answers a move upwards', () => {
    expect(after(home, { is: 'down' })).toMatchObject({ sky: false, dock: false });
    expect(after(home, { is: 'down' }, { is: 'up' })).toMatchObject({ sky: true, dock: false });
  });
  it('a pause brings the dock back after a move upwards, never over what is being read', () => {
    const pause = { is: 'pause', stands: true } as const;
    expect(after(home, { is: 'down' }, pause).dock).toBe(false);
    expect(after(home, { is: 'down' }, { is: 'up' }, pause).dock).toBe(true);
    expect(after(room, { is: 'up' }, { is: 'pause', stands: false }).dock).toBe(false);
  });
  it('a finger has no edge to rest on, so the dock answers a move upwards at once', () => {
    const reading = after(home, { is: 'down' });
    expect(after(reading, { is: 'up', finger: true })).toMatchObject({ sky: true, dock: true });
    const writing = after(home, { is: 'write' });
    expect(after(writing, { is: 'up', finger: true })).toBe(writing);
    expect(after(writing, { is: 'rest' })).toBe(writing);
    const done = after(writing, { is: 'lift', calm: false });
    expect(done.dock).toBe(false);
    expect(after(done, { is: 'rest' })).toMatchObject({ sky: true, dock: true });
  });
  it('stay away for as long as someone writes, unless they are called', () => {
    const writing = after(home, { is: 'write' });
    expect(writing).toMatchObject({ sky: false, dock: false, writing: true });
    expect(after(writing, { is: 'up' }, { is: 'top', stands: true })).toBe(writing);
    expect(after(writing, { is: 'pause', stands: true })).toBe(writing);
    expect(after(writing, { is: 'sky' }).sky).toBe(true);
    expect(after(writing, { is: 'call' }).dock).toBe(true);
    expect(after(writing, { is: 'lift', calm: true })).toMatchObject({ sky: true, writing: false });
    expect(after(writing, { is: 'lift', calm: false }).sky).toBe(false);
  });
  it('the dock comes with the mouse and leaves with it, without forgetting how it stood', () => {
    const near = after(room, { is: 'near' });
    expect(near).toMatchObject({ near: true, dock: false });
    expect(after(near, { is: 'far' })).toEqual(room);
    expect(after(room, { is: 'call' }, { is: 'leave', calm: false }).dock).toBe(false);
    expect(after(home, { is: 'leave', calm: true }).dock).toBe(true);
  });
  it('another page begins from its own start, with the mouse where it is', () => {
    expect(after(home, { is: 'down' }, { is: 'near' }, { is: 'arrive', stands: false })).toEqual({
      ...room,
      near: true,
    });
  });
  it('hands back the same object when nothing changed, so a scroll draws nothing', () => {
    expect(stir(home, { is: 'up' })).toBe(home);
    expect(stir(room, { is: 'far' })).toBe(room);
  });
});
