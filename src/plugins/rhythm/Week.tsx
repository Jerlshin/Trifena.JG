import type { TimelineEvent } from '@core/plugins/types';
import type { Days } from '@core/river/gather';
import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  formatLocalDate as format,
  getWeekStartLocalDate,
  listDaysLocalDate as list,
} from '@shared/dates/localDate';
import { CalendarPlus, ChevronLeft, ChevronRight } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import type { Kind as Look } from '../../design-system/geometry';
import { Action } from '../../design-system/Primitives';
import { type AllDay, type Block, WeekGrid } from '../../design-system/WeekGrid';
import { visit } from './Agenda';
import {
  clockAt,
  crossing,
  type Happening,
  happeningsIn,
  isWide,
  laterDay,
  lengthWords,
  minuteOf,
  minutesBetween,
  nextOf,
  roomFor,
  spanWords,
  type ToPlan,
  toPlan,
} from './engine';
import type { Start } from './Form';
import { linkTo, type Model, type Row, unsaid } from './useTime';

/** One step back or on, with what is shown between the two arrows. */
export function Turn({
  words,
  step,
  back,
  on,
  home,
}: {
  words: string;
  /** What one step is: "week", "month" or "quarter". */
  step: string;
  back: () => void;
  on: () => void;
  /** Back to now. Missing where now is on screen already. */
  home?: () => void;
}) {
  return (
    <div className="line time-turn">
      <h2>{words}</h2>
      {home && (
        <Action tone="ghost" onClick={home}>
          This {step}
        </Action>
      )}
      <Action tone="ghost" aria-label={`Previous ${step}`} onClick={back}>
        <ChevronLeft size={18} aria-hidden="true" />
      </Action>
      <Action tone="ghost" aria-label={`Next ${step}`} onClick={on}>
        <ChevronRight size={18} aria-hidden="true" />
      </Action>
    </div>
  );
}

const keyOf = (h: Happening) => `${h.id} ${h.of}`;
const guestKey = (e: TimelineEvent) => `${e.uri} ${e.id} ${e.date} ${e.title}`;
/** What each drawing means, for the kinds that are on screen. */
export const meanings = {
  solid: 'Events',
  outline: 'Time blocks',
  hatched: 'Other rooms',
} as const;
export const lookOf = (h: Happening): Look => (h.entry.kind === 'timeblock' ? 'outline' : 'solid');

/** The days a week view asks other rooms about. Near today that includes what is still to be done. */
export function aroundWeek(first: Day, today: Day): { from: Day; to: Day } {
  const last = add(first, 6);
  const [before, after] = [add(today, -14), add(today, 13)];
  if (last < before || first > after) return { from: first, to: last };
  return { from: first < before ? first : before, to: laterDay(last, after) };
}

export function Week({
  model,
  rows,
  guests,
  from,
  choose,
  open,
  create,
  held,
}: {
  model: Model;
  rows: Row[];
  guests: TimelineEvent[];
  from: Day;
  choose: (day: Day) => void;
  open: (h: Happening) => void;
  create?: (start: Start) => void;
  /** A task on its way from the list beside. */
  held?: ToPlan;
}) {
  const { today, now, zone, weekStart } = model;
  const first = getWeekStartLocalDate(from, weekStart);
  const last = add(first, 6);
  const days = list(first, last);
  const own = happeningsIn(rows, first, last, zone);
  const editable = new Set(rows.filter((r) => model.canEdit(r)).map((r) => r.id));
  const happenings = new Map(own.map((h) => [keyOf(h), h]));
  const visiting = guests.filter((e) => e.date <= last && (e.endDate ?? e.date) >= first);
  const visitors = new Map(visiting.map((e) => [guestKey(e), e]));

  const blocks: Block[] = [
    ...own
      .filter((h) => !isWide(h))
      .map((h) => ({
        id: keyOf(h),
        title: h.entry.title,
        day: h.day,
        from: minuteOf(h.time ?? '00:00'),
        to: minuteOf(h.time ?? '00:00') + h.minutes,
        kind: lookOf(h),
        note: h.entry.place,
        fixed: !editable.has(h.id),
      })),
    ...visiting
      .filter((e) => e.at && (!e.endDate || e.endDate === e.date))
      .map((e) => ({
        id: guestKey(e),
        title: e.title,
        day: e.date as Day,
        from: minuteOf(e.at ?? '00:00'),
        to: minuteOf(e.at ?? '00:00') + (e.minutes ?? 0),
        kind: 'hatched' as const,
        fixed: true,
      })),
  ];
  const allDay: AllDay[] = [
    ...own
      .filter(isWide)
      .map((h) => ({ id: keyOf(h), title: h.entry.title, from: h.day, to: h.endDay })),
    ...visiting
      .filter((e) => !e.at || (e.endDate && e.endDate > e.date))
      .map((e) => ({
        id: guestKey(e),
        title: e.title,
        from: e.date as Day,
        ...(e.endDate ? { to: e.endDate as Day } : {}),
        kind: 'outline' as const,
      })),
  ];

  // A day moved out of a series is a new record, and the keyboard goes on with that one.
  const landed = useRef<string>(undefined);
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const id = landed.current;
    if (!id || document.activeElement !== document.body) return;
    const next = [...(box.current?.querySelectorAll<HTMLElement>('[data-block]') ?? [])].find((b) =>
      b.dataset.block?.startsWith(`${id} `),
    );
    if (!next) return;
    landed.current = undefined;
    next.focus();
  });
  // Which way the days went, so they come in from that side.
  const [shown, show] = useState({ first, way: '' });
  if (shown.first !== first) show({ first, way: first > shown.first ? 'on' : 'back' });

  return (
    <section className="time-week stack" aria-label={`Week of ${format(first)}`} ref={box}>
      <Turn
        words={spanWords(first, last, today)}
        step="week"
        back={() => choose(add(from, -7))}
        on={() => choose(add(from, 7))}
        home={today < first || today > last ? () => choose(today) : undefined}
      />
      <div key={first} className="week-turn" data-way={shown.way}>
        <WeekGrid
          label={`Week of ${format(first)}`}
          finding={weekWords(own, first, today)}
          days={days}
          today={today}
          now={minuteOf(now)}
          blocks={blocks}
          allDay={allDay}
          kinds={Object.fromEntries(
            Object.entries(meanings).filter(([kind]) => blocks.some((b) => b.kind === kind)),
          )}
          open={(id) => {
            const [h, e] = [happenings.get(id), visitors.get(id)];
            if (h) open(h);
            else if (e) visit(model, e);
          }}
          create={
            create &&
            ((day, a, b) => create({ day, time: clockAt(a), minutes: b - a, kind: 'event' }))
          }
          move={(id, day, a, b) => {
            const h = happenings.get(id);
            if (h) landed.current = model.move(h, { day, time: clockAt(a), minutes: b - a });
          }}
          arriving={
            held && {
              title: held.title,
              minutes: held.minutes ?? unsaid,
              place: (day, at) => model.plan(held, day, clockAt(at)),
            }
          }
        />
      </div>
    </section>
  );
}
/** The week in one sentence: how much is booked, and the first thing that crosses another. */
function weekWords(own: Happening[], first: Day, today: Day) {
  if (!own.length) return 'An open week.';
  const minutes = minutesBetween(own, first, add(first, 6));
  const clash = own.find((h) => h.endDay >= today && crossing(h, own).length);
  const [other] = clash ? crossing(clash, own) : [];
  return [
    `${own.length} ${own.length === 1 ? 'entry' : 'entries'}${minutes ? `, ${lengthWords(minutes)} planned` : ''}.`,
    clash &&
      other &&
      `${clash.entry.title} and ${other.entry.title} overlap on ${format(clash.day, undefined, { weekday: 'long' })}.`,
  ]
    .filter(Boolean)
    .join(' ');
}

/**
 * What other rooms want done, to be given its hours. A row can be dragged into the week. The button
 * does the same without a mouse and opens the form at the next hour with room for it.
 */
export function Plan({
  model,
  days: found,
  from,
  hold,
  create,
}: {
  model: Model;
  days?: Days;
  from: Day;
  hold: (it: ToPlan | undefined) => void;
  create: (start: Start) => void;
}) {
  const { today, now, zone, weekStart, rows } = model;
  const [all, showAll] = useState(false);
  const tasks = toPlan(found?.events ?? []);
  if (!tasks.length) return null;
  const first = getWeekStartLocalDate(from, weekStart);
  // From the week on screen, but never from a day that has passed.
  const start = laterDay(first, today);
  const week = list(start, add(start, 13));
  const own = happeningsIn(rows, start, add(start, 13), zone);
  const planned = new Map(
    rows
      .filter((r) => r.payload.kind === 'timeblock')
      .map((r) => ({ r, h: nextOf(r, today, zone, now) }))
      .filter(({ h }) => h.endDay >= today)
      .flatMap(({ r, h }) => r.payload.links.map((l) => [l.uri ?? l.targetId, h] as const)),
  );
  const most = 6;
  return (
    <section className="record-block" aria-label="To plan">
      <h2 className="eyebrow">To plan</h2>
      <p className="quiet">Drag one into the week, or let Trifena find the next free hour.</p>
      <ul className="to-plan">
        {(all ? tasks : tasks.slice(0, most)).map((it) => {
          const h = planned.get(it.uri) ?? planned.get(it.id);
          const room = roomFor(it.minutes ?? unsaid, week, own, { today, now });
          return (
            <li
              key={`${it.uri} ${it.due}`}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData('text/plain', it.title);
                e.dataTransfer.effectAllowed = 'copy';
                hold(it);
              }}
              onDragEnd={() => hold(undefined)}
            >
              <span className="grow">
                <strong dir="auto">{it.title}</strong>
                <small>
                  {h
                    ? `Planned ${format(h.day, undefined, { weekday: 'short' })} ${h.time ?? ''}`
                    : [
                        it.due < today
                          ? `was due ${format(it.due, undefined, { day: 'numeric', month: 'short' })}`
                          : it.due === today
                            ? 'due today'
                            : `due ${format(it.due, undefined, { weekday: 'short', day: 'numeric' })}`,
                        it.minutes ? lengthWords(it.minutes) : 'length open',
                      ].join(' · ')}
                </small>
              </span>
              <Action
                tone="ghost"
                data-row
                aria-label={`Plan ${it.title}`}
                onClick={() =>
                  create({
                    kind: 'timeblock',
                    ...room,
                    minutes: it.minutes ?? unsaid,
                    draft: { title: it.title, tags: it.tags, links: [linkTo(it)] },
                  })
                }
              >
                <CalendarPlus size={18} aria-hidden="true" />
              </Action>
            </li>
          );
        })}
      </ul>
      {tasks.length > most && (
        <Action tone="ghost" onClick={() => showAll(!all)}>
          {all ? 'Show fewer' : `Show all ${tasks.length}`}
        </Action>
      )}
    </section>
  );
}
