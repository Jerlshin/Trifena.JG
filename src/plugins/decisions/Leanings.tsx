import { base, change } from '@core/data/documents';
import { logKey, useLog } from '@core/data/logs';
import {
  addDaysLocalDate as add,
  formatLocalDate as format,
  isValidLocalDate,
  localMidnightMillis,
} from '@shared/dates/localDate';
import type { BaseDocument } from '@shared/schemas/base';
import { type FormEvent, useEffect, useState } from 'react';
import { Action } from '../../design-system/Primitives';
import { casesOf, type Leaning, leaningWords, phaseOf, type Row } from './engine';
import { type Model, plugin } from './store';

type Kept = BaseDocument & Leaning;
const nameOf = (id: string, uid: string) => `${id}_${uid}`;

/** Asks everybody first. The day is set once, because moving it could show some answers early. */
function Ask({ item, model }: { item: Row; model: Model }) {
  const { today, profile } = model;
  const [day, set] = useState<string>(add(today, 2));
  const fits = isValidLocalDate(day) && day > today;
  return (
    <details className="disclosure">
      <summary>Ask everybody first</summary>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (!isValidLocalDate(day) || !fits) return;
          model.change(item, {
            opensOn: day,
            opensAt: localMidnightMillis(day, profile.timezone),
          });
        }}
      >
        <p className="quiet">
          Everybody writes down what they lean to. Until midnight at the start of the day you choose
          nobody can read what another person wrote, and then all of it opens together. The day
          cannot be moved afterwards.
        </p>
        <label className="field">
          They open on
          <input
            type="date"
            min={add(today, 1)}
            value={day}
            onChange={(e) => set(e.target.value)}
          />
        </label>
        <Action type="submit" className="start" disabled={!fits}>
          Ask everybody
        </Action>
      </form>
    </details>
  );
}

function Lean({ item, model, log }: { item: Row; model: Model; log: ReturnType<typeof useLog> }) {
  const { today, uid, space, repo } = model;
  const { opensAt = 0 } = item.payload;
  const cases = casesOf(item.payload);
  const [choice, pick] = useState('');
  const [why, explain] = useState('');
  const [state, tell] = useState<'' | 'sending' | 'failed'>('');
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!choice.trim() && !why.trim()) return;
    tell('sending');
    const leaning: Kept = {
      ...base(nameOf(item.id, uid)),
      author: uid,
      decision: item.id,
      choice: choice.trim(),
      why: why.trim(),
      opensAt,
    };
    try {
      // Others wait for this, so it is only called sealed once the server has it.
      await repo.write([
        change(`${space.root}/leanings`, leaning),
        log.change(today, logKey(item.id, uid), {}),
      ]);
    } catch {
      tell('failed');
    }
  }
  return (
    <form className="stack" aria-label="What you lean to" onSubmit={submit}>
      {cases.length > 0 && (
        <fieldset className="filters">
          <legend className="quiet">What do you lean to?</legend>
          {cases.map((c) => (
            <Action
              key={c.id}
              aria-pressed={choice === c.option}
              onClick={() => pick(choice === c.option ? '' : c.option)}
            >
              {c.option}
            </Action>
          ))}
        </fieldset>
      )}
      <label className="field">
        {cases.length ? 'Why?' : 'What do you lean to, and why?'}
        <textarea
          maxLength={2000}
          dir="auto"
          value={why}
          onChange={(e) => explain(e.target.value)}
        />
      </label>
      <p className="quiet">
        Nobody else can read this before the day, and it cannot be changed once it is sealed.
      </p>
      {state === 'failed' && (
        <p role="alert">
          This could not be sealed. Your words are still here. Please check the connection and try
          again.
        </p>
      )}
      <Action
        type="submit"
        tone="tonal"
        className="start"
        disabled={state === 'sending' || !(choice || why.trim())}
      >
        {state === 'sending' ? 'Sealing…' : 'Seal it'}
      </Action>
    </form>
  );
}

/** True from the moment the leanings open, also while the page stays on screen. */
function useOpened(at: number) {
  const [now, tick] = useState(Date.now);
  const open = now >= at;
  useEffect(() => {
    if (open) return;
    const timer = setInterval(() => tick(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, [open]);
  return open;
}
function useAnswers(model: Model, id: string, who: readonly string[]) {
  const { repo, space } = model;
  const [found, set] = useState<{ of: string; rows: Kept[]; missing: boolean }>();
  const [again, retry] = useState(0);
  const of = who.join();
  useEffect(() => {
    if (!of) return;
    let live = true;
    void Promise.allSettled(
      of.split(',').map((uid) => repo.read<Kept>(`${space.root}/leanings/${nameOf(id, uid)}`)),
    ).then((all) => {
      if (!live) return;
      const rows = all.flatMap((r) => (r.status === 'fulfilled' && r.value ? [r.value] : []));
      set({ of, rows, missing: rows.length < all.length });
    });
    return () => {
      live = false;
    };
  }, [repo, space.root, id, of, again]);
  return {
    rows: found?.of === of ? found.rows : undefined,
    missing: found?.of === of && found.missing,
    retry: () => retry(again + 1),
  };
}

function Sealed({ item, model }: { item: Row; model: Model }) {
  const { uid } = model;
  const { opensAt = 0, opensOn } = item.payload;
  // A question asked in December may open in January.
  const log = useLog<object>(plugin, 2);
  const open = useOpened(opensAt);
  const start = logKey(item.id, '');
  const by = Object.entries(log.marks).flatMap(([key, m]) => (key.startsWith(start) ? [m.by] : []));
  const mine = by.includes(uid);
  const answers = useAnswers(model, item.id, open ? [...by].sort() : mine ? [uid] : []);
  const cases = casesOf(item.payload).map((c) => c.option);
  const weighing = phaseOf(item.payload) === 'weighing';
  const day = opensOn ? format(opensOn) : '';
  return (
    <>
      <p className="quiet">
        {open
          ? by.length
            ? leaningWords(answers.rows ?? [], cases)
            : 'Nobody wrote down a leaning.'
          : `All of it opens on ${day}. ${
              by.length
                ? `Sealed so far: ${by.map(model.nameOf).join(', ')}.`
                : 'Nobody has sealed one yet.'
            }`}
      </p>
      {!!answers.rows?.length && (
        <ul className="leanings">
          {answers.rows.map((r) => (
            <li key={r.id}>
              <strong>
                {model.nameOf(r.author)}
                {r.choice && <span dir="auto">: {r.choice}</span>}
              </strong>
              {r.why && (
                <p className="record-text" dir="auto">
                  {r.why}
                </p>
              )}
              {!open && <small className="quiet">Only you can read this for now.</small>}
            </li>
          ))}
        </ul>
      )}
      {answers.missing && (
        <div className="line">
          <p className="quiet grow">Not everything could be opened yet.</p>
          <Action onClick={answers.retry}>Try again</Action>
        </div>
      )}
      {!open && weighing && !mine && log.ready && model.canAdd && (
        <Lean item={item} model={model} log={log} />
      )}
    </>
  );
}

/** What each person in a circle leans to, before the group decides. */
export function Leanings({ item, model }: { item: Row; model: Model }) {
  const asked = !!item.payload.opensAt;
  const weighing = phaseOf(item.payload) === 'weighing';
  if (!asked && !(weighing && model.canEdit(item))) return null;
  return (
    <section className="record-block" aria-label="What each of us leans to">
      <h3 className="eyebrow">What each of us leans to</h3>
      {asked ? <Sealed item={item} model={model} /> : <Ask item={item} model={model} />}
    </section>
  );
}
