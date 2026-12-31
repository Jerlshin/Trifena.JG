import { useHandoff } from '@core/capture/handoff';
import { cash } from '@core/ui/cash';
import { Fragment, type ReactNode, useState } from 'react';
import { FreshnessBar } from '../../design-system/Freshness';
import { Action } from '../../design-system/Primitives';
import {
  type Care,
  careWords,
  costsIn,
  countOnce,
  onDay,
  type Paid,
  type Past,
  rhythmWords,
  tagOf,
} from './engine';
import { DidForm } from './Form';
import { barWords, type Later, turnWords } from './House';
import { type Model, referTo, useLedger, type WorkLog } from './model';

const verbs = { done: 'Done', skip: 'Left out this time', repair: 'Repaired', share: '' } as const;

/** Hands one cost over. Undefined where Money is off, or there is nothing to hand over. */
export function useToMoney(model: Model) {
  const hand = useHandoff('home');
  return ({ of, day, work }: Past) => {
    if (!work.minor || !work.currency || !model.on('costs')) return undefined;
    const p = of.payload;
    const thing = p.kind === 'asset' ? p.title : p.asset?.label;
    return hand(
      'money',
      {
        title: work.line || p.title,
        day,
        minorUnits: work.minor,
        currency: work.currency,
        tags: thing ? [tagOf(thing)] : undefined,
        links: p.asset ? [p.asset] : undefined,
      },
      of,
    );
  };
}
/** One time in the history. It opens in its place, so it can be put right or taken out. */
export function Time({
  model,
  work,
  past,
  name,
  said,
  paid,
}: {
  model: Model;
  work: WorkLog;
  past: Past;
  /** What stands first: the day, or what was done when the day stands beside it. */
  name: string;
  said?: string;
  /** What Money holds for it, once it was handed over. */
  paid?: Paid & { ledger: boolean };
}) {
  const [open, set] = useState(false);
  const toMoney = useToMoney(model)(past);
  const { of, work: w, times = 1 } = past;
  const who = w.who ?? w.by;
  const cost = paid ?? (w.minor && w.currency ? { minor: w.minor, currency: w.currency } : null);
  const words = (
    <>
      <strong dir="auto">{name}</strong>
      <small dir="auto">
        {[
          said,
          times > 1 && `${times} times`,
          model.space.circle && who && model.nameOf(who),
          w.mins && `${w.mins} min`,
          w.line,
        ]
          .filter(Boolean)
          .join(' · ')}
      </small>
    </>
  );
  return (
    <>
      <div className="entry">
        {work.own(past) ? (
          <button
            type="button"
            className="entry-name"
            aria-expanded={open}
            onClick={() => set(!open)}
          >
            {words}
          </button>
        ) : (
          <span className="entry-name">{words}</span>
        )}
        {model.on('costs') && cost && (
          <span className="entry-value">
            {cash(cost.minor, cost.currency)}
            {paid?.ledger && <small className="quiet"> in Money</small>}
          </span>
        )}
        {!paid?.ledger && toMoney && (
          <Action tone="ghost" aria-label={`Add to Money: ${w.line || name}`} onClick={toMoney}>
            Add to Money
          </Action>
        )}
      </div>
      {open && (
        <div className="stack amend">
          {w.kind !== 'skip' && (
            <DidForm
              model={model}
              item={of}
              past={past}
              kind={w.kind === 'repair' ? 'repair' : 'done'}
              save={(did) => {
                const kept = work.correct(past, did);
                if (kept) set(false);
                return kept;
              }}
            />
          )}
          <Action
            tone="ghost"
            onClick={() => {
              if (work.remove(past)) set(false);
            }}
          >
            Take it out of the history
          </Action>
        </div>
      )}
    </>
  );
}

const few = 6;
export function ChoreView({
  model,
  work,
  care,
  later,
  open,
  children,
}: {
  model: Model;
  work: WorkLog;
  care: Care;
  later: Later;
  open: (id: string) => void;
  children: ReactNode;
}) {
  const { today } = model;
  const { item } = care;
  const p = item.payload;
  const [telling, tell] = useState(false);
  const [all, showAll] = useState(false);
  const hand = useHandoff('home');
  const may = model.may(item) !== 'look';
  const past = work.of(item.id);
  const ledger = useLedger(
    model.on('costs') ? [referTo(model, item).uri ?? ''].filter(Boolean) : [],
  );
  const paid = new Map(
    countOnce(costsIn(past), Object.values(ledger).flat()).all.map((x) => [x.id, x]),
  );
  const thing = p.asset && model.assets.find((a) => a.id === p.asset?.targetId);
  const draft = {
    title: p.title,
    body: p.body || undefined,
    day: care.due && care.due > today ? care.due : today,
    minutes: p.mins,
    links: p.asset ? [p.asset] : undefined,
  };
  const task = hand('tasks', draft, item);
  const time = hand('rhythm', draft, item);
  return (
    <>
      <div className="line">
        <div className="grow">
          <p className="lead">{careWords(care, today)}</p>
          <p className="quiet">
            {[p.room, rhythmWords(p).toLowerCase(), turnWords(model, item)]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        {may && p.lastDone !== today && (
          <Action tone="primary" onClick={() => work.done(item)}>
            Done today
          </Action>
        )}
      </div>
      <FreshnessBar
        label={p.title}
        since={care.since}
        every={care.usual}
        words={barWords(care, today)}
      />
      {may && (
        <div className="line">
          <Action tone="tonal" aria-expanded={telling} onClick={() => tell(!telling)}>
            {model.on('costs') ? 'Add a day, time or cost' : 'Add a day or time'}
          </Action>
          {p.lastDone !== today && care.left !== undefined && (
            <Action tone="ghost" onClick={() => later(item)}>
              Not now
            </Action>
          )}
        </div>
      )}
      {telling && (
        <DidForm
          model={model}
          item={item}
          save={(did) => {
            const kept = work.done(item, did);
            if (kept) tell(false);
            return kept;
          }}
        />
      )}
      <Facts
        rows={[
          [
            'Belongs to',
            model.on('assets') &&
              (thing ? (
                <button type="button" className="word" onClick={() => open(thing.id)}>
                  {thing.payload.title}
                </button>
              ) : (
                p.asset?.label
              )),
          ],
          ['Usually', p.mins && `${p.mins} min`],
        ]}
      />
      {p.body && (
        <p className="record-text" dir="auto">
          {p.body}
        </p>
      )}
      {(time || task) && may && (
        <div className="line">
          {time && <Action onClick={time}>Set a time for it</Action>}
          {task && <Action onClick={task}>Make it a task</Action>}
        </div>
      )}
      {past.length > 0 && (
        <section className="record-block" aria-label="History">
          <h3 className="eyebrow">History</h3>
          <div>
            {(all ? past : past.slice(0, few)).map((x) => (
              <Time
                key={x.key ?? x.day}
                model={model}
                work={work}
                past={x}
                name={onDay(x.day, today)}
                said={x.work.kind === 'done' ? undefined : verbs[x.work.kind]}
                paid={paid.get(x.key ?? '')}
              />
            ))}
          </div>
          {past.length > few && !all && (
            <Action onClick={() => showAll(true)}>Show all {past.length}</Action>
          )}
        </section>
      )}
      {children}
    </>
  );
}
export type Fact = readonly [name: string, value: ReactNode];
/** Only what is known. */
export function Facts({ rows }: { rows: readonly Fact[] }) {
  const known = rows.filter(([, value]) => value);
  if (!known.length) return null;
  return (
    <dl className="facts">
      {known.map(([name, value]) => (
        <Fragment key={name}>
          <dt>{name}</dt>
          <dd dir="auto">{value}</dd>
        </Fragment>
      ))}
    </dl>
  );
}
