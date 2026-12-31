import { type Item, makeItem, useItems } from '@core/data/items';
import { binned } from '@core/data/save';
import { entityUri, type Reference } from '@core/links/types';
import { featureEnabled } from '@core/plugins/live';
import { useShellStore } from '@core/state/shellStore';
import { wallAt } from '@shared/calendar/zones';
import { type LocalDateString as Day, formatLocalDate as format } from '@shared/dates/localDate';
import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import {
  dragged,
  ending,
  type Happening,
  namesZone,
  partsOf,
  type Reach,
  type RhythmEntry,
  retimed,
  ruleOf,
  shown,
  type ToPlan,
  takeOut,
  timingOf,
} from './engine';

export type Row = Item<RhythmEntry>;

const tick = (changed: () => void) => {
  const timer = window.setInterval(changed, 10_000);
  document.addEventListener('visibilitychange', changed);
  return () => {
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange', changed);
  };
};
/** The day and minute it is now. Everything drawn from it changes once a minute. */
export function useNow(zone: string) {
  const text = useSyncExternalStore(tick, () => {
    const { day, time } = wallAt(Date.now(), zone);
    return `${day} ${time}`;
  });
  const [day = '', time = ''] = text.split(' ');
  return { today: day as Day, now: time };
}

/** Minutes kept for something whose length nobody has said. */
export const unsaid = 30;
export const linkTo = ({ id, uri, pluginId, title }: ToPlan): Reference => ({
  targetPlugin: pluginId,
  targetId: id,
  label: title,
  uri,
  relation: 'references',
});

export function useTime() {
  const model = useItems<RhythmEntry>('rhythm');
  const { profile, mine, space, uid } = model;
  const zone = profile.timezone;
  const { settings, lifeAreas } = model.context('rhythm');
  const parts = partsOf(settings);
  const { countdowns, blocks } = parts;
  const held = model.records.rhythm as Row[] | undefined;
  const rows = useMemo(
    () =>
      shown(
        (held ?? []).filter((r) => !r.deletedAt),
        { countdowns, blocks },
      ),
    [held, countdowns, blocks],
  );
  const circle = !mine && !!space.circle;
  const { pushToast } = useShellStore.getState();
  const newest = (row: Row) => model.repo.find<Row>(`${model.path}/${row.id}`) ?? row;

  /**
   * Changes one day of a series, or everything from a day on. The new record is kept first, so
   * nothing is lost if the second step fails, and one Undo takes both back.
   */
  function divide(
    row: Row,
    of: Day,
    reach: Exclude<Reach, 'all'>,
    make: (e: RhythmEntry) => RhythmEntry,
    say: string,
  ) {
    const { before, after } = takeOut(row.payload, of, reach, {
      uri: entityUri(space.root, 'rhythm', 'items', row.id),
      uid: row.payload.uid ?? `${row.id}@trifena.local`,
      home: zone,
      circle,
    });
    // Nothing would be left of the series, so it is the series that changes.
    if (!before) return model.update(row, make(after), say) ? row.id : undefined;
    const part: Row = {
      ...makeItem(uid, make(after), row.shared),
      ...(row.cap ? { cap: row.cap } : {}),
      ...(row.summarized ? { summarized: true } : {}),
    };
    if (!model.save(part, true)) return undefined;
    const rest: Partial<RhythmEntry> = {
      every: before.every,
      repeatYearly: before.repeatYearly,
      skip: before.skip,
    };
    if (!model.update(row, rest)) {
      void model.save(binned(part, uid), true);
      return undefined;
    }
    const { every, repeatYearly, skip } = row.payload;
    pushToast({
      message: say,
      undoLabel: 'Undo',
      onUndo: () => {
        void model.save(binned(newest(part), uid), true);
        void model.update(newest(row), { every, repeatYearly, skip });
      },
    });
    return part.id;
  }
  return {
    ...model,
    rows,
    zone,
    circle,
    parts,
    lifeAreas,
    flags: {
      week: featureEnabled(settings, 'week'),
      sources: featureEnabled(settings, 'sources'),
      ics: featureEnabled(settings, 'ics'),
    },
    ...useNow(zone),
    divide,
    /**
     * Another start or another length, from a drag or the arrow keys. Of a series only this one
     * moves. Returns the record that holds it now.
     */
    move(h: Happening, to: { day?: Day; time?: string; minutes?: number }) {
      const row = rows.find((r) => r.id === h.id);
      if (!row || !model.canEdit(row)) return undefined;
      const timing = dragged(h, to, zone);
      const at = (e: RhythmEntry) => retimed(e, timing, zone, namesZone(circle, row.payload));
      const say = `${row.payload.title} moved`;
      if (ruleOf(row.payload)) return divide(row, h.of, 'one', at, `${say}, only this time`);
      return model.update(row, at(row.payload), say) ? row.id : undefined;
    },
    /** Sets hours aside for something of another room. The block links back to it. */
    plan(it: ToPlan, day: Day, time: string) {
      const block: RhythmEntry = {
        kind: 'timeblock',
        title: it.title,
        date: day,
        time,
        durationMins: it.minutes ?? unsaid,
        body: '',
        tags: it.tags,
        links: [linkTo(it)],
        activity: {},
      };
      const made = makeItem(uid, retimed(block, timingOf(block), zone, circle), !mine);
      if (!model.save(made, true)) return;
      pushToast({
        message: `${it.title}: ${format(day, undefined, { weekday: 'long' })} at ${time}`,
        tone: 'positive',
        undoLabel: 'Undo',
        onUndo: () => void model.save(binned(newest(made), uid), true),
      });
    },
    leaveOut(row: Row, of: Day) {
      const skip = [...new Set([...(row.payload.skip ?? []), of])].sort();
      return model.update(row, { skip }, 'This one is left out');
    },
    endBefore(row: Row, last: Day) {
      const { every, repeatYearly, skip } = ending(row.payload, last);
      return model.update(row, { every, repeatYearly, skip }, 'The series ends before this day');
    },
  };
}
export type Model = ReturnType<typeof useTime>;

/**
 * Single letters for a room, as everywhere else. They wait while someone types or a sheet is open.
 * After `g` the shell expects the name of a room, so the next letter is left to it.
 */
export function useKeys(keys: Record<string, (() => void) | false | undefined>) {
  const latest = useRef(keys);
  latest.current = keys;
  useEffect(() => {
    let chord = 0;
    const press = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest('input, textarea, select, [contenteditable], [role=dialog]')) return;
      if ([...document.querySelectorAll('[role=dialog]')].some((d) => d.getClientRects().length))
        return;
      const key = e.key.toLowerCase();
      const after = chord;
      chord = key === 'g' ? e.timeStamp : 0;
      if (after && e.timeStamp - after < 900) return;
      const run = latest.current[key];
      if (!run) return;
      e.preventDefault();
      run();
    };
    document.addEventListener('keydown', press, true);
    return () => document.removeEventListener('keydown', press, true);
  }, []);
}
/** j and k go from one row to the next, wherever rows are marked. */
export function stepFocus(by: 1 | -1) {
  const stops = [...document.querySelectorAll<HTMLElement>('[data-row]')].filter(
    (el) => el.getClientRects().length,
  );
  const at = stops.indexOf(document.activeElement as HTMLElement);
  stops[at < 0 ? 0 : Math.min(stops.length - 1, Math.max(0, at + by))]?.focus();
}
