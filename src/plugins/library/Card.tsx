import { useHandoff } from '@core/capture/handoff';
import { Tip } from '@core/guide/Tip';
import { addressOf } from '@core/links/graph';
import { Prose } from '@core/ui/Prose';
import { RecordFoot } from '@core/ui/Record';
import { TagInput } from '@core/ui/TagInput';
import {
  type LocalDateString as Day,
  diffDaysLocalDate as diff,
  isValidLocalDate,
} from '@shared/dates/localDate';
import { Fragment, type ReactNode, useState } from 'react';
import { Action } from '../../design-system/Primitives';
import { Reading, TimeLeft } from './Desk';
import { EndingForm, Rating } from './Ending';
import {
  dateWords,
  dayWords,
  type Ending,
  formatOf,
  lengthWords,
  placeWords,
  type Read,
  type Row,
  type Shelved,
  standingFor,
  standingIn,
  type Time,
  timesOf,
  unitWords,
} from './engine';
import { WorkForm } from './Form';
import { Far } from './Place';
import { WorkQuotes } from './Quotes';
import {
  dropRead,
  dropTime,
  finishWork,
  type Library,
  notFinished,
  readAgain,
  saveRead,
  saveTime,
  shelve,
  type Told,
  tell,
  useHistory,
} from './store';
import type { Timer } from './timer';

const endWords = (end: string | undefined, today: Day) =>
  end?.length === 10 && isValidLocalDate(end)
    ? dateWords(end, today)
    : end
      ? `In ${end}`
      : 'Some time ago';

/** Each time it was read, with its own days, rating and line. */
function Times({
  model,
  item,
  told,
  times,
}: {
  model: Library;
  item: Row;
  told: Told;
  times: Time[];
}) {
  const [open, change] = useState<string>();
  const { today, ctx } = model;
  const may = model.mayRead(item);
  const id = (t: Time) => t.key ?? 'record';
  if (!times.length && !may) return null;
  const form = (action: string, save: (said: Ending) => boolean, said?: Ending) => (
    <EndingForm
      today={today}
      action={action}
      said={said}
      cancel={() => change(undefined)}
      save={(next) => {
        if (save(next)) change(undefined);
      }}
    />
  );
  return (
    <section className="record-block" aria-label="Times finished">
      {times.length > 0 && <h3 className="eyebrow">Times finished</h3>}
      <div className="entries">
        {[...times].reverse().map((t) => {
          // An entry someone else wrote is theirs. One without a name stands on the record itself.
          const own = t.by ? t.by === model.uid : model.canEdit(item);
          const when = endWords(t.end, today);
          if (open === id(t))
            return (
              <div key={id(t)} className="stack tight">
                {form('Save', (said) => tell(saveTime(ctx, item, said, told, t)), t)}
                <Action
                  tone="ghost"
                  className="start"
                  onClick={() => {
                    change(undefined);
                    tell(dropTime(ctx, item, t, told));
                  }}
                >
                  Remove this time
                </Action>
              </div>
            );
          return (
            <div className="entry" key={id(t)}>
              <span className="entry-name">
                <strong>
                  {when} <Rating value={t.rating ?? 0} />
                </strong>
                <small>
                  {[
                    model.space.circle && t.by && model.nameOf(t.by),
                    t.start && isValidLocalDate(t.start) && `begun ${dateWords(t.start, today)}`,
                    t.line,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </span>
              {own && may && (
                <Action
                  tone="ghost"
                  aria-label={`Change the time finished: ${when}`}
                  onClick={() => change(id(t))}
                >
                  Change
                </Action>
              )}
            </div>
          );
        })}
      </div>
      {may &&
        (open === 'new' ? (
          form('Add this time', (said) => tell(saveTime(ctx, item, said, told)))
        ) : (
          <Action className="start" onClick={() => change('new')}>
            {times.length ? 'Add another time' : 'I finished it before'}
          </Action>
        ))}
    </section>
  );
}

function ReadForm({
  model,
  item,
  read,
  from,
  save,
  cancel,
}: {
  model: Library;
  item: Row;
  read?: Read;
  from: number;
  save: (said: { day: Day; from: number; to: number; mins?: number }) => void;
  cancel: () => void;
}) {
  const [day, setDay] = useState<string>(read?.day ?? model.today);
  const [first, setFirst] = useState(String(read?.from ?? from));
  const [last, setLast] = useState(String(read?.to ?? from));
  const [mins, setMins] = useState(read?.mins ? String(read.mins) : '');
  const whole = (text: string) => /^\d{1,6}$/.test(text.trim());
  const dayFits = isValidLocalDate(day) && day <= model.today;
  const { total } = item.payload;
  const past =
    whole(last) &&
    total > 0 &&
    (read?.unit ?? item.payload.unit) === item.payload.unit &&
    Number(last) > total;
  const fits = dayFits && whole(first) && whole(last) && !past && (!mins.trim() || whole(mins));
  return (
    <form
      className="leaf plain"
      onSubmit={(e) => {
        e.preventDefault();
        if (!fits || !isValidLocalDate(day)) return;
        save({
          day,
          from: Number(first),
          to: Number(last),
          ...(Number(mins) ? { mins: Number(mins) } : {}),
        });
      }}
    >
      <div className="controls">
        <label className="field">
          Day
          <input
            type="date"
            max={model.today}
            value={day}
            onChange={(e) => setDay(e.target.value)}
          />
        </label>
        <label className="field">
          From
          <input inputMode="numeric" value={first} onChange={(e) => setFirst(e.target.value)} />
        </label>
        <label className="field">
          To
          <input inputMode="numeric" value={last} onChange={(e) => setLast(e.target.value)} />
        </label>
        <label className="field">
          Minutes, if known
          <input inputMode="numeric" value={mins} onChange={(e) => setMins(e.target.value)} />
        </label>
      </div>
      {past && <p className="quiet">This work ends at {total}.</p>}
      <div className="line">
        <Action type="submit" tone="primary" disabled={!fits}>
          {read ? 'Save' : 'Add this day'}
        </Action>
        <Action onClick={cancel}>Cancel</Action>
      </div>
    </form>
  );
}
const few = 5;
function Days({
  model,
  item,
  told,
  reads,
  at,
}: {
  model: Library;
  item: Row;
  told: Told;
  reads: Read[];
  at: number;
}) {
  const [open, change] = useState<string>();
  const [all, showAll] = useState(false);
  const { today, ctx } = model;
  const may = model.mayRead(item);
  if (!reads.length && !may) return null;
  const rows = [...reads].reverse();
  return (
    <section className="record-block" aria-label="Reading days">
      <h3 className="eyebrow">Reading days</h3>
      {!reads.length && open !== 'new' && (
        <p className="quiet">Each day you save where you are is noted here.</p>
      )}
      <div className="entries">
        {(all ? rows : rows.slice(0, few)).map((r) => {
          if (open === r.key)
            return (
              <div key={r.key} className="stack tight">
                <ReadForm
                  model={model}
                  item={item}
                  read={r}
                  from={r.from}
                  cancel={() => change(undefined)}
                  save={(said) => {
                    if (tell(saveRead(ctx, item, said, told, r))) change(undefined);
                  }}
                />
                <Action
                  tone="ghost"
                  className="start"
                  onClick={() => {
                    change(undefined);
                    tell(dropRead(ctx, item, r, told));
                  }}
                >
                  Remove this day
                </Action>
              </div>
            );
          const day = dayWords(r.day, today).replace(/^on /, '');
          const when = day.charAt(0).toLocaleUpperCase() + day.slice(1);
          return (
            <div className="entry" key={r.key}>
              <span className="entry-name">
                <strong>{when}</strong>
                <small>
                  {[
                    r.to > r.from
                      ? `${unitWords(r.to - r.from, r.unit)}, up to ${r.to}`
                      : `At ${r.to}`,
                    r.mins && `${r.mins} min`,
                    model.space.circle && model.nameOf(r.by),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </span>
              {may && r.by === model.uid && (
                <Action
                  tone="ghost"
                  aria-label={`Change the reading day ${when}, up to ${r.to}`}
                  onClick={() => change(r.key)}
                >
                  Change
                </Action>
              )}
            </div>
          );
        })}
      </div>
      {rows.length > few && !all && (
        <Action className="start" onClick={() => showAll(true)}>
          All {rows.length}
        </Action>
      )}
      {may &&
        (open === 'new' ? (
          <ReadForm
            model={model}
            item={item}
            from={at}
            cancel={() => change(undefined)}
            save={(said) => {
              if (tell(saveRead(ctx, item, said, told))) change(undefined);
            }}
          />
        ) : (
          <Action className="start" onClick={() => change('new')}>
            Add a day
          </Action>
        ))}
    </section>
  );
}

/** Everyone's place in the same work, side by side. */
function Together({ model, item, past }: { model: Library; item: Row; past: Told['past'] }) {
  const rows = model.people.flatMap(({ uid }) => {
    const now = past && standingIn(item, past, uid);
    return now ? [{ uid, now }] : [];
  });
  if (!rows.some((r) => r.uid !== model.uid)) return null;
  return (
    <section className="record-block" aria-label="Reading together">
      <Tip about="library.together" name="reading together">
        <h3 className="eyebrow">Reading together</h3>
      </Tip>
      {rows.map(({ uid, now }) => (
        <div className="stack tight" key={uid}>
          <p className="line">
            <span className="grow">{model.nameOf(uid)}</span>
            <span className="quiet">
              {now.status === 'Finished' ? (
                <>
                  Finished <Rating value={now.rating} />
                </>
              ) : (
                placeWords({ ...item.payload, ...now }, now.progress)
              )}
            </span>
          </p>
          <Far item={item} now={now} />
        </div>
      ))}
    </section>
  );
}

/** One work, as its card in a catalogue would hold it. */
export function Card({
  model,
  item,
  timer,
  editing,
  edit,
  close,
  finished,
  byAuthor,
}: {
  model: Library;
  item: Row;
  timer: Timer;
  editing: boolean;
  edit: (on: boolean) => void;
  close: () => void;
  finished: (item: Row) => void;
  /** Shows everything by one author. */
  byAuthor: (name: string) => void;
}) {
  const history = useHistory(model, item);
  const hand = useHandoff('library');
  const [ending, end] = useState(false);
  const p = item.payload;
  const { today, ctx, on } = model;
  const circle = !!model.space.circle;
  const now = standingFor(item, history, model.uid, circle);
  const shelved: Shelved = { item, now };
  const told: Told = { write: history.write, past: history };
  if (editing && model.canEdit(item))
    return <WorkForm model={model} item={item} done={() => edit(false)} />;
  const times = timesOf(item, history);
  const may = model.mayRead(item);
  const editable = model.canEdit(item);
  const move = (label: ReactNode, status: 'In Progress' | 'Want' | 'Shelved') =>
    editable && (
      <Action
        tone={status === 'In Progress' ? 'primary' : undefined}
        onClick={() => void tell(shelve(ctx, item, status))}
      >
        {label}
      </Action>
    );
  const until = p.borrowed?.until;
  const back = on('borrowed') && until && isValidLocalDate(until) ? until : undefined;
  const facts: [string, ReactNode][] = [
    ['Length', lengthWords(p)],
    [
      'Started',
      now.startedOn && isValidLocalDate(now.startedOn) && dateWords(now.startedOn, today),
    ],
    ['Mood', on('moods') && p.mood],
    [
      'Recommended by',
      p.by &&
        (p.by.targetId ? (
          <button
            type="button"
            className="wikilink"
            onClick={() => p.by && model.jump({ id: p.by.targetId, pluginId: p.by.targetPlugin })}
          >
            {p.by.label}
          </button>
        ) : (
          p.by.label
        )),
    ],
    ['Why', p.why],
    [
      'Borrowed from',
      on('borrowed') && p.borrowed && (
        <>
          {p.borrowed.from}
          {back &&
            (diff(today, back) < 0
              ? `, was to go back ${dayWords(back, today)}`
              : `, goes back ${dayWords(back, today)}`)}
        </>
      ),
    ],
    [
      'Web address',
      p.link && (
        <a
          className="outlink"
          href={p.link}
          target="_blank"
          rel="noopener noreferrer"
          referrerPolicy="no-referrer"
        >
          {p.link.replace(/^https?:\/\/(?:www\.)?/, '').slice(0, 60)}
        </a>
      ),
    ],
  ];
  const known = facts.filter(([, value]) => value);
  const note = hand('notes', { title: `Notes on ${p.title}`, tags: p.tags }, item);
  return (
    <>
      <p className="card-head">
        <span className="eyebrow">{formatOf(p)}</span>
        {p.creator && (
          <button
            type="button"
            className="author"
            aria-label={`Everything by ${p.creator}`}
            onClick={() => byAuthor(p.creator)}
          >
            {p.creator}
          </button>
        )}
      </p>
      {now.status === 'In Progress' && (
        <div className="stack tight">
          <p>{placeWords({ ...p, ...now }, now.progress)}</p>
          <Far {...shelved} />
          <TimeLeft model={model} {...shelved} />
          <Reading model={model} {...shelved} timer={timer} told={told} finished={finished} />
        </div>
      )}
      {now.status === 'Finished' && (
        <p>
          Finished
          {now.finishedOn && isValidLocalDate(now.finishedOn)
            ? ` ${dayWords(now.finishedOn, today)}`
            : now.finishedYear
              ? ` in ${now.finishedYear}`
              : ''}{' '}
          <Rating value={now.rating} />
        </p>
      )}
      {now.status === 'Shelved' && (
        <p>
          Put aside
          {now.progress > 0
            ? ` at ${placeWords({ ...p, ...now }, now.progress).toLocaleLowerCase()}`
            : ''}
          . It waits here for as long as you like.
        </p>
      )}
      {ending && (
        <EndingForm
          today={today}
          action="Finished"
          cancel={() => end(false)}
          save={(said) => {
            if (!tell(finishWork(ctx, item, said, told))) return;
            end(false);
          }}
        />
      )}
      {!ending && (
        <div className="line">
          {now.status === 'Want' && move('Start', 'In Progress')}
          {now.status === 'Shelved' && move('Take it up again', 'In Progress')}
          {(now.status === 'In Progress' || now.status === 'Shelved') &&
            move('Back to the Want list', 'Want')}
          {(now.status === 'In Progress' || now.status === 'Want') && move('Put aside', 'Shelved')}
          {now.status !== 'Finished' && may && (
            <Action onClick={() => end(true)}>Finished on another day…</Action>
          )}
          {now.status === 'Finished' && may && (
            <>
              <Action
                tone="tonal"
                onClick={() => void tell(readAgain(ctx, item, 'In Progress', told))}
              >
                Start again
              </Action>
              {editable && !circle && (
                <Action onClick={() => void tell(readAgain(ctx, item, 'Want', told))}>
                  Want it again some day
                </Action>
              )}
              {history.ready && (
                <Action tone="ghost" onClick={() => void tell(notFinished(ctx, item, told))}>
                  Not finished after all
                </Action>
              )}
            </>
          )}
        </div>
      )}
      {known.length > 0 && (
        <dl className="facts">
          {known.map(([name, value]) => (
            <Fragment key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </Fragment>
          ))}
        </dl>
      )}
      {p.body && (
        <Prose
          body={p.body}
          onWikiLink={(title) => {
            const to = addressOf(title, p.links, model.index);
            if (to) model.jump(to);
          }}
          leads={(title) => !!addressOf(title, p.links, model.index)}
        />
      )}
      {circle && <Together model={model} item={item} past={history} />}
      {on('quotes') && <WorkQuotes model={model} shelved={shelved} />}
      <Times model={model} item={item} told={told} times={times} />
      {on('sessions') && (
        <Days
          model={model}
          item={item}
          told={told}
          reads={history.reads}
          at={now.status === 'Finished' ? 0 : now.progress}
        />
      )}
      {editable && (
        <TagInput
          label="Tags"
          value={p.tags}
          onChange={(tags) => void model.update(item, { tags })}
        />
      )}
      {note && (
        <Action className="start" onClick={note}>
          Write a note about it
        </Action>
      )}
      <RecordFoot
        model={model}
        item={item}
        plugin="library"
        edit={() => edit(true)}
        close={close}
      />
    </>
  );
}
