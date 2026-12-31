import { entryId } from '@core/data/documents';
import { useShellStore } from '@core/state/shellStore';
import { isValidLocalDate } from '@shared/dates/localDate';
import { type FormEvent, useState } from 'react';
import { QuickAdd } from '../../design-system/Fields';
import { Action } from '../../design-system/Primitives';
import {
  feelingOf,
  type Happened,
  isDue,
  nextLook,
  type Row,
  resultWords,
  reviewDay,
  reviewsOf,
  type Seen,
} from './engine';
import { Outcome } from './Marks';
import type { Model } from './store';

interface Part {
  item: Row;
  model: Model;
}
/** What was said to come and what came, apart from how the decision itself looks today. */
function Look({ item, model, look, done }: Part & { look?: Seen; done: () => void }) {
  const [opened] = useState(item);
  const p = opened.payload;
  const { today } = model;
  const [happened, say] = useState<Happened | undefined>(look?.happened);
  const [view, see] = useState(look?.view ?? '');
  const [lesson, learn] = useState(look?.lesson ?? '');
  const [again, repeat] = useState(p.reviewEvery ? String(p.reviewEvery) : '');
  const next = again ? { every: Number(again), day: nextLook(Number(again), today) } : undefined;
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!happened) return;
    const saved = model.review(
      opened,
      {
        id: look?.id ?? entryId(),
        day: look?.day || today,
        happened,
        view: view.trim(),
        lesson: lesson.trim(),
        by: look?.by || model.uid,
      },
      next,
    );
    if (!saved) return;
    useShellStore.getState().pushToast({ message: 'What you see now is kept', tone: 'positive' });
    done();
  }
  return (
    <form className="record-block" aria-label="Look back" onSubmit={submit}>
      <h3 className="eyebrow">{look ? 'Correct what you wrote' : 'How do you see it now?'}</h3>
      {p.expect && (
        <blockquote className="remark" dir="auto">
          <strong>You expected</strong>
          {p.expect}
        </blockquote>
      )}
      <fieldset className="filters">
        <legend className="quiet">{p.expect ? 'Did it happen?' : 'Did it go as you hoped?'}</legend>
        {(['yes', 'partly', 'no'] as const).map((key) => (
          <Action key={key} aria-pressed={happened === key} onClick={() => say(key)}>
            <Outcome happened={key} />
            {{ yes: 'Yes', partly: 'Partly', no: 'No' }[key]}
          </Action>
        ))}
      </fieldset>
      <label className="field">
        And the decision itself, apart from the result?
        <textarea
          maxLength={3000}
          dir="auto"
          placeholder="A good decision can turn out badly"
          value={view}
          onChange={(e) => see(e.target.value)}
        />
      </label>
      <label className="field">
        What did you learn?
        <textarea
          maxLength={3000}
          dir="auto"
          value={lesson}
          onChange={(e) => learn(e.target.value)}
        />
      </label>
      {!look && (
        <label className="field">
          Look at it again
          <select value={again} onChange={(e) => repeat(e.target.value)}>
            <option value="">No, this is enough</option>
            <option value="90">In 90 days</option>
            <option value="365">In a year</option>
          </select>
        </label>
      )}
      <div className="line">
        <Action type="submit" tone="primary" disabled={!happened}>
          Keep this
        </Action>
        <Action onClick={done}>Not now</Action>
      </div>
    </form>
  );
}
function Compared({ item, model, look, latest }: Part & { look: Seen; latest: boolean }) {
  const p = item.payload;
  const editable = model.canEdit(item);
  const [correcting, correct] = useState(false);
  const { lesson } = look;
  const title = lesson.slice(0, 140);
  const kept = model.principles.some((x) => x.payload.title === title);
  if (correcting) return <Look item={item} model={model} look={look} done={() => correct(false)} />;
  const feeling = feelingOf(p);
  return (
    <section className="record-block" aria-label={`Looked back ${look.day}`}>
      <h3 className="eyebrow">
        {look.day ? `Seen on ${model.dayOf(look.day)}` : 'Seen later'}
        {model.circle && look.by && ` · ${model.nameOf(look.by)}`}
      </h3>
      <dl className="then-now">
        {look.happened && (
          <>
            <div>
              <dt>{p.expect ? 'Expected' : 'Chosen'}</dt>
              <dd dir="auto">{p.expect || p.chosen}</dd>
            </div>
            <div>
              <dt>Now</dt>
              <dd className="came">
                <Outcome happened={look.happened} />
                {resultWords(p)[look.happened]}
              </dd>
            </div>
          </>
        )}
        {look.view && (
          <>
            <div>
              <dt>Felt then</dt>
              <dd>{feeling || 'Not written down'}</dd>
            </div>
            <div>
              <dt>Seen now</dt>
              <dd className="record-text" dir="auto">
                {look.view}
              </dd>
            </div>
          </>
        )}
      </dl>
      {lesson && (
        <blockquote className="remark lesson" dir="auto">
          <strong>What it taught</strong>
          {lesson}
        </blockquote>
      )}
      {(editable || (lesson && model.canAdd)) && (
        <div className="line">
          {lesson && model.on('principles') && model.canAdd && !kept && (
            <Action
              tone="tonal"
              onClick={() => {
                const from = model.link(item);
                const saved = model.add({
                  kind: 'principle',
                  title,
                  context: lesson.length > title.length ? lesson : '',
                  tags: p.tags,
                  links: [from],
                });
                if (saved)
                  useShellStore.getState().pushToast({ message: 'Kept among your principles' });
              }}
            >
              Keep as a principle
            </Action>
          )}
          {editable && latest && (
            <Action tone="ghost" onClick={() => correct(true)}>
              Correct
            </Action>
          )}
        </div>
      )}
    </section>
  );
}

/** The day this page comes back, and moving it. */
function NextDay({ item, model }: Part) {
  const day = reviewDay(item.payload);
  const [to, move] = useState<string>(day ?? nextLook(90, model.today));
  const fits = isValidLocalDate(to) && to >= model.today;
  return (
    <details className="disclosure">
      <summary>{day ? 'Move the day' : 'Look at it again some day'}</summary>
      <form
        className="controls"
        onSubmit={(e) => {
          e.preventDefault();
          if (!isValidLocalDate(to) || !fits) return;
          model.change(
            item,
            { reviewDate: to, status: 'Open' },
            `This page comes back on ${model.dayOf(to)}`,
          );
          e.currentTarget.closest('details')?.removeAttribute('open');
        }}
      >
        <label className="field">
          Look back on
          <input type="date" min={model.today} value={to} onChange={(e) => move(e.target.value)} />
        </label>
        <Action type="submit" disabled={!fits}>
          Keep this day
        </Action>
      </form>
    </details>
  );
}

/** The right page of a decision: still to come at first, then what the months brought. */
export function Now({ item, model }: Part) {
  const p = item.payload;
  const editable = model.canEdit(item);
  const [early, open] = useState(false);
  const looks = reviewsOf(p);
  const reviews = model.on('reviews');
  const day = reviews ? reviewDay(p) : undefined;
  const due = reviews && isDue(p, model.today);
  const [later, put] = useState(false);
  const writing = editable && (early || (due && !later));
  return (
    <>
      {looks.map((look, i) => (
        <Compared
          key={look.id}
          item={item}
          model={model}
          look={look}
          latest={i === looks.length - 1}
        />
      ))}
      {writing ? (
        <Look
          key={looks.length}
          item={item}
          model={model}
          done={() => {
            open(false);
            put(true);
          }}
        />
      ) : (
        <section className="record-block" aria-label="Still to come">
          <h3 className="eyebrow">{day ? 'Still to come' : looks.length ? 'For now' : 'Later'}</h3>
          <p className="quiet">
            {day
              ? due
                ? `This page has been waiting since ${model.dayOf(day)}. There is no hurry.`
                : `This side stays open until ${model.dayOf(day)}.`
              : looks.length
                ? 'No other look back is planned.'
                : 'No look back is planned.'}
          </p>
          {editable && reviews && (
            <>
              <Action className="start" onClick={() => open(true)}>
                {due ? 'Look back now' : 'Look back early'}
              </Action>
              <NextDay key={day} item={item} model={model} />
            </>
          )}
        </section>
      )}
      {(editable || !!p.later?.length) && (
        <section className="record-block" aria-label="Added later">
          <h3 className="eyebrow">Added later</h3>
          {[...(p.later ?? [])]
            .sort((a, b) => a.day.localeCompare(b.day))
            .map((note) => (
              <blockquote key={note.id} className="remark" dir="auto">
                <strong>
                  {model.dayOf(note.day)}
                  {model.circle && ` · ${model.nameOf(note.by)}`}
                </strong>
                {note.text}
              </blockquote>
            ))}
          {editable && (
            <QuickAdd
              label="Add a note with today’s date"
              placeholder="Something that came up since"
              maxLength={1000}
              add={(text) => {
                const note = { id: entryId(), day: model.today, text, by: model.uid };
                model.change(item, { later: [...(p.later ?? []), note] });
              }}
            />
          )}
        </section>
      )}
    </>
  );
}
