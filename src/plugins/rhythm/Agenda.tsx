import { parseEntityUri } from '@core/links/types';
import type { CaptureCandidate, TimelineEvent } from '@core/plugins/types';
import { type Days, useDays } from '@core/river/gather';
import { useShellStore } from '@core/state/shellStore';
import { PluginIcon } from '@core/ui/Icon';
import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  formatLocalDate as format,
  getWeekStartLocalDate,
  listDaysLocalDate as list,
} from '@shared/dates/localDate';
import { ChevronLeft, ChevronRight, Repeat2 } from 'lucide-react';
import { type ReactNode, useRef, useState } from 'react';
import { Dated } from '../../design-system/Dated';
import { Action } from '../../design-system/Primitives';
import { Empty } from '../../design-system/Surface';
import {
  clockAt,
  crossing,
  freeOn,
  type Happening,
  happeningsIn,
  isOver,
  kinds,
  laterDay,
  lengthWords,
  minuteOf,
  ruleOf,
  thereWords,
  timeWords,
  untilWords,
} from './engine';
import type { Start } from './Form';
import type { Model, Row } from './useTime';

/** What other rooms say about a stretch of days. Not mounted at all where that part is off. */
function Asked({
  from,
  to,
  children,
}: {
  from: Day;
  to: Day;
  children: (days: Days | undefined) => ReactNode;
}) {
  return children(useDays({ startDate: from, endDate: to }, true));
}
export function Sources({
  model,
  from,
  to,
  children,
}: {
  model: Model;
  from: Day;
  to: Day;
  children: (days: Days | undefined) => ReactNode;
}) {
  if (!model.flags.sources) return children(undefined);
  return (
    <Asked from={from} to={to}>
      {children}
    </Asked>
  );
}
/** Plans and marked days of other rooms. What was logged belongs to The River. */
export const plansOf = (days: Days | undefined, today: Day, off: ReadonlySet<string>) =>
  (days?.events ?? []).filter(
    (e) =>
      e.pluginId !== 'rhythm' &&
      !off.has(e.pluginId) &&
      (e.kind === 'schedule' || e.kind === 'milestone' || e.date > today),
  );

/** One line of text for the whole room, read by the same rules as everywhere else. */
export function Quick({ model, added }: { model: Model; added: (day: Day) => void }) {
  const [text, type] = useState('');
  const [reader, load] = useState<typeof import('./capture')>();
  if (!model.canAdd) return null;
  const { today, zone, weekStart, index, circle, profile } = model;
  const wake = () => {
    if (!reader) void import('./capture').then((m) => load(m));
  };
  const read = (raw: string): CaptureCandidate | null => {
    const about = {
      today,
      timezone: zone,
      currency: profile.displayCurrency,
      spaceType: circle ? 'circle' : 'personal',
      weekStart,
      index,
    } as const;
    // Typed in this room, any line is meant as an event.
    return reader?.match(raw, about) ?? reader?.match(`event ${raw}`, about) ?? null;
  };
  const found = text.trim() ? read(text) : null;
  return (
    <form
      className="stack tight"
      onSubmit={(e) => {
        e.preventDefault();
        if (!found || !reader) return;
        void reader.commit(model.context('rhythm'), found.parsedPayload).then((result) => {
          const { pushToast } = useShellStore.getState();
          if (!result.ok) return pushToast({ message: result.why, tone: 'warning' });
          type('');
          pushToast({
            message: `Saved: ${result.label}`,
            tone: 'positive',
            ...(result.undo ? { undoLabel: 'Undo', onUndo: result.undo } : {}),
          });
          added((found.parsedPayload as { day: Day }).day);
        });
      }}
    >
      <div className="line one-row">
        <input
          className="input grow"
          aria-label="Write an event in one line"
          placeholder="lunch with Sam tomorrow 12:30"
          maxLength={300}
          value={text}
          onFocus={wake}
          onChange={(e) => {
            wake();
            type(e.target.value);
          }}
        />
        <Action type="submit" tone="primary" disabled={!found}>
          Add
        </Action>
      </div>
      <div className="chips" aria-live="polite">
        {found && (
          <>
            <strong>{found.previewTitle}</strong>
            {found.previewChips.map((chip) => (
              <span key={chip.label} className={`pill ${chip.tone ?? ''}`}>
                {chip.label}
              </span>
            ))}
          </>
        )}
      </div>
    </form>
  );
}

export function Slot({
  h,
  day = h.day,
  beside = [],
  phase,
  open,
}: {
  h: Happening;
  /** Over already, or going on just now. */
  phase?: 'over' | 'now';
  /** The day it is listed under, for something that began earlier. */
  day?: Day;
  beside?: Happening[];
  open: (h: Happening) => void;
}) {
  const { kind, title, place, body } = h.entry;
  const [other, ...more] = beside;
  const [begin, end] = timeWords(h, day).split('–');
  const length = h.minutes > 0 && day === h.day && lengthWords(h.minutes);
  const notes = [
    h.endDay > h.day && (!h.time || h.minutes > 1440) && `until ${format(h.endDay)}`,
    thereWords(h, undefined),
    place,
    other && `Overlaps with ${other.entry.title}${more.length ? ` and ${more.length} more` : ''}`,
  ].filter(Boolean);
  return (
    <button
      type="button"
      className="slot"
      data-kind={kind}
      data-phase={phase}
      data-row
      // The length of a block follows its minutes, within what a list can hold.
      style={{ minHeight: `${Math.min(7, 3 + h.minutes / 60)}rem` }}
      onClick={() => open(h)}
    >
      <span className="slot-time">
        <span className="sr-only">
          {timeWords(h, day)} {length}
        </span>
        <span aria-hidden="true">{begin}</span>
        {end && <small aria-hidden="true">–{end}</small>}
      </span>
      <span className="slot-name">
        <strong>{title}</strong>
        <small>
          {ruleOf(h.entry) && (
            <>
              <Repeat2 size={13} aria-hidden="true" />
              <span className="sr-only">Repeats · </span>
            </>
          )}
          {length && <span aria-hidden="true">{length} · </span>}
          {notes.length ? notes.join(' · ') : body.split('\n')[0] || kinds[kind]}
        </small>
      </span>
    </button>
  );
}
/** Opens something in the room it belongs to. */
export function visit(model: Model, event: TimelineEvent) {
  const { pluginId, id } = parseEntityUri(event.uri) ?? event;
  if (model.index.some((i) => i.id === id && i.pluginId === pluginId)) model.jump({ id, pluginId });
  else model.navigate(event.routePath);
}
/** Something from another room. It opens there and cannot be moved from here. */
export function Guest({ model, event }: { model: Model; event: TimelineEvent }) {
  const manifest = model.registry.getById(event.pluginId);
  return (
    <button type="button" className="slot guest" data-row onClick={() => visit(model, event)}>
      <span className="slot-time">{event.at ?? (event.endDate ? 'All day' : '')}</span>
      <span className="slot-name">
        <span>{event.title}</span>
        <small>
          {manifest && <PluginIcon name={manifest.icon} className="module-icon" />}
          {[
            manifest?.displayName,
            event.minutes && lengthWords(event.minutes),
            event.endDate && `until ${format(event.endDate as Day)}`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </small>
      </span>
    </button>
  );
}

/** Everything of one day in order of the clock, with the free hours between. */
export function DayRows({
  model,
  day,
  own,
  guests,
  open,
  add: create,
}: {
  model: Model;
  day: Day;
  own: Happening[];
  guests: TimelineEvent[];
  open: (h: Happening) => void;
  add?: (start: Start) => void;
}) {
  const { today, now } = model;
  // What has passed today is no longer free.
  const from = day === today ? Math.max(480, Math.ceil(minuteOf(now) / 15) * 15) : 480;
  const free = day < today ? [] : freeOn(day, own, { from });
  const phase = (h: Happening) => {
    if (isOver(h, today, now)) return 'over';
    if (h.day < today && h.endDay >= today) return 'now';
    return h.time && h.day === today && h.time <= now ? 'now' : undefined;
  };
  const rows: { at: string; key: string; row: ReactNode }[] = [
    ...own.map((h) => ({
      at: h.day < day ? '' : (h.time ?? ''),
      key: `${h.id} ${h.of}`,
      row: <Slot h={h} day={day} beside={crossing(h, own)} phase={phase(h)} open={open} />,
    })),
    ...guests.map((event) => ({
      at: event.at ?? '~',
      key: event.uri + event.id + event.date + event.title,
      row: <Guest model={model} event={event} />,
    })),
    ...free.map((gap) => ({
      at: clockAt(gap.from),
      key: `free ${gap.from}`,
      row: (
        <Free
          from={clockAt(gap.from)}
          to={clockAt(gap.to)}
          add={create && (() => create({ day, time: clockAt(gap.from), minutes: 60 }))}
        />
      ),
    })),
  ].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  return (
    <div className="time-thread">
      {rows.map(({ key, row }) => (
        <div key={key}>{row}</div>
      ))}
    </div>
  );
}
function Free({ from, to, add }: { from: string; to: string; add?: () => void }) {
  const words = `Free ${from}–${to}`;
  return add ? (
    <button type="button" className="free" aria-label={`${words}. Add something`} onClick={add}>
      {words}
    </button>
  ) : (
    <p className="free">{words}</p>
  );
}

/** Seven days to choose from. A swipe or the arrows bring the next seven. */
export function Strip({
  model,
  chosen,
  own,
  choose,
}: {
  model: Model;
  chosen: Day;
  own: Happening[];
  choose: (day: Day) => void;
}) {
  const { today, weekStart } = model;
  const first = getWeekStartLocalDate(chosen, weekStart);
  const start = useRef<{ x: number; y: number } | undefined>(undefined);
  const days = list(first, add(first, 6));
  return (
    <div className="week-strip">
      <Action tone="ghost" aria-label="Week before" onClick={() => choose(add(chosen, -7))}>
        <ChevronLeft size={18} aria-hidden="true" />
      </Action>
      <div
        className="strip day-strip"
        onTouchStart={(e) => {
          const touch = e.touches[0];
          start.current = touch && { x: touch.clientX, y: touch.clientY };
        }}
        onTouchEnd={(e) => {
          const touch = e.changedTouches[0];
          const from = start.current;
          start.current = undefined;
          if (!touch || !from) return;
          const [x, y] = [touch.clientX - from.x, touch.clientY - from.y];
          if (Math.abs(x) > 48 && Math.abs(x) > 2 * Math.abs(y))
            choose(add(chosen, x < 0 ? 7 : -7));
        }}
      >
        {days.map((day) => {
          const count = own.filter((h) => h.day <= day && h.endDay >= day).length;
          return (
            <button
              key={day}
              type="button"
              className="day-key"
              aria-pressed={day === chosen}
              aria-current={day === today ? 'date' : undefined}
              onClick={() => choose(day)}
            >
              <span className="sr-only">
                {format(day, undefined, { dateStyle: 'full' })}, {count || 'no'}{' '}
                {count === 1 ? 'entry' : 'entries'}
              </span>
              <span aria-hidden="true">{format(day, undefined, { weekday: 'narrow' })}</span>
              <strong aria-hidden="true">{Number(day.slice(8))}</strong>
              <span className="marks" aria-hidden="true">
                {Array.from({ length: Math.min(3, count) }, (_, i) => (
                  <i key={`${day} ${i}`} />
                ))}
              </span>
            </button>
          );
        })}
      </div>
      <Action tone="ghost" aria-label="Week after" onClick={() => choose(add(chosen, 7))}>
        <ChevronRight size={18} aria-hidden="true" />
      </Action>
    </div>
  );
}

function nextWords(h: Happening, today: Day, now: string) {
  const words = untilWords(h, today, now);
  return /^(Now|Going)/.test(words) ? words : `Next · ${words}`;
}
/** How many days the list holds at first, and how many more each time. */
export const stretch = 28;
export function Agenda({
  model,
  rows,
  days: found,
  guests,
  from,
  to,
  choose,
  more,
  open,
  create,
  bringIn,
}: {
  model: Model;
  /** What the filter leaves over. */
  rows: Row[];
  days?: Days;
  guests: TimelineEvent[];
  from: Day;
  to: Day;
  choose: (day: Day) => void;
  more: () => void;
  open: (h: Happening) => void;
  create?: (start: Start) => void;
  /** Opens the import. Missing where calendar files are switched off. */
  bringIn?: () => void;
}) {
  const { today, now, zone, weekStart } = model;
  const week = getWeekStartLocalDate(from, weekStart);
  const own = happeningsIn(rows, week < from ? week : from, to, zone);
  const next = happeningsIn(model.rows, today, add(today, 60), zone).find(
    (h) => h.entry.kind !== 'countdown' && !isOver(h, today, now),
  );
  const days = new Map<Day, { own: Happening[]; guests: TimelineEvent[] }>();
  const at = (day: Day) => {
    const known = days.get(day) ?? { own: [], guests: [] };
    days.set(day, known);
    return known;
  };
  /** The day it is listed under, and today as well while it is still going on. */
  const under = (first: Day, last: Day) => {
    if (last < from || first > to) return [];
    const begins = first < from ? from : first;
    return begins < today && last >= today && today <= to ? [begins, today] : [begins];
  };
  if (today >= from && today <= to) at(today);
  for (const h of own) for (const day of under(h.day, h.endDay)) at(day).own.push(h);
  for (const e of guests)
    for (const day of under(e.date as Day, (e.endDate ?? e.date) as Day)) at(day).guests.push(e);
  const listed = [...days].sort(([a], [b]) => a.localeCompare(b));
  const nothing = listed.every(([, d]) => !d.own.length && !d.guests.length);
  return (
    <>
      <Strip model={model} chosen={from} own={own} choose={choose} />
      {next && from === today && (
        <button type="button" className="leaf next-up" data-row onClick={() => open(next)}>
          <span className="eyebrow">{nextWords(next, today, now)}</span>
          <span className="lead">{next.entry.title}</span>
          <span className="quiet">
            {[
              next.day > today ? format(next.day) : '',
              timeWords(next, laterDay(next.day, today)),
              next.entry.place,
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </button>
      )}
      <div className="rhythm-days">
        {!!found?.missing.length && (
          <p className="quiet">
            Not shown, because they did not answer: {found.missing.join(', ')}.
          </p>
        )}
        {nothing ? (
          <Empty motif="boat">
            <h2>{rows.length ? 'Open days ahead.' : 'An open week.'}</h2>
            <p>
              {rows.length
                ? `Nothing between ${format(from)} and ${format(to)}.`
                : 'Write a line above, or start with an event.'}
            </p>
            <div className="controls">
              {create && (
                <Action tone="tonal" onClick={() => create({ day: from })}>
                  New event
                </Action>
              )}
              {!rows.length && bringIn && <Action onClick={bringIn}>Import a calendar file</Action>}
            </div>
          </Empty>
        ) : (
          listed.map(([day, d]) => (
            <Dated key={day} day={day} today={today}>
              {d.own.length || d.guests.length ? (
                <DayRows
                  model={model}
                  day={day}
                  own={d.own}
                  guests={d.guests}
                  open={open}
                  add={create}
                />
              ) : (
                <p className="quiet">Nothing planned today.</p>
              )}
            </Dated>
          ))
        )}
        <div className="line">
          <Action tone="ghost" onClick={() => choose(add(from, -stretch))}>
            Four weeks earlier
          </Action>
          <Action tone="ghost" onClick={more}>
            Four more weeks
          </Action>
        </div>
      </div>
    </>
  );
}
