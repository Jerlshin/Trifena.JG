import { logKey, useLog } from '@core/data/logs';
import { Tip } from '@core/guide/Tip';
import { type FormEvent, useState } from 'react';
import { Action } from '../../design-system/Primitives';
import { casesOf, type Leaning, leaningsOf, leaningWords, phaseOf, type Row } from './engine';
import { type Model, plugin } from './store';

function Lean({
  item,
  own,
  keep,
  cancel,
}: {
  item: Row;
  own?: Leaning;
  keep: (leaning: Omit<Leaning, 'by'>) => void;
  cancel?: () => void;
}) {
  const cases = casesOf(item.payload);
  const [caseId, pick] = useState(own?.caseId ?? '');
  const [why, explain] = useState(own?.why ?? '');
  const known = cases.some((c) => c.id === caseId) ? caseId : '';
  function submit(e: FormEvent) {
    e.preventDefault();
    if (known || why.trim()) keep({ caseId: known, why: why.trim() });
  }
  return (
    <form className="stack" aria-label="What you lean to" onSubmit={submit}>
      <p className="quiet">
        Everyone in this circle who can open Decisions will see what you write here, with your name.
      </p>
      {cases.length > 0 && (
        <fieldset className="filters">
          <legend className="quiet">What do you lean to?</legend>
          {cases.map((c) => (
            <Action
              key={c.id}
              aria-pressed={known === c.id}
              onClick={() => pick(known === c.id ? '' : c.id)}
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
      <div className="line">
        <Action type="submit" tone="tonal" disabled={!known && !why.trim()}>
          Show it to the circle
        </Action>
        {cancel && <Action onClick={cancel}>Leave it as it was</Action>}
      </div>
    </form>
  );
}

/** What each person in a circle leans to, before the group decides. */
export function Leanings({ item, model }: { item: Row; model: Model }) {
  const { uid, today } = model;
  // A question asked in December may still be open in January.
  const log = useLog<Omit<Leaning, 'by'>>(plugin, 2);
  const [changing, change] = useState(false);
  const all = leaningsOf(log.marks, item.id);
  const own = all.find((l) => l.by === uid);
  const cases = casesOf(item.payload);
  const may = phaseOf(item.payload) === 'weighing' && model.canAdd && log.ready;
  if (!all.length && !may) return null;
  return (
    <section className="record-block" aria-label="What each of us leans to">
      <Tip about="decisions.leaning" name="leaning one way">
        <h3 className="eyebrow">What each of us leans to</h3>
      </Tip>
      {all.length > 0 && (
        <>
          <p>{leaningWords(all, cases)}</p>
          <ul className="leanings">
            {all.map((l) => {
              const option = cases.find((c) => c.id === l.caseId)?.option;
              return (
                <li key={l.by}>
                  <strong>
                    {model.nameOf(l.by)}
                    {l.caseId && (
                      <span dir="auto">: {option ?? 'an option that is not here any more'}</span>
                    )}
                  </strong>
                  {l.why && (
                    <p className="record-text" dir="auto">
                      {l.why}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
      {may &&
        (!own || changing ? (
          <Lean
            item={item}
            own={own}
            keep={(leaning) => {
              log.write(
                today,
                logKey(item.id, uid),
                leaning,
                'The circle can see what you lean to',
              );
              change(false);
            }}
            cancel={own && (() => change(false))}
          />
        ) : (
          <Action className="start" onClick={() => change(true)}>
            Change what you wrote
          </Action>
        ))}
    </section>
  );
}
