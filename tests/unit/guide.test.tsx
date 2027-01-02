import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MemoryDocuments } from '@adapters/memory/documents';
import { grantable, modules } from '@core/connections/model';
import '@core/guide/open';
import { Tip } from '@core/guide/Tip';
import { guides } from '@core/guide/topics';
import { seenBy, told } from '@core/guide/words';
import { createDefaultPluginRegistry } from '@core/plugins/catalog';
import type { Guide, GuideView, TrifenaPluginManifest } from '@core/plugins/types';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { place } from '../../src/design-system/Beside';
import { Heading } from '../../src/design-system/Primitives';
import { device } from './mount';

const registry = createDefaultPluginRegistry();
const rooms = registry.getAll();
const all: Record<string, Guide> = { ...guides };
beforeAll(async () => {
  for (const room of rooms) if (room.guide) all[room.id] = (await room.guide()).default;
});
afterEach(cleanup);
// jsdom has no layout. A wide screen is all a pane asks for.
window.matchMedia ??= (() => ({
  matches: false,
  addEventListener: () => {},
  removeEventListener: () => {},
})) as never;

const view = (more: Partial<GuideView> = {}): GuideView => ({
  where: 'mine',
  name: 'Garden',
  role: 'owner',
  scope: 'full_edit',
  touch: false,
  on: () => true,
  ...more,
});
/** Everyone a tip may be read by: in each space, with a mouse or a finger, with parts on or off. */
const readers = (['mine', 'circle', 'shared'] as const).flatMap((where) =>
  [true, false].flatMap((touch) => [true, false].map((on) => view({ where, touch, on: () => on }))),
);
const room = (id: string) => rooms.find((r) => r.id === id) as TrifenaPluginManifest;
const tell = (id: string, reader: GuideView) => {
  const [area = '', key = ''] = id.split('.');
  const topic = all[area]?.[key];
  if (!topic) throw Error(`No tip ${id}`);
  return told(topic, reader, room(area));
};
const everything = (id: string, reader: GuideView) => {
  const { what, why, well, seen } = tell(id, reader);
  return [what, why, ...well.flatMap((w) => [w.name, w.words]), seen].filter(Boolean);
};
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((f) =>
    f.isDirectory() ? files(join(dir, f.name)) : /\.tsx$/.test(f.name) ? [join(dir, f.name)] : [],
  );

describe('every lantern has its words', () => {
  it('names a tip that exists, and every tip has a lantern', () => {
    const written = Object.entries(all).flatMap(([area, topics]) =>
      Object.keys(topics).map((key) => `${area}.${key}`),
    );
    const named = new Set<string>();
    const near = new Set<string>();
    for (const file of files('src')) {
      const text = readFileSync(file, 'utf8');
      if (!text.includes('<Tip')) continue;
      const ids = (part: string) =>
        [...part.matchAll(/['"`]([a-z]+\.[a-z]+)['"`]/g)].map(([, id = '']) => id);
      for (const [, one = ''] of text.matchAll(/about=("[^"]+"|\{[^}]+\})/g))
        for (const id of ids(one)) named.add(id);
      // Some headings choose between tips a few lines before they name one.
      for (const id of ids(text)) near.add(id);
    }
    expect([...named].filter((id) => !written.includes(id))).toEqual([]);
    expect(written.filter((id) => !near.has(id))).toEqual([]);
  });
  it('covers every module and every part of the app around them', () => {
    expect(rooms.filter((r) => !r.guide?.length && !r.guide).map((r) => r.id)).toEqual([]);
    for (const r of rooms) expect(all[r.id]?.room, r.id).toBeTruthy();
    for (const area of ['sharing', 'shell', 'studio', 'river', 'rituals', 'forge', 'settings'])
      expect(Object.keys(all[area] ?? {}).length, area).toBeGreaterThan(0);
  });
  it('is short, whole and plain for everyone who may read it', () => {
    for (const [area, topics] of Object.entries(all))
      for (const key of Object.keys(topics))
        for (const reader of readers) {
          const id = `${area}.${key}`;
          const { what, well } = tell(id, reader);
          expect(what.length, id).toBeGreaterThan(20);
          expect(well.length, id).toBeLessThanOrEqual(7);
          for (const line of everything(id, reader)) {
            expect(line, id).not.toMatch(/undefined|null|\[object|—|\s{2}|^\s|\s$/);
            expect(line.length, `${id}: ${line}`).toBeLessThanOrEqual(260);
          }
        }
  });
});

describe('what a tip promises is what the permissions keep', () => {
  it('says “always” for exactly the modules that can never be opened to anyone', () => {
    for (const r of rooms) {
      const said = seenBy(view(), r);
      if (r.derived) expect(said, r.id).toMatch(/worked out on this device/);
      else if (grantable.includes(r.id as never)) expect(said, r.id).toMatch(/until you share/);
      else expect(said, r.id).toMatch(/^Only you, always/);
    }
  });
  it('mentions the room of a circle only where there is one', () => {
    for (const r of rooms.filter((x) => !x.derived && !grantable.includes(x.id as never)))
      expect(/A circle has its own room/.test(seenBy(view(), r)), r.id).toBe(
        (modules as readonly string[]).includes(r.id),
      );
  });
  it('never tells someone in a circle or a shared profile that only they can see it', () => {
    // These stay with the person wherever they stand.
    const own = new Set(['body', 'journal', 'shell', 'studio', 'settings', 'analytics', 'river']);
    for (const [area, topics] of Object.entries(all))
      for (const key of Object.keys(topics))
        for (const where of ['circle', 'shared'] as const)
          if (!own.has(area))
            expect(tell(`${area}.${key}`, view({ where })).seen, `${area}.${key}`).not.toMatch(
              /^Only you/,
            );
  });
  it('changes with the space someone stands in', () => {
    const where = (id: string) =>
      (['mine', 'circle', 'shared'] as const).map((w) => tell(id, view({ where: w })).seen);
    for (const id of [
      'tasks.room',
      'habits.room',
      'sharing.item',
      'sharing.spaces',
      'hearth.wishes',
    ])
      expect(new Set(where(id)).size, id).toBe(3);
    expect(where('tasks.room')[0]).toBe('Only you, until you share something yourself.');
    expect(where('tasks.room')[1]).toContain('Everyone in Garden');
    expect(where('tasks.room')[2]).toContain('Garden opened this to you');
  });
  it('says how far someone may go, in the words of their own access', () => {
    const seen = (scope: GuideView['scope']) =>
      tell('tasks.room', view({ where: 'circle', role: 'viewer', scope })).seen;
    expect(seen('view_only')).toContain('You can look and change nothing');
    expect(seen('summary_only')).toContain('You see totals and nothing behind them');
    expect(seen('contribute')).toContain('You can add things and change your own');
  });
  it('does not promise more than the server keeps', () => {
    const circle = view({ where: 'circle' });
    // The person a wish is for may read the claim from the day the giver chose.
    const wish = everything('hearth.wishes', circle).join(' ');
    expect(wish).toContain('before the day the giver picks');
    expect(wish).not.toMatch(/is never shown|never learns/);
    // Practice in a circle stands in the log of the circle.
    expect(tell('scripture.memory', circle).seen).toContain('kept with the records of the circle');
    expect(tell('sharing.levels', circle).seen).toContain('Whoever started the circle');
  });
});

describe('where the pane goes', () => {
  const pane = { width: 380, height: 300 };
  const screenSize = { width: 1440, height: 900 };
  it('stands below, and above where there is more room', () => {
    expect(place({ top: 100, bottom: 130, left: 300, width: 30 }, pane, screenSize)).toMatchObject({
      above: false,
      top: 140,
      left: 285,
    });
    expect(place({ top: 800, bottom: 830, left: 300, width: 30 }, pane, screenSize)).toMatchObject({
      above: true,
      bottom: 110,
    });
  });
  it('never leaves the screen, and points at its lantern from there', () => {
    for (const left of [0, 200, 1000, 1410]) {
      const at = place({ top: 400, bottom: 430, left, width: 30 }, pane, screenSize);
      expect(at.left).toBeGreaterThanOrEqual(16);
      expect(at.left + pane.width).toBeLessThanOrEqual(1440 - 16);
      expect(at.left + at.from).toBe(left + 15);
      expect(at.most).toBeGreaterThan(0);
    }
  });
});

describe('a lantern', () => {
  const open = async (likes = {}) =>
    (await device(new MemoryDocuments(), { likes, route: '/p/tasks' })).show(
      <Heading kicker="Mine" title="Tasks" tip={<Tip about="tasks.room" name="Tasks" />} />,
    );
  it('opens only when it is asked, says who can see it, and closes again', async () => {
    await open();
    const lamp = screen.getByRole('button', { name: 'About Tasks' });
    expect(lamp.getAttribute('aria-expanded')).toBe('false');
    fireEvent.pointerEnter(lamp);
    fireEvent.focus(lamp);
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(lamp);
    const pane = await screen.findByRole('dialog');
    await waitFor(() => expect(pane.textContent).toContain('Only you, until you share'));
    expect(lamp.getAttribute('aria-expanded')).toBe('true');
    fireEvent.keyDown(pane, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
  it('is gone without a trace when tips are off', async () => {
    const { container } = await open({ tips: false });
    expect(screen.queryByRole('button', { name: /^About/ })).toBeNull();
    expect(container.querySelector('.lamp')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Tasks' })).toBeTruthy();
  });
  it('leaves exactly what it was wrapped around', async () => {
    const there = await device(new MemoryDocuments(), { likes: { tips: false } });
    const { container } = await there.show(
      <Tip about="habits.rest" name="rest">
        <h2>Rest</h2>
      </Tip>,
    );
    expect(container.querySelector('h2')?.parentElement?.className).toBe('');
    expect(container.textContent).toBe('Rest');
    expect(container.querySelector('.lit, button')).toBeNull();
  });
});
