import { entryId } from '@core/data/documents';
import { type Item, makeItem } from '@core/data/items';
import { RecordFoot } from '@core/ui/Record';
import { type LocalDateString as Day, formatLocalDate as format } from '@shared/dates/localDate';
import { type FormEvent, useEffect, useState } from 'react';
import { Action } from '../../design-system/Primitives';
import { Empty, Sheet } from '../../design-system/Surface';
import { Tick } from '../../design-system/Tick';
import type { Items } from './Care';
import {
  type Care,
  type Exercise,
  fromRoutine,
  type Lift,
  lastDone,
  lastSets,
  movePatch,
  read,
} from './engine';
import type { Prefs } from './prefs';
import { type Diary, useBody } from './useBody';
import { length, lifted } from './words';

type Part = { model: Items; diary: Diary; prefs: Prefs };
export const workoutsOf = ({ items }: Items) => items.filter((i) => i.payload.kind === 'workout');

const number = (text: string) => Number(text.trim().replace(',', '.'));
const setsWords = (sets: Lift['sets']) =>
  sets.map((s) => (s.kg10 ? `${s.reps} × ${lifted(s.kg10)}` : `${s.reps}`)).join(', ');

/** Seconds until the next set. It only counts, and says once when the time is over. */
function RestTimer({ until, stop }: { until: number; stop: () => void }) {
  const [now, tick] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 500);
    return () => clearInterval(timer);
  }, []);
  const left = Math.max(0, Math.ceil((until - now) / 1000));
  return (
    <div className="line rest-timer">
      <span className="grow" role="timer">
        {left
          ? `Rest ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`
          : 'Rest is over'}
      </span>
      <span className="sr-only" role="status">
        {left ? '' : 'Rest is over'}
      </span>
      <Action tone="ghost" onClick={stop}>
        {left ? 'Skip' : 'Close'}
      </Action>
    </div>
  );
}
interface Row {
  reps: string;
  kg: string;
  done: boolean;
}
/** The sets of one workout, with the values of last time beside them. Finishing is one write. */
export function WorkoutSheet({
  item,
  day,
  prefs,
  save,
  close,
}: {
  item: Item<Care>;
  day: Day;
  prefs: Prefs;
  save: Diary['save'];
  close: () => void;
}) {
  const { payload } = item;
  const exercises = payload.moves ?? [];
  // Three months back is far enough to find the last time.
  const diary = useBody(day, { span: 90 });
  const [begun] = useState(() => Date.now());
  const [typed, type] = useState<Record<string, Row>>({});
  const [mins, setMins] = useState('');
  const [until, rest] = useState<number>();
  const [problem, fail] = useState('');
  const kg = (kg10?: number) => (kg10 ? String(kg10 / 10) : '');
  const rowOf = (x: Exercise, i: number): Row => {
    const last = lastSets(diary.days, x.name, day)?.sets[i];
    return (
      typed[`${x.id} ${i}`] ?? {
        reps: String(last?.reps ?? x.reps),
        kg: kg(last?.kg10 ?? x.kg10),
        done: false,
      }
    );
  };
  const change = (x: Exercise, i: number, patch: Partial<Row>) =>
    type((all) => ({ ...all, [`${x.id} ${i}`]: { ...rowOf(x, i), ...patch } }));
  const rows = (x: Exercise) => Array.from({ length: x.sets }, (_, i) => rowOf(x, i));
  function finish(e: FormEvent) {
    e.preventDefault();
    const spent = Math.round((Date.now() - begun) / 60_000);
    const minutes = mins.trim()
      ? Math.round(number(mins))
      : exercises.length
        ? Math.max(1, spent)
        : payload.targetMins;
    if (!(minutes > 0 && minutes <= 1440)) return fail('Minutes are a number from 1 to 1440.');
    const lifts: Lift[] = [];
    for (const x of exercises) {
      const sets = rows(x)
        .filter((r) => r.done)
        .map((r) => ({
          reps: Math.round(number(r.reps)),
          kg10: Math.round(number(r.kg || '0') * 10),
        }));
      if (sets.some((s) => !(s.reps >= 0 && s.reps <= 1000 && s.kg10 >= 0 && s.kg10 <= 10_000)))
        return fail(`Please check the numbers for ${x.name}.`);
      if (sets.length) lifts.push({ x: x.name, sets });
    }
    const kind = prefs.kinds.includes(payload.category) ? payload.category : 'Strength';
    const id = fromRoutine(item.id, entryId());
    save(
      (raw) => {
        const now = read(raw);
        return {
          ...movePatch([...now.moves, { id, kind, mins: minutes }]),
          ...(lifts.length ? { lifts: [...now.lifts, ...lifts] } : {}),
        };
      },
      `${payload.title} noted, ${length(minutes)}`,
    );
    close();
  }
  return (
    <Sheet stowable title={payload.title} close={close}>
      <form className="stack" onSubmit={finish}>
        {payload.body && <p className="record-text">{payload.body}</p>}
        {exercises.map((x) => {
          const last = lastSets(diary.days, x.name, day);
          return (
            <fieldset className="stack tight" key={x.id}>
              <legend>
                <strong>{x.name}</strong>
              </legend>
              <p className="quiet">
                {last
                  ? `${format(last.day)}: ${setsWords(last.sets)}`
                  : `Planned: ${x.sets} × ${x.reps}${x.kg10 ? ` with ${lifted(x.kg10)}` : ''}`}
              </p>
              {rows(x).map((r, i) => (
                <div className="line set-row" key={`${x.id} ${i}`} data-done={r.done}>
                  <span className="quiet">{i + 1}</span>
                  <input
                    className="input narrow"
                    inputMode="numeric"
                    aria-label={`${x.name}, set ${i + 1}, repetitions`}
                    value={r.reps}
                    onChange={(e) => change(x, i, { reps: e.target.value })}
                  />
                  <span className="quiet">×</span>
                  <input
                    className="input narrow"
                    inputMode="decimal"
                    placeholder="kg"
                    aria-label={`${x.name}, set ${i + 1}, weight in kg`}
                    value={r.kg}
                    onChange={(e) => change(x, i, { kg: e.target.value })}
                  />
                  <Tick
                    label={`${x.name}, set ${i + 1} done`}
                    on={r.done}
                    set={(done) => {
                      change(x, i, { done });
                      if (done && prefs.rest) rest(Date.now() + prefs.rest * 1000);
                    }}
                  />
                </div>
              ))}
            </fieldset>
          );
        })}
        {until !== undefined && (
          <RestTimer key={until} until={until} stop={() => rest(undefined)} />
        )}
        <label className="field">
          Minutes
          <input
            inputMode="numeric"
            placeholder={
              exercises.length ? 'Counted since you opened this' : String(payload.targetMins || 30)
            }
            value={mins}
            onChange={(e) => setMins(e.target.value)}
          />
        </label>
        {problem && (
          <p className="problem" role="alert">
            {problem}
          </p>
        )}
        <div className="sheet-actions">
          <Action type="submit" tone="primary">
            Finish
          </Action>
        </div>
      </form>
    </Sheet>
  );
}
interface Draft {
  id: string;
  name: string;
  sets: string;
  reps: string;
  kg: string;
}
export function RoutineForm({
  model,
  prefs,
  item,
  done,
}: {
  model: Items;
  prefs: Prefs;
  item?: Item<Care>;
  done: () => void;
}) {
  const old = item?.payload;
  const [title, name] = useState(old?.title ?? '');
  const [kind, choose] = useState(
    old && prefs.kinds.includes(old.category)
      ? old.category
      : (prefs.kinds.find((k) => k === 'Strength') ?? prefs.kinds[0] ?? 'Strength'),
  );
  const [mins, setMins] = useState(String(old?.targetMins ?? 30));
  const [body, write] = useState(old?.body ?? '');
  const [moves, plan] = useState<Draft[]>(
    (old?.moves ?? []).map((m) => ({
      id: m.id,
      name: m.name,
      sets: String(m.sets),
      reps: String(m.reps),
      kg: m.kg10 ? String(m.kg10 / 10) : '',
    })),
  );
  const [problem, fail] = useState('');
  const change = (id: string, patch: Partial<Draft>) =>
    plan(moves.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return fail('Give it a name first.');
    const target = Math.round(number(mins || '0'));
    if (!(target >= 0 && target <= 1440)) return fail('Minutes are a number up to 1440.');
    const next: Exercise[] = moves
      .filter((m) => m.name.trim())
      .map((m) => {
        const kg10 = Math.round(number(m.kg || '0') * 10);
        return {
          id: m.id,
          name: m.name.trim(),
          sets: Math.round(number(m.sets)),
          reps: Math.round(number(m.reps)),
          ...(kg10 ? { kg10 } : {}),
        };
      });
    const wrong = next.find(
      (m) =>
        !(
          m.sets >= 1 &&
          m.sets <= 20 &&
          m.reps >= 0 &&
          m.reps <= 1000 &&
          (m.kg10 ?? 0) >= 0 &&
          (m.kg10 ?? 0) <= 10_000
        ),
    );
    if (wrong) return fail(`Please check the numbers for ${wrong.name}.`);
    const { moves: _, ...rest } =
      old ?? ({ kind: 'workout', tags: [], links: [], activity: {} } as unknown as Care);
    const payload: Care = {
      ...rest,
      title: title.trim(),
      category: kind,
      targetMins: target,
      body: body.trim(),
      ...(next.length ? { moves: next } : {}),
    };
    const saved = item
      ? model.edit(item, { ...item, payload })
      : model.save(makeItem(model.uid, payload, false));
    if (saved) done();
  }
  return (
    <form className="stack" onSubmit={submit}>
      <label className="field">
        Name
        <input
          maxLength={120}
          placeholder="Strength A, morning mobility…"
          value={title}
          onChange={(e) => name(e.target.value)}
        />
      </label>
      <div className="controls">
        <label className="field">
          Counts as
          <select value={kind} onChange={(e) => choose(e.target.value)}>
            {prefs.kinds.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
        <label className="field">
          Usual minutes
          <input inputMode="numeric" value={mins} onChange={(e) => setMins(e.target.value)} />
        </label>
      </div>
      {moves.map((m, i) => (
        <fieldset className="record-block" key={m.id}>
          <legend className="sr-only">Exercise {i + 1}</legend>
          <label className="field">
            Exercise {i + 1}
            <input
              maxLength={60}
              value={m.name}
              onChange={(e) => change(m.id, { name: e.target.value })}
            />
          </label>
          <div className="exercise-numbers">
            {(
              [
                ['sets', 'Sets'],
                ['reps', 'Repetitions'],
                ['kg', 'Weight (kg)'],
              ] as const
            ).map(([field, label]) => (
              <label className="field" key={field}>
                {label}
                <input
                  inputMode="decimal"
                  value={m[field]}
                  onChange={(e) => change(m.id, { [field]: e.target.value })}
                />
              </label>
            ))}
          </div>
          <Action
            tone="ghost"
            className="start"
            aria-label={`Remove exercise ${i + 1}`}
            onClick={() => plan(moves.filter((x) => x.id !== m.id))}
          >
            Remove exercise
          </Action>
        </fieldset>
      ))}
      {moves.length < 24 && (
        <Action
          className="start"
          onClick={() =>
            plan([...moves, { id: entryId(), name: '', sets: '3', reps: '8', kg: '' }])
          }
        >
          Add an exercise
        </Action>
      )}
      <label className="field">
        Note (optional)
        <textarea rows={2} maxLength={600} value={body} onChange={(e) => write(e.target.value)} />
      </label>
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
      <div className="sheet-actions">
        <Action type="submit" tone="primary">
          Save routine
        </Action>
        <Action tone="ghost" onClick={done}>
          Cancel
        </Action>
      </div>
    </form>
  );
}
const planWords = ({ category, targetMins, moves }: Care) =>
  [
    category,
    targetMins ? length(targetMins) : '',
    moves?.length ? `${moves.length} ${moves.length === 1 ? 'exercise' : 'exercises'}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
export function RoutineSheet({
  model,
  prefs,
  item,
  begin,
  close,
}: Omit<Part, 'diary'> & { item: Item<Care>; begin?: () => void; close: () => void }) {
  const [editing, edit] = useState(false);
  const { payload } = item;
  if (editing)
    return (
      <Sheet stowable title="Edit routine" close={() => edit(false)}>
        <RoutineForm model={model} prefs={prefs} item={item} done={() => edit(false)} />
      </Sheet>
    );
  return (
    <Sheet title={payload.title} close={close}>
      <p>{planWords(payload)}</p>
      {payload.body && <p className="record-text">{payload.body}</p>}
      {payload.moves && (
        <ul className="stack tight">
          {payload.moves.map((m) => (
            <li className="line" key={m.id}>
              <span className="grow">{m.name}</span>
              <span className="quiet">
                {m.sets} × {m.reps}
                {m.kg10 ? `, ${lifted(m.kg10)}` : ''}
              </span>
            </li>
          ))}
        </ul>
      )}
      {begin && (
        <Action tone="primary" onClick={begin}>
          Start
        </Action>
      )}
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
export function WorkoutTab({
  model,
  diary,
  prefs,
  open,
  begin,
}: Part & { open: (id: string) => void; begin: (item: Item<Care>) => void }) {
  const [adding, set] = useState(false);
  const items = workoutsOf(model);
  return (
    <div className="stack">
      {items.length ? (
        <ul className="entries">
          {items.map((item) => {
            const last = lastDone(diary.days, item.id, item.payload, diary.day);
            const { title } = item.payload;
            return (
              <li className="entry" key={item.id}>
                <button type="button" className="entry-name" onClick={() => open(item.id)}>
                  <strong>{title}</strong>
                  <small>
                    {planWords(item.payload)}
                    {last && ` · last on ${format(last)}`}
                  </small>
                </button>
                <Action tone="tonal" aria-label={`Start ${title}`} onClick={() => begin(item)}>
                  Start
                </Action>
              </li>
            );
          })}
        </ul>
      ) : (
        <Empty motif="blossom">
          <h2>A workout you repeat?</h2>
          <p>Keep its exercises here. Next time shows what you did last time.</p>
        </Empty>
      )}
      {model.canAdd && (
        <Action tone="primary" className="start" onClick={() => set(true)}>
          New routine
        </Action>
      )}
      {adding && (
        <Sheet stowable title="New routine" close={() => set(false)}>
          <RoutineForm model={model} prefs={prefs} done={() => set(false)} />
        </Sheet>
      )}
    </div>
  );
}
