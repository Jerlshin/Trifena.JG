import { formatLocalDate as format } from '@shared/dates/localDate';
import type { WidgetSize } from '@shared/schemas/base';
import { useRef } from 'react';
import { Action } from '../../design-system/Primitives';
import { Ring } from '../../design-system/Ring';
import { Empty } from '../../design-system/Surface';
import { anchorOf, days, type Entry, groups, tally, upNext } from './engine';
import { Lead } from './Lead';
import { Row } from './Row';
import { Cheers, Pulse } from './Together';
import { beadsOf, Tray } from './Tray';
import { type Model, useDay, useHabits } from './useHabits';

/**
 * The next few. What was just kept stays where it is until all of these are done, so a second tap
 * never lands on another habit, and a wrong one can be taken back where it happened.
 */
function useWindow(rows: Entry[], room: number, model: Model, order: Entry[]) {
  const held = useRef<{ of: string; ids: string[] }>({ of: '', ids: [] });
  const { date, space, follows } = model;
  const open = (h: Entry) => ['open', 'part'].includes(model.pointOf(h, date).state);
  // Chosen again once the marks of this month have arrived.
  const of = `${space.root} ${date} ${room} ${rows.length} ${follows}`;
  const known = held.current.ids.flatMap((id) => order.find((h) => h.id === id) ?? []);
  if (held.current.of !== of || !known.some(open)) {
    // Kept ones fill the places that are left, for a change of mind after a reload.
    const first = [...order.filter(open), ...order.filter((h) => !open(h))].slice(0, room);
    const next = order.filter((h) => first.includes(h));
    held.current = { of, ids: next.map((h) => h.id) };
    return next;
  }
  return known;
}

export default function Widget({
  config,
  size = '2x1',
}: {
  config?: Record<string, unknown>;
  size?: WidgetSize;
} = {}) {
  const today = useDay();
  const model = useHabits(today);
  const { space, mine, active, marks, frame, navigate, spaces, lowBattery } = model;
  const partner = spaces.find(
    (s) => s.root.startsWith('users/') && s.role !== 'owner' && s.scopes.habits !== 'private',
  );
  const title =
    typeof config?.label === 'string' && config.label ? config.label : 'Today’s Habits & Momentum';
  const only = typeof config?.filter === 'string' ? config.filter.toLowerCase() : '';
  const rows = only ? active.filter((h) => anchorOf(h).toLowerCase() === only) : active;
  const asks = rows.filter((h) => !['none', 'break'].includes(model.pointOf(h, today).state));
  const now = model.on('anchors') ? model.part : undefined;
  const order = groups(asks, now).flatMap((g) => g.rows);
  const room = lowBattery ? 1 : size === '2x2' ? 6 : 3;
  const shown = useWindow(asks, room, model, order);
  const go = () => navigate('/p/habits');
  const open = (h: Entry) => navigate(`/p/habits/item/${h.id}`);
  const day = tally(rows, today, marks, frame);
  const wide = size === '4x1' || size === '4x2';
  const range = days(today, 14);

  function body() {
    if (!model.canLog) return <Pulse model={model} root={space.root} title={space.title} />;
    if (!rows.length) return <Empty>Give one small ritual a place in your day.</Empty>;
    if (size === '1x1')
      return (
        <Lead
          model={{ ...model, day, active: rows }}
          next={upNext(asks, today, marks, frame, now)}
          size={76}
        />
      );
    if (wide) {
      const shares = range.map((d) => tally(rows, d, marks, frame));
      const kept = shares.filter((s) => s.total && s.kept === s.total).length;
      return (
        <>
          <p>
            {kept} of the last 14 days with everything kept. Today {day.kept} of {day.total}.
          </p>
          <ul className="habit-fortnight">
            {range.map((d, i) => {
              const s = shares[i];
              const says = s?.total ? `${s.kept} of ${s.total}` : 'Nothing planned';
              return (
                <li key={d} title={`${format(d)}: ${says}`}>
                  <Ring size={32} value={s?.ratio ?? 0} />
                  <span aria-hidden="true">{Number(d.slice(8))}</span>
                  <span className="sr-only">
                    {format(d)}: {says}
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      );
    }
    const list = shown.map((h) => <Row key={h.id} h={h} d={today} model={model} open={open} />);
    return (
      <>
        <div className="line one-row habit-sum">
          <Tray
            beads={beadsOf({ ...model, active: rows })}
            next={upNext(asks, today, marks, frame, now)?.id}
            ratio={day.ratio ?? 0}
            size={60}
          />
          <p className="grow">
            {day.total
              ? day.kept === day.total
                ? 'That is today.'
                : `${day.kept} of ${day.total} kept`
              : 'Nothing is planned today.'}
            {day.resting > 0 && <small className="quiet">{day.resting} resting</small>}
          </p>
        </div>
        {size === '2x2' && model.on('anchors')
          ? groups(shown, now).map((g) => (
              <section key={g.anchor} aria-label={g.anchor}>
                <h3 className="eyebrow">{g.anchor}</h3>
                {list.filter((_, i) => g.rows.includes(shown[i] as Entry))}
              </section>
            ))
          : list.length > 0 && <div>{list}</div>}
      </>
    );
  }
  return (
    <div className="widget stack tracking-widget">
      <h2>{title}</h2>
      {body()}
      {mine && partner && size !== '1x1' && (
        <Pulse model={model} root={partner.root} title={partner.title} />
      )}
      {mine && size !== '1x1' && <Cheers model={model} />}
      <Action onClick={go}>Open habits</Action>
    </div>
  );
}
