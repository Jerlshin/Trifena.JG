import { Tip } from '@core/guide/Tip';
import { addMonthsLocalDate as addMonths, isValidLocalDate } from '@shared/dates/localDate';
import { type FormEvent, useState } from 'react';
import { Action } from '../../design-system/Primitives';
import { casesOf, feelingOf, feelings, nextLook, type Row } from './engine';
import type { Model } from './store';

const later = [
  ['90', 'In 90 days'],
  ['365', 'In a year'],
  ['day', 'On a day'],
  ['never', 'Not at all'],
] as const;
type Later = (typeof later)[number][0];
const other = 'Something else';

/** The one solemn moment: what was chosen, how it feels, and when to look at it again. */
export function Commit({ item, model }: { item: Row; model: Model }) {
  const p = item.payload;
  const cases = casesOf(p);
  const { today } = model;
  const reviews = model.on('reviews');
  const [picked, pick] = useState(p.leaning ?? '');
  const [own, write] = useState('');
  const known = cases.some((c) => c.option === picked);
  const free = !cases.length || picked === other;
  const chosen = free ? own.trim() : known ? picked : '';
  const [feeling, feel] = useState(feelingOf(p));
  const [when, plan] = useState<Later>('90');
  const [day, until] = useState<string>(addMonths(today, 1));
  const [again, repeat] = useState(false);
  const [used, use] = useState<string[]>([]);
  const looks =
    !reviews || when === 'never'
      ? undefined
      : when === 'day'
        ? isValidLocalDate(day) && day > today
          ? day
          : undefined
        : nextLook(Number(when), today);
  const unclear = reviews && when === 'day' && !looks;
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!chosen || unclear) return;
    const principles = model.principles.filter((x) => used.includes(x.id)).map(model.link);
    model.commit(item, chosen, {
      emotionalState: feeling,
      reviewDate: looks,
      reviewEvery: looks && again && when !== 'day' ? Number(when) : undefined,
      ...(principles.length ? { principles } : {}),
    });
  }
  return (
    <form className="record-block" aria-label="Decide" onSubmit={submit}>
      <Tip about="decisions.commit" name="deciding">
        <h3 className="eyebrow">{model.circle ? 'What you agreed on' : 'When you are ready'}</h3>
      </Tip>
      {cases.length > 0 && (
        <fieldset className="filters">
          <legend className="quiet">The way to go</legend>
          {[...cases.map((c) => c.option), other].map((option) => (
            <Action key={option} aria-pressed={picked === option} onClick={() => pick(option)}>
              {option}
            </Action>
          ))}
        </fieldset>
      )}
      {free && (
        <label className="field">
          In your own words
          <input maxLength={160} dir="auto" value={own} onChange={(e) => write(e.target.value)} />
        </label>
      )}
      <fieldset className="filters">
        <legend className="quiet">How do you feel about it?</legend>
        {[...feelings, ...(feeling && !feelings.includes(feeling) ? [feeling] : [])].map((f) => (
          <Action key={f} aria-pressed={feeling === f} onClick={() => feel(feeling === f ? '' : f)}>
            {f}
          </Action>
        ))}
      </fieldset>
      {reviews && (
        <fieldset className="filters">
          <legend className="quiet">Look back on it</legend>
          {later.map(([key, words]) => (
            <Action key={key} aria-pressed={when === key} onClick={() => plan(key)}>
              {words}
            </Action>
          ))}
        </fieldset>
      )}
      {reviews && when === 'day' && (
        <label className="field">
          Look back on
          <input type="date" min={today} value={day} onChange={(e) => until(e.target.value)} />
        </label>
      )}
      {looks && (
        <p className="quiet" role="status">
          This page comes back on {model.dayOf(looks)}.
        </p>
      )}
      {looks && when !== 'day' && (
        <label className="check-line">
          <input type="checkbox" checked={again} onChange={(e) => repeat(e.target.checked)} />
          And again after every look back
        </label>
      )}
      {model.principles.length > 0 && (
        <details className="disclosure">
          <summary>Principles you used{used.length ? ` · ${used.length}` : ''}</summary>
          <div>
            {model.principles.map(({ id, payload }) => (
              <label key={id} className="check-line">
                <input
                  type="checkbox"
                  checked={used.includes(id)}
                  onChange={() =>
                    use(used.includes(id) ? used.filter((x) => x !== id) : [...used, id])
                  }
                />
                {payload.title}
              </label>
            ))}
          </div>
        </details>
      )}
      <Action type="submit" tone="primary" className="commit" disabled={!chosen || unclear}>
        Decide and close the page
      </Action>
      <p className="quiet">
        You can still correct it until the end of tomorrow. After that the reasoning stays as it is.
      </p>
    </form>
  );
}

/** Not deciding is an end as well. */
export function LetGo({ item, model }: { item: Row; model: Model }) {
  const [why, write] = useState('');
  return (
    <details className="disclosure">
      <summary>Let this question go</summary>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          model.change(
            item,
            { phase: 'let_go', reason: why.trim() || undefined },
            'The question is let go',
          );
        }}
      >
        <label className="field">
          Why, if you want to say
          <input
            maxLength={300}
            dir="auto"
            placeholder="It answered itself"
            value={why}
            onChange={(e) => write(e.target.value)}
          />
        </label>
        <Action type="submit" className="start">
          Let it go
        </Action>
      </form>
    </details>
  );
}
