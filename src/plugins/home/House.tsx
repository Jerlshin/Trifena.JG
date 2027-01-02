import { useHandoff } from '@core/capture/handoff';
import { Tip } from '@core/guide/Tip';
import { Movable, Sort } from '@core/ui/Sort';
import { arrayMove } from '@dnd-kit/sortable';
import {
  addDaysLocalDate as add,
  addMonthsLocalDate,
  type LocalDateString as Day,
  formatLocalDate as format,
  shiftMonth,
} from '@shared/dates/localDate';
import { weekdayOf } from '@shared/repeat';
import { CheckCircle2 } from 'lucide-react';
import { type ReactNode, useId, useState } from 'react';
import { QuickAdd } from '../../design-system/Fields';
import { Freshness, FreshnessBar } from '../../design-system/Freshness';
import { YearMonths } from '../../design-system/Month';
import { Action } from '../../design-system/Primitives';
import { Empty, Sheet } from '../../design-system/Surface';
import { TickRow } from '../../design-system/Tick';
import {
  type Care,
  careWords,
  days,
  list,
  type Room,
  type Row,
  rhythmWords,
  roomKey,
  roomState,
  sharesOf,
  usually,
  yearOf,
} from './engine';
import { type Model, referTo, type WorkLog } from './model';
import { type StarterSet, starters } from './starters';

export type Later = (item: Row) => void;
const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

/** Whose it is, in a circle that shares its chores out. */
export function turnWords(model: Model, { payload: p, ...item }: Row) {
  const who = model.holder({ ...item, payload: p });
  if (!who) return '';
  const name = model.nameOf(who);
  if (p.turns?.length) return who === model.uid ? 'your turn' : `${name}’s turn`;
  return who === model.uid ? 'yours' : `${name} does it`;
}
export const barWords = (care: Care, today: Day) =>
  `${careWords(care, today)}, usually every ${care.usual === 1 ? 'day' : days(care.usual)}`;

export function ChoreRow({
  model,
  work,
  care,
  open,
  room,
}: {
  model: Model;
  work?: Pick<WorkLog, 'done'>;
  care: Care;
  open?: (id: string) => void;
  room?: boolean;
}) {
  const { today } = model;
  const { item } = care;
  const { title, lastDone, room: place } = item.payload;
  const words = (
    <>
      <strong dir="auto">{title}</strong>
      <small>
        {[room && place, careWords(care, today), turnWords(model, item)]
          .filter(Boolean)
          .join(' · ')}
      </small>
    </>
  );
  const careState =
    care.since === null
      ? 'new'
      : care.ready &&
          care.left !== undefined &&
          -care.left >= Math.max(7, Math.round(care.usual * 0.25))
        ? 'long'
        : care.ready
          ? 'ready'
          : 'fresh';
  return (
    <div className="entry chore" data-care={careState}>
      {open ? (
        <button type="button" className="entry-name" onClick={() => open(item.id)}>
          {words}
        </button>
      ) : (
        <span className="entry-name">{words}</span>
      )}
      <div className="freshness">
        <FreshnessBar
          label={title}
          since={care.since}
          every={care.usual}
          words={barWords(care, today)}
        />
      </div>
      {model.may(item) !== 'look' &&
        (lastDone === today ? (
          <span className="quiet">Done</span>
        ) : (
          <Action
            tone="tonal"
            data-done
            aria-label={`Done today: ${title}`}
            onClick={() => (work ?? model).done(item)}
          >
            Done
          </Action>
        ))}
    </div>
  );
}

/** What comes first: what waits for this person or for anyone, then what waits at all. */
export function nextOf({ chores, holder, uid }: Pick<Model, 'chores' | 'holder' | 'uid'>) {
  const mine = (c: Care) => [undefined, uid].includes(holder(c.item));
  return chores.find((c) => c.ready && mine(c)) ?? chores.find((c) => c.ready) ?? chores[0];
}
/** One chore with one button. With nothing waiting it says so. */
function NextUp({
  model,
  work,
  open,
  later,
}: {
  model: Model;
  work: WorkLog;
  open: (id: string) => void;
  later: Later;
}) {
  const { today } = model;
  const next = nextOf(model);
  if (!next) return null;
  const { item, left } = next;
  const calm = !next.ready && left !== undefined;
  const may = model.may(item) !== 'look' && item.payload.lastDone !== today;
  return (
    <section className="upkeep-next" data-calm={calm} aria-label="Next up">
      <div className="grow">
        <p className="eyebrow">
          {calm && <CheckCircle2 size={15} aria-hidden="true" />}
          {calm ? 'Everything is cared for' : `Next up · ${item.payload.room}`}
        </p>
        <button type="button" className="lead" dir="auto" onClick={() => open(item.id)}>
          {item.payload.title}
        </button>
        <p className="quiet">
          {[careWords(next, today), usually(item.payload), turnWords(model, item)]
            .filter(Boolean)
            .join(' · ')}
        </p>
        {!calm && (
          <div className="upkeep-next-bar">
            <FreshnessBar
              label={item.payload.title}
              since={next.since}
              every={next.usual}
              words={barWords(next, today)}
            />
          </div>
        )}
      </div>
      {may && (
        <div className="line one-row">
          {!calm && (
            <Action tone="ghost" onClick={() => later(item)}>
              Not now
            </Action>
          )}
          <Action tone={calm ? 'tonal' : 'primary'} onClick={() => work.done(item)}>
            Done today
          </Action>
        </div>
      )}
    </section>
  );
}

const stateWords = (cares: readonly Care[]) => {
  const { ready } = roomState(cares);
  const never = cares.filter((c) => c.left === undefined).length;
  if (ready) return `${ready} ready for care`;
  if (never) return `${never} not yet done`;
  const next = Math.min(...cares.map((c) => c.left ?? Number.POSITIVE_INFINITY));
  return Number.isFinite(next) ? `Next in ${days(next)}` : '';
};
/** The house from above. Larger rooms have more to do, and colour fills them while they are fresh. */
function Plan({
  rooms,
  chosen,
  choose,
}: {
  rooms: { room: Room; cares: Care[] }[];
  chosen?: string;
  choose: (key: string) => void;
}) {
  return (
    <fieldset className="floor-plan">
      <legend className="sr-only">Rooms</legend>
      {rooms.map(({ room, cares }) => {
        const { ready, fresh } = roomState(cares);
        return (
          <button
            key={room.key}
            type="button"
            className="room-tile"
            data-size={cares.length > 5 ? 3 : cares.length > 2 ? 2 : 1}
            data-ready={ready > 0}
            aria-pressed={room.key === chosen}
            onClick={() => choose(room.key)}
          >
            <i aria-hidden="true" style={{ transform: `scaleY(${fresh})` }} />
            <strong dir="auto">{room.name}</strong>
            <small>{stateWords(cares)}</small>
            <small className="sr-only">{many(cares.length, 'chore')}</small>
          </button>
        );
      })}
    </fieldset>
  );
}

export function House({
  model,
  work,
  open,
  later,
  add: start,
  find,
  search,
  tools,
  wide,
}: {
  model: Model;
  work: WorkLog;
  open: (id: string) => void;
  later: Later;
  add: () => void;
  find: string;
  search: (text: string) => void;
  tools: ReactNode;
  wide: boolean;
}) {
  const [chosen, choose] = useState<string>();
  const { chores, today } = model;
  if (!chores.length) return <Begin model={model} add={start} />;
  const wanted = find.trim().toLocaleLowerCase();
  const hits = wanted
    ? chores.filter(({ item: { payload: p } }) =>
        [p.title, p.room, ...p.tags].some((t) => t.toLocaleLowerCase().includes(wanted)),
      )
    : chores;
  const rooms = model.rooms.flatMap((room) => {
    const cares = chores.filter((c) => roomKey(c.item.payload.room) === room.key);
    return cares.length ? [{ room, cares }] : [];
  });
  // At first the room that needs care most is open.
  const first = roomKey(chores[0]?.item.payload.room ?? '');
  const key = rooms.some((r) => r.room.key === chosen) ? chosen : first;
  // The plan keeps the order of the house. On a phone the room that waits longest comes first.
  const at = (r: (typeof rooms)[number]) => chores.indexOf(r.cares[0] as Care);
  const shown = wide
    ? rooms.filter((r) => r.room.key === key)
    : [...rooms].sort((a, b) => at(a) - at(b));
  const row = (care: Care, room?: boolean) => (
    <ChoreRow key={care.item.id} model={model} work={work} care={care} open={open} room={room} />
  );
  return (
    <div className="stack">
      <Doubts work={work} open={open} />
      <NextUp model={model} work={work} open={open} later={later} />
      <div className="finder">
        {chores.length > 8 && (
          <input
            type="search"
            className="input"
            aria-label="Find a chore"
            placeholder="Find a chore or a room"
            value={find}
            onChange={(e) => search(e.target.value)}
          />
        )}
        {wide && tools}
      </div>
      {wanted ? (
        hits.length ? (
          <div>{hits.slice(0, 60).map((c) => row(c, true))}</div>
        ) : (
          <Empty motif="lantern">
            <h2>No chore has “{find.trim()}” in it.</h2>
            <Action onClick={() => search('')}>Show all rooms</Action>
          </Empty>
        )
      ) : (
        <div className="house">
          {wide && rooms.length > 1 && <Plan rooms={rooms} chosen={key} choose={choose} />}
          <div className="room-list">
            {shown.map(({ room, cares }) => (
              <section key={room.key} className="dated room" aria-label={room.name}>
                <h2 dir="auto">{room.name}</h2>
                <div className="dated-body">{cares.map((c) => row(c))}</div>
              </section>
            ))}
          </div>
        </div>
      )}
      {!wide && tools}
      <Year model={model} open={open} />
      <Scale chores={chores} today={today} open={open} />
      <Shares model={model} work={work} />
    </div>
  );
}
/** Asked once: chores that earlier versions counted as done on the day they were added. */
function Doubts({ work, open }: { work: WorkLog; open: (id: string) => void }) {
  const { doubtful } = work;
  const n = doubtful.length;
  if (!n) return null;
  return (
    <section className="notice stack" aria-label="A question about earlier entries">
      <p>
        {n === 1
          ? 'This one was added but never marked done. Is that right?'
          : `These ${n} were added but never marked done. Is that right?`}
      </p>
      <p className="quiet">
        {doubtful.slice(0, 12).map((r, i) => (
          <span key={r.id}>
            {i > 0 && ', '}
            <button type="button" className="word" dir="auto" onClick={() => open(r.id)}>
              {r.payload.title}
            </button>
          </span>
        ))}
        {n > 12 && ` and ${n - 12} more`}. Earlier versions counted the day they were added as done.
      </p>
      <div className="line">
        <Action tone="tonal" onClick={() => work.answer(doubtful, false)}>
          Right, not yet done
        </Action>
        <Action tone="ghost" onClick={() => work.answer(doubtful, true)}>
          They were done that day
        </Action>
      </div>
    </section>
  );
}

/** Three months behind and nine ahead, to see which one is full. */
function Year({ model, open }: { model: Model; open: (id: string) => void }) {
  const { today, chores } = model;
  const from = shiftMonth(today.slice(0, 7), -3);
  const until = add(`${shiftMonth(from, 12)}-01` as Day, -1);
  const jobs = yearOf(chores, `${from}-01` as Day, until, today);
  if (!jobs.length) return null;
  const due = new Map<string, number>();
  for (const j of jobs)
    if (!j.done) due.set(j.day.slice(0, 7), (due.get(j.day.slice(0, 7)) ?? 0) + 1);
  const most = Math.max(0, ...due.values());
  const full = [...due].filter(([, n]) => n === most).map(([month]) => month);
  const name = (month: string) => format(`${month}-01` as Day, undefined, { month: 'long' });
  const finding = !most
    ? 'Nothing is due in the coming nine months.'
    : full.length > 2
      ? 'The work ahead is spread evenly.'
      : `${list(full.map(name))} ${full.length > 1 ? 'are the fullest months' : 'is the fullest month'} ahead, with ${many(most, 'job')}${full.length > 1 ? ' each' : ''}.`;
  return (
    <section className="record-block" aria-label="The year of this house">
      <h2 className="lead">The year of this house</h2>
      <p className="quiet">Jobs that come about once a month or less often.</p>
      <YearMonths
        label="The year of this house"
        finding={finding}
        from={from}
        today={today}
        entries={jobs}
        openEntry={(id) => open(id.split('/')[0] ?? '')}
      />
    </section>
  );
}
const most = 40;
/** Everything on one scale. Written only once someone opens it. */
function Scale({
  chores,
  today,
  open,
}: {
  chores: readonly Care[];
  today: Day;
  open: (id: string) => void;
}) {
  const [seen, see] = useState(false);
  const ready = chores.filter((c) => c.ready).length;
  if (chores.length < 3) return null;
  return (
    <details className="disclosure" onToggle={(e) => see(e.currentTarget.open)}>
      <summary>Everything on one scale</summary>
      {seen && (
        <>
          <Freshness
            label="Everything on one scale"
            finding={
              ready
                ? `${ready} of ${many(chores.length, 'chore')} ${ready === 1 ? 'is' : 'are'} ready for care.`
                : `None of ${many(chores.length, 'chore')} is waiting.`
            }
            rows={chores.slice(0, most).map((c) => ({
              id: c.item.id,
              label: c.item.payload.title,
              since: c.since,
              every: c.usual,
              words: careWords(c, today),
              open: () => open(c.item.id),
            }))}
          />
          {chores.length > most && (
            <p className="quiet">And {chores.length - most} more that come later.</p>
          )}
        </>
      )}
    </details>
  );
}
/** Who did how much, once the owner of the circle has said that it may be shown. */
function Shares({ model, work }: { model: Model; work: WorkLog }) {
  const { today, active, space } = model;
  if (!space.circle || !work.shared) return null;
  const people = sharesOf(work.past, add(today, -89), active);
  const all = people.reduce((n, p) => n + p.times, 0);
  return (
    <details className="disclosure">
      <summary>How work is shared</summary>
      <p>
        <Tip about="home.work" name="how work is shared" /> In the last 90 days, {many(all, 'job')}{' '}
        {all === 1 ? 'was' : 'were'} written down with a name.
      </p>
      <ul className="entries">
        {people.map(({ uid, times, mins }) => (
          <li key={uid} className="entry">
            <span className="entry-name">
              <strong dir="auto">{model.nameOf(uid)}</strong>
            </span>
            <span className="amount">
              {[many(times, 'job'), mins && `${mins} min`].filter(Boolean).join(' · ')}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}

const sets = Object.keys(starters) as StarterSet[];
function Begin({ model, add: start }: { model: Model; add: () => void }) {
  const [set, pick] = useState<StarterSet>();
  return (
    <Empty motif="lantern">
      <h2>What should this home not forget?</h2>
      <p>Start with a few suggestions, or write down the first thing that comes to mind.</p>
      {model.canAdd && (
        <>
          <div className="chips">
            {sets.map((name) => (
              <Action key={name} tone="tonal" onClick={() => pick(name)}>
                {name}
              </Action>
            ))}
          </div>
          <Action onClick={start}>Add first chore</Action>
        </>
      )}
      {set && <StarterSheet model={model} start={set} close={() => pick(undefined)} />}
    </Empty>
  );
}
/** Suggestions to pick from. What is there already is left out. */
export function StarterSheet({
  model,
  start = 'A flat',
  close,
}: {
  model: Model;
  start?: StarterSet;
  close: () => void;
}) {
  const [set, turn] = useState<StarterSet>(start);
  const [picked, pick] = useState<ReadonlySet<string>>(new Set());
  const there = new Set(model.chores.map((c) => c.item.payload.title.toLocaleLowerCase()));
  const ideas = starters[set].filter((i) => !there.has(i.title.toLocaleLowerCase()));
  const all = sets.flatMap((s) => starters[s]);
  const chosen = all.filter(
    (i, at) => picked.has(i.title) && all.findIndex((x) => x.title === i.title) === at,
  );
  return (
    <Sheet title="Suggestions" close={close}>
      <div className="chips">
        {sets.map((name) => (
          <Action
            key={name}
            tone={name === set ? 'tonal' : 'ghost'}
            aria-pressed={name === set}
            onClick={() => turn(name)}
          >
            {name}
          </Action>
        ))}
      </div>
      <p className="quiet">Pick what fits. Everything can be changed later.</p>
      <div>
        {ideas.map((idea) => (
          <TickRow
            choice
            key={idea.title}
            label={idea.title}
            note={`${idea.room} · ${rhythmWords(idea)}`}
            on={picked.has(idea.title)}
            set={(on) => {
              const next = new Set(picked);
              if (on) next.add(idea.title);
              else next.delete(idea.title);
              pick(next);
            }}
          />
        ))}
        {!ideas.length && <p className="quiet">You have all of these already.</p>}
      </div>
      <div className="sheet-actions">
        <Action
          tone="primary"
          disabled={!chosen.length}
          onClick={() => {
            model.addAll(chosen);
            close();
          }}
        >
          {chosen.length ? `Add ${many(chosen.length, 'chore')}` : 'Add'}
        </Action>
      </div>
    </Sheet>
  );
}

/** Puts one chore off, or leaves it out this time. */
export function LaterSheet({
  model,
  work,
  item,
  close,
}: {
  model: Model;
  work: WorkLog;
  item: Row;
  close: () => void;
}) {
  const { today } = model;
  const say = (day: Day) =>
    format(day, undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  const choices = [
    ['In three days', add(today, 3)],
    ['Next week', add(today, 7)],
    ['In a month', addMonthsLocalDate(today, 1)],
  ] as const;
  return (
    <Sheet title={`Not now: ${item.payload.title}`} close={close}>
      <div className="stack">
        {choices.map(([name, day]) => (
          <button
            key={name}
            type="button"
            className="destination"
            onClick={() => {
              void work.putOff(item, day);
              close();
            }}
          >
            <span>
              {name}
              <small>{say(day)}</small>
            </span>
          </button>
        ))}
        <button
          type="button"
          className="destination"
          onClick={() => {
            work.skip(item);
            close();
          }}
        >
          <span>
            Leave it out this time
            <small>It comes back at the next date of its rhythm.</small>
          </span>
        </button>
      </div>
    </Sheet>
  );
}

/** Several jobs for one day, handed to Tasks or Time as one entry. */
export function PlanSheet({ model, close }: { model: Model; close: () => void }) {
  const { today, chores } = model;
  const hand = useHandoff('home');
  const [day, turn] = useState<string>(add(today, (5 - weekdayOf(today) + 7) % 7 || 7));
  const [picked, pick] = useState<ReadonlySet<string>>(new Set());
  const chosen = chores.filter((c) => picked.has(c.item.id));
  const minutes = chosen.reduce((n, c) => n + (c.item.payload.mins ?? 0), 0);
  const [only] = chosen.length === 1 ? chosen : [];
  const draft = {
    title: only?.item.payload.title ?? 'Around the house',
    body: chosen
      .map(
        ({ item: { payload: p } }) =>
          `- ${p.title} (${[p.room, p.mins && `${p.mins} min`].filter(Boolean).join(', ')})`,
      )
      .join('\n'),
    day,
    ...(minutes ? { minutes } : {}),
    links: chosen.map((c) => referTo(model, c.item)),
  };
  const task = hand('tasks', draft);
  const time = hand('rhythm', draft);
  const send = (go: () => void) => () => {
    close();
    go();
  };
  return (
    <Sheet title="Plan a few jobs" close={close}>
      <label className="field">
        For
        <input type="date" min={today} value={day} onChange={(e) => turn(e.target.value)} />
      </label>
      <div>
        {chores.slice(0, 40).map((c) => (
          <TickRow
            choice
            key={c.item.id}
            label={c.item.payload.title}
            note={[
              c.item.payload.room,
              careWords(c, today),
              c.item.payload.mins && `${c.item.payload.mins} min`,
            ]
              .filter(Boolean)
              .join(' · ')}
            on={picked.has(c.item.id)}
            set={(on) => {
              const next = new Set(picked);
              if (on) next.add(c.item.id);
              else next.delete(c.item.id);
              pick(next);
            }}
          />
        ))}
      </div>
      <p className="quiet" role="status">
        {chosen.length
          ? [`${many(chosen.length, 'job')} chosen`, minutes && `about ${minutes} min`]
              .filter(Boolean)
              .join(', ')
          : 'Choose what fits into the day.'}
      </p>
      <div className="sheet-actions">
        {task && (
          <Action tone="primary" disabled={!chosen.length} onClick={send(task)}>
            Add to Tasks
          </Action>
        )}
        {time && (
          <Action tone={task ? 'tonal' : 'primary'} disabled={!chosen.length} onClick={send(time)}>
            Add to Time
          </Action>
        )}
      </div>
    </Sheet>
  );
}

/** The rooms: their order at home, their names, and old spellings brought together. */
export function RoomSheet({ model, close }: { model: Model; close: () => void }) {
  const { mine, stored } = model;
  const id = useId();
  const [renaming, rename] = useState<string>();
  const [name, write] = useState('');
  const { rooms } = model;
  const names = rooms.map((r) => r.name);
  const save = (next: string[]) => model.set({ rooms: next });
  const editable = (room: Room) => room.items.every((r) => model.may(r) === 'edit');
  /** Every record of a room gets one name, which may be that of another room. */
  function call(room: Room, to: string) {
    const known = rooms.find((r) => r.key === roomKey(to) && r.key !== room.key);
    const final = known?.name ?? to.trim();
    const rows = room.items.filter((r) => r.payload.room !== final);
    if (rows.length)
      model.changeAll(
        rows,
        () => ({ room: final }),
        `${many(rows.length, 'entry', 'entries')} moved to ${final}`,
      );
    if (mine && stored.rooms)
      save(
        known
          ? names.filter((n) => n !== room.name)
          : names.map((n) => (n === room.name ? final : n)),
      );
    rename(undefined);
  }
  const line = (room: Room) => (
    <div className="grow">
      {renaming === room.key ? (
        <form
          className="quick-add"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) call(room, name);
          }}
        >
          <input
            className="input"
            aria-label={`New name of ${room.name}`}
            list={id}
            maxLength={60}
            value={name}
            onChange={(e) => write(e.target.value)}
          />
          <Action type="submit" tone="tonal" disabled={!name.trim()}>
            Rename
          </Action>
        </form>
      ) : (
        <div className="line one-row">
          <span className="entry-name">
            <strong dir="auto">{room.name}</strong>
            <small>{many(room.items.length, 'entry', 'entries')}</small>
          </span>
          {editable(room) && room.items.length > 0 && (
            <Action
              tone="ghost"
              aria-label={`Rename ${room.name}`}
              onClick={() => {
                write(room.name);
                rename(room.key);
              }}
            >
              Rename
            </Action>
          )}
          {!room.items.length && (
            <Action
              tone="ghost"
              aria-label={`Remove ${room.name}`}
              onClick={() => save(names.filter((n) => n !== room.name))}
            >
              Remove
            </Action>
          )}
        </div>
      )}
      {room.spellings.length > 1 && editable(room) && (
        <div className="line">
          <small className="quiet grow">
            Also written {list(room.spellings.filter((s) => s !== room.name).map((s) => `“${s}”`))}
          </small>
          <Action
            aria-label={`Write it the same: ${room.name}`}
            onClick={() => call(room, room.name)}
          >
            Write it the same
          </Action>
        </div>
      )}
    </div>
  );
  return (
    <Sheet title="Rooms" close={close}>
      <p className="quiet">
        {mine
          ? 'Drag the rooms into the order you walk through them. Giving a room the name of another one joins the two.'
          : 'These are the rooms your entries name. Giving a room the name of another one joins the two.'}
      </p>
      <datalist id={id}>
        {names.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>
      {mine ? (
        <Sort ids={names} drop={(from, to) => save(arrayMove(names, from, to))}>
          {rooms.map((room) => (
            <Movable key={room.key} id={room.name} label={room.name} className="line one-row">
              {line(room)}
            </Movable>
          ))}
        </Sort>
      ) : (
        <ul className="stack">
          {rooms.map((room) => (
            <li key={room.key}>{line(room)}</li>
          ))}
        </ul>
      )}
      {mine && (
        <QuickAdd
          label="New room"
          placeholder="Attic, garden, car…"
          maxLength={60}
          add={(text) => {
            if (!rooms.some((r) => r.key === roomKey(text))) save([...names, text]);
          }}
        />
      )}
    </Sheet>
  );
}
