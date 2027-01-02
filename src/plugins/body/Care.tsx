import { type Item, makeItem, type useItems } from '@core/data/items';
import { Tip } from '@core/guide/Tip';
import { RecordFoot } from '@core/ui/Record';
import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  formatLocalDate as format,
} from '@shared/dates/localDate';
import { type FormEvent, useState } from 'react';
import { Action } from '../../design-system/Primitives';
import { Spans } from '../../design-system/Spans';
import { Empty, Sheet } from '../../design-system/Surface';
import { type Care, doses, leftNow, minuteOf, planned, runsOut } from './engine';
import { type Diary, timeNow } from './useBody';
import { clock, doseWords } from './words';

export type Items = ReturnType<typeof useItems<Care>>;
type Part = { model: Items; diary: Diary; today: Day };
export const careOf = ({ items }: Items) => items.filter((i) => i.payload.kind === 'care');

/** What was noted for a day. An earlier version kept a tick without a time on the item itself. */
const takenOn = ({ id, payload }: Item<Care>, { noted, day }: Diary) =>
  noted.meds[id] ?? (payload.activity[day] ? [''] : []);

/** The planned times of one item and what became of them. One tap notes the time it is now. */
export function Doses({ item, model, diary, today }: Part & { item: Item<Care> }) {
  const { day, save, timezone } = diary;
  const { payload, id } = item;
  const taken = takenOn(item, diary);
  const now = timeNow(timezone);
  const late = day < today;
  const rows = doses(payload, taken, day);
  function keep(change: (taken: string[]) => string[], say: string) {
    const old = payload.activity[day] ? [''] : [];
    save(({ meds }) => {
      const next = change(meds?.[id] ?? old).sort();
      return { meds: { [id]: next.length ? next : null } };
    }, say);
    // The tick of an earlier version has moved into the day, so it must not stay on the item too.
    if (!diary.noted.meds[id] && old.length) {
      const { [day]: _, ...activity } = payload.activity;
      model.update(item, { activity });
    }
  }
  /** On an earlier day the planned time is the better guess, and nothing is said without one. */
  const note = (at: string | null) => (late ? (at ?? '') : now);
  if (!rows.length) return <p className="quiet">Not planned for this day.</p>;
  return (
    <ul className="doses">
      {rows.map((dose, i) => {
        const { at } = dose;
        const name = `${payload.title}${at ? `, planned for ${clock(at)}` : ''}`;
        return (
          <li className="line" key={`${at} ${dose.taken} ${i}`}>
            <span className={dose.taken === null ? 'grow quiet' : 'grow'}>
              {doseWords(dose, late ? null : now)}
              {at && dose.taken !== null && (
                <small className="quiet under">Planned for {clock(at)}</small>
              )}
              {at && dose.taken === null && (late || at <= now) && (
                <small className="quiet under">Planned for {clock(at)}</small>
              )}
            </span>
            {dose.taken === null ? (
              <Action
                tone="tonal"
                aria-label={`${name}: note as taken`}
                onClick={() => {
                  const time = note(at);
                  keep((all) => [...all, time], time ? `Taken ${clock(time)}` : 'Taken');
                }}
              >
                Taken
              </Action>
            ) : (
              <Action
                tone="ghost"
                aria-label={`Take back: ${name}`}
                onClick={() => {
                  keep((all) => {
                    const gone = all.indexOf(dose.taken ?? '');
                    return all.filter((_, k) => k !== gone);
                  }, 'Taken back');
                }}
              >
                Take back
              </Action>
            )}
          </li>
        );
      })}
    </ul>
  );
}
/** The day's care on the first page: only what is planned for it or was noted. */
export function CareToday({ model, diary, today, open }: Part & { open: (id: string) => void }) {
  const items = careOf(model).filter(
    (i) => planned(i.payload, diary.day) || takenOn(i, diary).length,
  );
  if (!items.length) return null;
  return (
    <section className="vital" aria-labelledby="care-today">
      <Tip about="body.care" name="care and medicine">
        <h2 className="eyebrow" id="care-today">
          Care
        </h2>
      </Tip>
      {items.map((item) => (
        <div className="care-item" key={item.id}>
          <button type="button" className="entry-name" onClick={() => open(item.id)}>
            <strong>{item.payload.title}</strong>
          </button>
          <Doses item={item} model={model} diary={diary} today={today} />
        </div>
      ))}
    </section>
  );
}
const daysShort = [1, 2, 3, 4, 5, 6, 0].map((d) => ({
  d,
  // 4 January 2026 was a Sunday.
  short: format(add('2026-01-04', d), undefined, { weekday: 'short' }),
}));
const whole = (text: string) => {
  const n = Number(text.trim());
  return text.trim() && Number.isInteger(n) && n >= 0 && n <= 100_000 ? n : null;
};
export function CareForm({
  model,
  diary,
  today,
  item,
  done,
}: Part & { item?: Item<Care>; done: () => void }) {
  const old = item?.payload;
  const here = old ? leftNow(old, today) : null;
  const [title, name] = useState(old?.title ?? '');
  const [note, write] = useState(old?.body ?? '');
  const [times, plan] = useState(old?.times ?? ['08:00']);
  const [days, pick] = useState(old?.days ?? []);
  const [left, count] = useState(here === null ? '' : String(here));
  const [per, need] = useState(old?.perDay ? String(old.perDay) : '');
  const [problem, fail] = useState('');
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return fail('Give it a name first.');
    const [there, daily] = [whole(left), whole(per)];
    if (left.trim() && there === null) return fail('How many are left is a whole number.');
    if (per.trim() && !daily) return fail('How many a day is a whole number from 1.');
    const at = [...new Set(times.filter(Boolean))].sort();
    const {
      left: _l,
      perDay: _p,
      refillAt,
      times: _t,
      days: _d,
      ...rest
    } = old ??
    ({
      kind: 'care',
      category: 'Care',
      targetMins: 0,
      tags: [],
      links: [],
      activity: {},
    } as unknown as Care);
    const next: Care = {
      ...rest,
      title: title.trim(),
      body: note.trim(),
      ...(at.length ? { times: at } : {}),
      ...(days.length && days.length < 7 ? { days: [...days].sort() } : {}),
      ...(there !== null ? { left: there } : {}),
      ...(daily ? { perDay: daily } : {}),
    };
    if (there !== null) {
      const same =
        old &&
        there === here &&
        JSON.stringify([old.times, old.days, old.perDay]) ===
          JSON.stringify([next.times, next.days, next.perDay]);
      // What was taken today is no longer in the box, so the count begins with tomorrow.
      const rows = item && diary.day === today ? doses(next, takenOn(item, diary), today) : [];
      const through = rows.length > 0 && rows.every((r) => r.taken !== null);
      const out = same ? refillAt : runsOut(next, through ? add(today, 1) : today);
      if (same && old?.left !== undefined) next.left = old.left;
      if (out) next.refillAt = out;
    }
    const saved = item
      ? model.edit(item, { ...item, payload: next })
      : model.save(makeItem(model.uid, next, false));
    if (saved) done();
  }
  return (
    <form className="stack" onSubmit={submit}>
      <label className="field">
        Name
        <input
          maxLength={120}
          placeholder="Vitamin D, stretching, eye drops…"
          value={title}
          onChange={(e) => name(e.target.value)}
        />
      </label>
      <fieldset className="stack tight">
        <legend className="quiet">Times (optional)</legend>
        <div className="chips">
          {times.map((t, i) => (
            <span className="line" key={i}>
              <input
                className="input"
                type="time"
                aria-label={`Time ${i + 1}`}
                value={t}
                onChange={(e) => plan(times.map((old, k) => (k === i ? e.target.value : old)))}
              />
              <Action
                tone="ghost"
                aria-label={`Remove time ${i + 1}`}
                onClick={() => plan(times.filter((_, k) => k !== i))}
              >
                Remove
              </Action>
            </span>
          ))}
          {times.length < 8 && (
            <Action onClick={() => plan([...times, times.length ? '20:00' : '08:00'])}>
              Add a time
            </Action>
          )}
        </div>
      </fieldset>
      <fieldset className="stack tight">
        <legend className="quiet">Days, none means every day</legend>
        <div className="chips">
          {daysShort.map(({ d, short }) => (
            <Action
              key={d}
              aria-pressed={days.includes(d)}
              onClick={() => pick(days.includes(d) ? days.filter((x) => x !== d) : [...days, d])}
            >
              {short}
            </Action>
          ))}
        </div>
      </fieldset>
      <div className="controls">
        <label className="field">
          How many are there now (optional)
          <input inputMode="numeric" value={left} onChange={(e) => count(e.target.value)} />
        </label>
        <label className="field">
          How many a day (optional)
          <input
            inputMode="numeric"
            placeholder={String(times.length || 1)}
            value={per}
            onChange={(e) => need(e.target.value)}
          />
        </label>
      </div>
      <label className="field">
        Note (optional)
        <textarea rows={2} maxLength={600} value={note} onChange={(e) => write(e.target.value)} />
      </label>
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
      <div className="sheet-actions">
        <Action type="submit" tone="primary">
          Save
        </Action>
        <Action tone="ghost" onClick={done}>
          Cancel
        </Action>
      </div>
    </form>
  );
}
const planWords = ({ times, days }: Care) => {
  const on = days?.length
    ? daysShort
        .filter(({ d }) => days.includes(d))
        .map((d) => d.short)
        .join(', ')
    : 'Every day';
  return times?.length ? `${on} at ${times.map(clock).join(', ')}` : on;
};
const stock = (item: Care, today: Day) => {
  const left = leftNow(item, today);
  if (left === null || !item.refillAt) return '';
  return left
    ? `About ${left} left if taken as planned. Refill by ${format(item.refillAt as Day)}`
    : `Used up since ${format(item.refillAt as Day)} if taken as planned`;
};
export function CareSheet({
  item,
  close,
  ...part
}: Part & { item: Item<Care>; close: () => void }) {
  const [editing, edit] = useState(false);
  const { payload } = item;
  const { model, today } = part;
  if (editing)
    return (
      <Sheet stowable title="Edit care" close={() => edit(false)}>
        <CareForm {...part} item={item} done={() => edit(false)} />
      </Sheet>
    );
  return (
    <Sheet title={payload.title} close={close}>
      <p>{planWords(payload)}</p>
      {payload.body && <p className="record-text">{payload.body}</p>}
      {stock(payload, today) && <p>{stock(payload, today)}.</p>}
      <Doses {...part} item={item} />
      <RecordFoot
        model={model}
        item={item}
        plugin="body"
        sharing={false}
        edit={() => edit(true)}
        close={close}
      />
    </Sheet>
  );
}
/** Everything there is to take or do, and the shape of the day. */
export function CareTab({ open, ...part }: Part & { open: (id: string) => void }) {
  const { model, diary, today } = part;
  const [adding, set] = useState(false);
  const items = careOf(model);
  const day = items.flatMap((item) =>
    doses(item.payload, takenOn(item, diary), diary.day).flatMap((dose, i) => {
      const at = dose.taken || dose.at;
      if (!at) return [];
      const minute = minuteOf(at);
      return [
        {
          id: `${item.id} ${i}`,
          label: item.payload.title,
          from: minute,
          to: minute,
          kind: dose.taken === null ? ('outline' as const) : ('solid' as const),
          words: `${doseWords(dose, null)}${dose.at ? `, planned for ${clock(dose.at)}` : ''}`,
        },
      ];
    }),
  );
  return (
    <div className="stack">
      {items.length ? (
        <>
          <ul className="entries">
            {items.map((item) => (
              <li className="care-item" key={item.id}>
                <button type="button" className="entry-name" onClick={() => open(item.id)}>
                  <strong>{item.payload.title}</strong>
                  <small>
                    {[planWords(item.payload), stock(item.payload, today)]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                </button>
                <Doses {...part} item={item} />
              </li>
            ))}
          </ul>
          {day.length > 0 && (
            <div className="care-chart">
              <Spans
                axis="minutes"
                range={[0, 1440]}
                label="Care over the day"
                finding={`${day.filter((d) => d.kind === 'solid').length} of ${day.length} noted.`}
                rows={day}
                kinds={{ solid: 'Noted', outline: 'Planned' }}
              />
            </div>
          )}
        </>
      ) : (
        <Empty motif="blossom">
          <h2>Something to take or to do?</h2>
          <p>Write down what and when. A tap notes the time.</p>
        </Empty>
      )}
      {model.canAdd && (
        <Action tone="primary" className="start" onClick={() => set(true)}>
          Add care or medicine
        </Action>
      )}
      <p className="quiet">
        This page is a notebook and not a medical device. It gives no advice on doses and does not
        know which medicines go together. Your doctor or pharmacist does.
      </p>
      {adding && (
        <Sheet stowable title="New care" close={() => set(false)}>
          <CareForm {...part} done={() => set(false)} />
        </Sheet>
      )}
    </div>
  );
}
