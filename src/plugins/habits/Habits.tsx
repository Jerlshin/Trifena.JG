import { Tip } from '@core/guide/Tip';
import { turns, useRoomVerbs } from '@core/layout/instruments';
import { loadable } from '@core/ui/loadable';
import { ModuleMenu } from '@core/ui/ModuleMenu';
import { useOpenRecord } from '@core/ui/Record';
import { Movable, Sort } from '@core/ui/Sort';
import {
  addDaysLocalDate as add,
  assertLocalDate,
  type LocalDateString as Day,
  formatLocalDate as format,
  isValidLocalDate,
} from '@shared/dates/localDate';
import { ChevronLeft, ChevronRight, Moon, Sun, Sunrise } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { Action, Heading, Skeleton } from '../../design-system/Primitives';
import { Empty, Sheet, Tabs } from '../../design-system/Surface';
import { useMedia } from '../../design-system/useMedia';
import { CheckIn } from './CheckIn';
import { Editor } from './Editor';
import { days, type Entry, groups, scheduled, tally, upNext, weekday } from './engine';
import { Lead } from './Lead';
import { Matrix } from './Matrix';
import { Beside, HabitPage } from './Page';
import { Pause } from './Pause';
import { Remind } from './Remind';
import { Row } from './Row';
import { Running } from './Running';
import { Cheers, Pulse, Together } from './Together';
import { type Model, useDay, useHabits } from './useHabits';

const Graphs = loadable(() => import('./Graphs'));

/** The last fourteen days in the hand, and the week around the chosen day on a desk. */
function DayStrip({ model, wide, go }: { model: Model; wide: boolean; go: (day: Day) => void }) {
  const { date, today, weekStart } = model;
  const back = (weekday(date) - (weekStart === 'sunday' ? 6 : 0) + 7) % 7;
  const first = add(date, -back);
  const range = wide
    ? Array.from({ length: 7 }, (_, i) => add(first, i))
    : days(date < add(today, -13) ? date : today, 14).reverse();
  /** How much of a day was kept, for the days whose month is here. */
  const share = (d: Day) => {
    if (d > today || !model.follows.includes(d.slice(0, 7))) return undefined;
    const { ratio, resting } = tally(model.active, d, model.marks, model.frame);
    return ratio === null ? resting && 'rest' : ratio === 1 ? 'full' : ratio > 0 && 'part';
  };
  const step = (by: number) => {
    const day = add(date, by);
    if (day < today) go(day);
    else go(today);
  };
  return (
    <section className="habit-week" aria-label="Day">
      <div className="line date-line">
        <span className="grow">{date === today ? 'Today' : format(date)}</span>
        {wide && (
          <>
            <Action tone="ghost" aria-label="The week before" onClick={() => step(-7)}>
              <ChevronLeft size={18} aria-hidden="true" />
            </Action>
            <Action
              tone="ghost"
              aria-label="The week after"
              disabled={add(first, 6) >= today}
              onClick={() => step(7)}
            >
              <ChevronRight size={18} aria-hidden="true" />
            </Action>
          </>
        )}
        <input
          type="date"
          aria-label="Log date"
          className="input"
          max={today}
          value={date}
          onChange={(e) => {
            const { value } = e.target;
            if (isValidLocalDate(value) && value <= today) go(assertLocalDate(value));
          }}
        />
        {date !== today && <Action onClick={() => go(today)}>Today</Action>}
      </div>
      <div className={wide ? 'day-strip habit-week-line' : 'strip day-strip'}>
        {range.map((d) => (
          <button
            type="button"
            className="day-key"
            key={d}
            aria-pressed={d === date}
            disabled={d > today}
            onClick={() => go(d)}
          >
            {format(d, undefined, { weekday: 'short' })} <strong>{Number(d.slice(8))}</strong>
            <span className="sr-only"> {format(d, undefined, { month: 'long' })}</span>
            <i aria-hidden="true" data-share={share(d) || undefined} />
          </button>
        ))}
      </div>
    </section>
  );
}

/** The habits of one day by time of day. What belongs to now is open, the others are one tap away. */
function Today({
  model,
  open,
  more,
  current,
  add: create,
  rest,
}: {
  model: Model;
  open: (h: Entry) => void;
  more: (h: Entry) => void;
  current?: string;
  add?: () => void;
  /** Opens a break for several habits at once. */
  rest: () => void;
}) {
  const { active, date, today } = model;
  const [arranging, arrange] = useState(false);
  const now = date === today && model.on('anchors') ? model.part : undefined;
  const asks = active.filter((h) => !['none', 'break'].includes(model.pointOf(h, date).state));
  const other = active.filter((h) => !asks.includes(h));
  const parts = model.on('anchors') ? groups(asks, now) : [{ anchor: '', rows: asks }];
  const row = (h: Entry) => (
    <Row
      key={h.id}
      h={h}
      d={date}
      model={model}
      open={open}
      more={more}
      current={h.id === current}
    />
  );
  const next = upNext(asks, date, model.marks, model.frame, now);
  if (!active.length)
    return (
      <Empty motif="sprouts">
        <h2>Start with a ritual you already enjoy.</h2>
        <p>A walk, a page or a glass of water.</p>
        {create && <Action onClick={create}>Plan a habit</Action>}
      </Empty>
    );
  if (arranging)
    return (
      <div className="habit-today daily-checks">
        <p className="quiet">Drag a habit to its place within its time of day.</p>
        {groups(active).map(({ anchor, rows }) => (
          <section key={anchor} aria-label={anchor}>
            <h3 className="eyebrow">{anchor}</h3>
            <Sort
              ids={rows.map((h) => h.id)}
              drop={(from, to) => {
                const h = rows[from];
                if (h) model.place(h, [from, to]);
              }}
            >
              {rows.map((h) => (
                <Movable
                  key={h.id}
                  id={h.id}
                  label={h.payload.title}
                  className="line one-row habit-row"
                  enabled={model.canEdit(h)}
                >
                  <strong className="grow">{h.payload.title}</strong>
                </Movable>
              ))}
            </Sort>
          </section>
        ))}
        <Action tone="primary" className="start" onClick={() => arrange(false)}>
          Done arranging
        </Action>
      </div>
    );
  return (
    <div className="habit-today daily-checks">
      <Lead model={model} next={next} size={150} more={more} />
      {parts.map(({ anchor, rows }) => {
        if (parts.length < 2)
          return (
            <section key="all" className="habit-part" aria-label="Habits">
              {rows.map(row)}
            </section>
          );
        const kept = rows.filter((h) => model.pointOf(h, date).credit === 1).length;
        const here = !now || anchor === now || anchor === 'Anytime';
        return (
          <Fold
            key={`${anchor} ${here}`}
            title={anchor}
            now={anchor === now}
            note={`${kept} of ${rows.length}`}
            open={here || rows.some((h) => h.id === next?.id)}
          >
            {rows.map(row)}
          </Fold>
        );
      })}
      {other.length > 0 && (
        <Fold title="Not today" note={String(other.length)}>
          {other.map(row)}
        </Fold>
      )}
      <Cheers model={model} />
      {active.some(model.canEdit) && (
        <div className="line habit-care">
          {active.length > 1 && (
            <Action tone="ghost" onClick={() => arrange(true)}>
              Arrange
            </Action>
          )}
          <Action tone="ghost" onClick={rest}>
            Take a break
          </Action>
        </div>
      )}
    </div>
  );
}
const lights: Record<string, typeof Sun> = { Morning: Sunrise, Afternoon: Sun, Evening: Moon };
function Fold({
  title,
  note,
  now = false,
  open = false,
  children,
}: {
  title: string;
  note?: string;
  /** The time of day it is. Its group stands a little nearer. */
  now?: boolean;
  open?: boolean;
  children: ReactNode;
}) {
  // Opened once by itself. After that it is the person who opens and closes it.
  const [shown, show] = useState(open);
  const Light = lights[title];
  return (
    <details
      className="habit-part"
      data-now={now}
      open={shown}
      onToggle={(e) => show(e.currentTarget.open)}
    >
      <summary>
        {Light && <Light size={15} aria-hidden="true" />}
        <h3 className="eyebrow">{title}</h3>
        {note && <small className="quiet">{note}</small>}
      </summary>
      {shown && children}
    </details>
  );
}

/** Habits that wait: on a long break, or put away with their history. */
function Waiting({ model, open }: { model: Model; open: (h: Entry) => void }) {
  const lists = [
    ['Paused', 'On a break'],
    ['Archived', 'Put away'],
  ] as const;
  return lists.map(([state, title]) => {
    const rows = model.items.filter((h) => h.payload.state === state);
    if (!rows.length) return null;
    return (
      <Fold key={state} title={title} note={String(rows.length)}>
        {rows.map((h) => (
          <div className="habit-row" key={h.id}>
            <button type="button" className="entry-name" onClick={() => open(h)}>
              <strong>{h.payload.title}</strong>
            </button>
            {model.canEdit(h) && (
              <Action aria-label={`Resume ${h.payload.title}`} onClick={() => model.resume(h)}>
                Resume
              </Action>
            )}
          </div>
        ))}
      </Fold>
    );
  });
}

type Asked =
  | { what: 'log' | 'edit' | 'pause' | 'remind'; h: Entry }
  | { what: 'new' | 'break' | 'choose' | 'rest' };

export default function Habits() {
  const today = useDay();
  const [chosen, choose] = useState<Day>();
  const date = chosen && chosen <= today ? chosen : today;
  const model = useHabits(date, today);
  const beside = useMedia('(min-width: 768px)');
  const laptop = useMedia('(min-width: 1024px)');
  const { active: record, open, missing } = useOpenRecord(model, 'habits');
  const [asked, ask] = useState<Asked>();
  const circle = !!model.space.circle;
  const tabs = circle
    ? (['Check in', 'Graphs', 'Together'] as const)
    : (['Check in', 'Graphs'] as const);
  type Tab = 'Check in' | 'Graphs' | 'Together';
  const [turned, turn] = useState<Tab>('Check in');
  const tab: Tab = model.canLog
    ? (tabs as readonly Tab[]).includes(turned)
      ? turned
      : 'Check in'
    : 'Together';
  const { canLog, canAdd, active } = model;
  const asks = active.filter((h) => scheduled(h.payload, date));
  const now = date === today && model.on('anchors') ? model.part : undefined;
  const next = upNext(asks, date, model.marks, model.frame, now);
  const show = (h?: Entry) => open(h?.id);
  const done = () => ask(undefined);
  const go = (day: Day) => choose(day === today ? undefined : day);
  // A link or the search shows its habit, whatever was open here before.
  useEffect(() => {
    if (model.visit) ask(undefined);
  }, [model.visit]);

  useRoomVerbs([
    canLog && asks.length > 0 && ['Log habit', () => ask({ what: 'choose' })],
    canLog && asks.length > 0 && ['Rest day', () => ask({ what: 'rest' })],
    canAdd && active.some(model.canEdit) && ['Take a break', () => ask({ what: 'break' })],
    canAdd && ['New habit', () => ask({ what: 'new' })],
    ...(canLog ? turns<Tab>(tabs, turn) : []),
  ]);
  if (!model.ready && !model.items.length) return <Skeleton label="Opening habits…" />;

  const page = record && (
    <Beside beside={beside} id={record.id} title={record.payload.title} close={() => show()}>
      <HabitPage
        key={record.id}
        h={record}
        model={model}
        edit={() => ask({ what: 'edit', h: record })}
        pause={() => ask({ what: 'pause', h: record })}
        remind={() => ask({ what: 'remind', h: record })}
        more={() => ask({ what: 'log', h: record })}
        go={(day) => {
          go(day);
          turn('Check in');
          if (!beside) show();
        }}
        close={() => show()}
      />
    </Beside>
  );
  const matrix = model.on('matrix') && active.length > 0;
  const own = asked && 'h' in asked ? asked : undefined;
  // Always the copy that is current, so nothing is saved on top of an older one.
  const h = own && (model.items.find((x) => x.id === own.h.id) ?? own.h);
  return (
    <div className="page habits showcase">
      <Heading
        room="habits"
        title="Habits"
        kicker={`${model.space.title} · ${format(today)}`}
        tip={<Tip about="habits.room" name="Habits" />}
      >
        <ModuleMenu pluginId="habits" />
        {canAdd && (
          <Action tone="primary" onClick={() => ask({ what: 'new' })}>
            New habit
          </Action>
        )}
      </Heading>
      <div className="page-stock">
        <Running model={model} />
        {missing && (
          <p role="status" className="line">
            <span className="grow">This habit is not here any more. It may be in the Trash.</span>
            <Action onClick={() => show()}>All habits</Action>
          </p>
        )}
        {canLog && <Tabs values={tabs as readonly Tab[]} value={tab} set={turn} />}
        {tab === 'Check in' && laptop && active.length > 0 && (
          <DayStrip model={model} wide go={go} />
        )}
        <div
          className="habit-desk"
          data-open={beside && (!!page || (tab === 'Check in' && matrix))}
        >
          <div className="habit-main">
            {tab === 'Graphs' ? (
              <Graphs
                waiting={<Skeleton label="Opening your history…" />}
                model={model}
                open={show}
              />
            ) : tab === 'Together' ? (
              <>
                <Pulse
                  model={model}
                  root={model.space.root}
                  title={circle ? 'All of us today' : 'Shared progress'}
                />
                {circle && <Together model={model} />}
                {!canLog && active.length > 0 && (
                  <section className="chapter" aria-label="Habits">
                    <h2>Habits</h2>
                    {active.map((x) => (
                      <button
                        key={x.id}
                        type="button"
                        className="entry entry-name"
                        onClick={() => show(x)}
                      >
                        <strong>{x.payload.title}</strong>
                      </button>
                    ))}
                  </section>
                )}
              </>
            ) : (
              <>
                {!laptop && active.length > 0 && <DayStrip model={model} wide={false} go={go} />}
                <Today
                  key={date}
                  model={model}
                  open={show}
                  more={(x) => ask({ what: 'log', h: x })}
                  current={beside ? record?.id : undefined}
                  add={canAdd ? () => ask({ what: 'new' }) : undefined}
                  rest={() => ask({ what: 'break' })}
                />
                {!beside && matrix && <Matrix model={model} count={7} open={show} />}
                <Waiting model={model} open={show} />
              </>
            )}
          </div>
          {beside && page}
          {beside && !page && tab === 'Check in' && matrix && (
            <Matrix model={model} count={14} open={show} />
          )}
        </div>
        {!beside && page}
      </div>
      {(asked?.what === 'choose' || asked?.what === 'rest') && (
        <Sheet title={asked.what === 'rest' ? 'Rest day' : 'Log habit'} close={done}>
          <p className="quiet">
            {date === today ? 'Today' : format(date)} ·{' '}
            {asked.what === 'rest'
              ? 'A rest counts neither for nor against.'
              : 'Choose a habit to check in.'}
          </p>
          <div className="stack tight">
            {(next ? [next, ...asks.filter((x) => x.id !== next.id)] : asks).map((x) => {
              const resting = model.checkOf(x, date).skip;
              return (
                <Action
                  key={x.id}
                  aria-pressed={asked.what === 'rest' ? resting : undefined}
                  onClick={() => {
                    if (asked.what === 'choose') return ask({ what: 'log', h: x });
                    model.rest(x, date);
                    done();
                  }}
                >
                  {x.payload.title}
                  {asked.what === 'rest' && resting && ' · resting'}
                </Action>
              );
            })}
          </div>
        </Sheet>
      )}
      {h && own?.what === 'log' && (
        <CheckIn
          h={h}
          day={date}
          model={model}
          close={done}
          open={record?.id === h.id ? undefined : () => show(h)}
          edit={() => ask({ what: 'edit', h })}
          pause={() => ask({ what: 'pause', h })}
        />
      )}
      {asked?.what === 'new' && <Editor model={model} close={done} />}
      {h && own?.what === 'edit' && <Editor model={model} entry={h} close={done} />}
      {h && own?.what === 'pause' && <Pause model={model} h={h} close={done} />}
      {asked?.what === 'break' && <Pause model={model} close={done} />}
      {h && own?.what === 'remind' && <Remind model={model} h={h} close={done} />}
    </div>
  );
}
