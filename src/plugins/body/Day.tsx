import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  diffDaysLocalDate as diff,
  formatLocalDate as format,
} from '@shared/dates/localDate';
import { type FormEvent, type ReactNode, useState } from 'react';
import { SettledInput } from '../../design-system/Fields';
import { Action } from '../../design-system/Primitives';
import {
  choicePatch,
  cycles,
  type Measures,
  type Move,
  type Noted,
  type Recovery,
  recoveries,
  usualOf,
} from './engine';
import { measures as catalog, type Measure, nameOf, type Prefs } from './prefs';
import type { Diary } from './useBody';
import {
  distance,
  efforts,
  flows,
  length,
  moveWords,
  plain,
  strengths,
  title,
  water,
} from './words';

type Part = { diary: Diary; prefs: Prefs };

/** One calm row: what it is, what is known, what is usual, and the one thing to press. */
function Vital({
  name,
  value,
  note,
  actions,
  figure,
  children,
}: {
  name: string;
  value?: string;
  note?: string;
  actions?: ReactNode;
  /** A small drawing beside the words. It only repeats what they say. */
  figure?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section className="vital" aria-label={name}>
      <div className="line vital-row">
        {figure}
        <div className="grow">
          <h2 className="eyebrow">{name}</h2>
          {value && <strong className="vital-now">{value}</strong>}
          {note && <span className="quiet under">{note}</span>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}
/** A glass that fills towards what is usual. Empty means that nothing was noted. */
function Glass({ ml, usual }: { ml: number | null; usual: { low: number; high: number } | null }) {
  const full = (usual?.high ?? 2000) * 1.15;
  return (
    <div className="tumbler" aria-hidden="true">
      {usual && (
        <i
          className="tumbler-usual"
          style={{
            bottom: `${(usual.low / full) * 100}%`,
            height: `max(1px, ${((usual.high - usual.low) / full) * 100}%)`,
          }}
        />
      )}
      <i
        className="tumbler-water"
        style={{ transform: `translateY(${100 - Math.min(1, (ml ?? 0) / full) * 100}%)` }}
      />
    </div>
  );
}
/** The six days before and this one. A day without a note stays empty, and rest is a dot. */
function Seven({ diary: { days, day, noted } }: { diary: Diary }) {
  const week = Array.from({ length: 7 }, (_, i) => add(day, i - 6)).map((d) => {
    const that = d === day ? noted : days.get(d);
    return { d, mins: that?.moved ?? 0, rest: !!that?.rest };
  });
  const most = Math.max(30, ...week.map((w) => w.mins));
  const active = week.filter((w) => w.mins).length;
  if (!active) return null;
  return (
    <div className="seven" role="img" aria-label={`You moved on ${active} of the last 7 days`}>
      {week.map(({ d, mins, rest }) => (
        <span key={d} data-now={d === day}>
          <i
            data-rest={rest && !mins}
            data-empty={!rest && !mins}
            style={mins ? { height: `${Math.max(8, (mins / most) * 100)}%` } : undefined}
          />
          <small>{format(d, undefined, { weekday: 'narrow' })}</small>
        </span>
      ))}
    </div>
  );
}
export function Water({ diary, prefs }: Part) {
  const { noted, days, day, drink } = diary;
  const { ml } = noted;
  const [cup = 250, ...more] = prefs.cups;
  const usual = usualOf(days, day, (d) => d.ml);
  const say = (n: number) => water(n, prefs);
  return (
    <Vital
      name="Water"
      value={ml === null ? 'Not noted' : say(ml)}
      note={usual ? `Usually ${say(usual.low)} to ${say(usual.high)}` : undefined}
      figure={<Glass ml={ml} usual={usual} />}
      actions={
        <>
          {ml !== null && (
            <Action tone="ghost" aria-label={`Take back ${say(cup)}`} onClick={() => drink(-cup)}>
              −{say(cup)}
            </Action>
          )}
          {more.map((size) => (
            <Action key={size} onClick={() => drink(size)}>
              +{say(size)}
            </Action>
          ))}
          <Action tone="tonal" onClick={() => drink(cup)}>
            +{say(cup)}
          </Action>
        </>
      }
    />
  );
}
export function Movement({ diary, add }: Part & { add: (move?: Move) => void }) {
  const { noted, days, day, save } = diary;
  const { moves, moved, rest } = noted;
  const usual = usualOf(days, day, (d) => d.moved || null);
  const value = moved ? length(moved) : moves.length ? '' : rest ? 'Rest day' : 'Not noted';
  return (
    <Vital
      name="Movement"
      figure={<Seven diary={diary} />}
      value={value || moves.map((m) => distance(m.metres ?? 0)).join(', ')}
      note={
        usual ? `Usually ${length(usual.low)} to ${length(usual.high)} on days you move` : undefined
      }
      actions={
        <>
          {!moves.length && (
            <Action
              aria-pressed={rest}
              onClick={() =>
                save(rest ? { moveType: null } : (raw) => choicePatch(raw, { moveType: 'Rest' }))
              }
            >
              Rest day
            </Action>
          )}
          <Action tone="tonal" onClick={() => add()}>
            Add movement
          </Action>
        </>
      }
    >
      {moves.length > 0 && (
        <ul className="entries">
          {moves.map((m) => (
            <li className="entry" key={m.id}>
              <button type="button" className="entry-name" onClick={() => add(m)}>
                <strong>{moveWords(m)}</strong>
                {m.effort && <small>{efforts[m.effort - 1]}</small>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Vital>
  );
}
const decimal = (text: string) => Number(text.trim().replace(',', '.'));
/** One movement, new or changed. It stands in a sheet of its own or inside a quick entry. */
export function MoveForm({
  diary,
  prefs,
  move,
  keepKind,
  done,
}: Part & { move?: Move; keepKind: (name: string) => void; done: () => void }) {
  const [kind, choose] = useState(move ? title(move.kind) : (prefs.kinds[0] ?? 'Walk'));
  const [other, name] = useState('');
  const [mins, setMins] = useState(move?.mins ? String(move.mins) : '');
  const [km, setKm] = useState(move?.metres ? String(move.metres / 1000) : '');
  const [effort, setEffort] = useState(move?.effort);
  const [problem, fail] = useState('');
  const kinds = [...new Set([...prefs.kinds, ...(move?.kind ? [title(move.kind)] : [])])];
  function submit(e: FormEvent) {
    e.preventDefault();
    const minutes = mins.trim() ? Math.round(decimal(mins)) : 0;
    const metres = km.trim() ? Math.round(decimal(km) * 1000) : 0;
    const own = nameOf(other);
    if (!(minutes >= 0 && minutes <= 1440)) return fail('Minutes are a number up to 1440.');
    if (!(metres >= 0 && metres <= 1_000_000)) return fail('The distance is a number up to 1000.');
    if (!minutes && !metres) return fail('Add minutes, a distance, or both.');
    const next = {
      kind: own || kind,
      mins: minutes,
      ...(metres ? { metres } : {}),
      ...(effort ? { effort } : {}),
    };
    if (own && !prefs.kinds.includes(own)) keepKind(own);
    if (move) diary.move((all) => all.map((m) => (m.id === move.id ? { ...next, id: m.id } : m)));
    else diary.addMove(next, `${moveWords(next)} noted`);
    done();
  }
  return (
    <form className="stack" onSubmit={submit}>
      <p className="quiet">{format(diary.day)}. Only you can see this.</p>
      <fieldset className="choices">
        <legend>Kind</legend>
        <div className="chips">
          {kinds.map((k) => (
            <Action
              key={k}
              aria-pressed={!nameOf(other) && kind === k}
              onClick={() => {
                choose(k);
                name('');
              }}
            >
              {k}
            </Action>
          ))}
        </div>
      </fieldset>
      <div className="controls">
        <label className="field">
          Minutes
          <input inputMode="numeric" value={mins} onChange={(e) => setMins(e.target.value)} />
        </label>
        <label className="field">
          Distance in km (optional)
          <input inputMode="decimal" value={km} onChange={(e) => setKm(e.target.value)} />
        </label>
      </div>
      <fieldset className="choices">
        <legend>Effort (optional)</legend>
        <div className="chips">
          {efforts.map((label, i) => (
            <Action
              key={label}
              aria-pressed={effort === i + 1}
              onClick={() => setEffort(effort === i + 1 ? undefined : i + 1)}
            >
              {label}
            </Action>
          ))}
        </div>
      </fieldset>
      <label className="field">
        Another kind (optional)
        <input maxLength={40} value={other} onChange={(e) => name(e.target.value)} />
      </label>
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
      <div className="sheet-actions">
        <Action type="submit" tone="primary">
          Save movement
        </Action>
        {move ? (
          <Action
            tone="ghost"
            onClick={() => {
              diary.move((all) => all.filter((m) => m.id !== move.id), 'Movement removed');
              done();
            }}
          >
            Remove
          </Action>
        ) : (
          <Action tone="ghost" onClick={done}>
            Cancel
          </Action>
        )}
      </div>
    </form>
  );
}
export function Feeling({ diary }: { diary: Diary }) {
  const { noted, save } = diary;
  const pick = (recovery: Recovery) =>
    save(
      noted.recovery === recovery ? { recovery: null } : (raw) => choicePatch(raw, { recovery }),
    );
  return (
    <Vital name="Recovery" note={noted.recovery ? undefined : 'How does your body feel?'}>
      <div className="chips">
        {recoveries.map((r) => (
          <Action key={r} aria-pressed={noted.recovery === r} onClick={() => pick(r)}>
            {r}
          </Action>
        ))}
      </div>
    </Vital>
  );
}
export function Factors({ diary, prefs }: Part) {
  const { noted, save } = diary;
  // Something noted earlier stays in reach, also when its name is no longer on the list.
  const names = [...new Set([...prefs.factors, ...noted.factors])];
  const signs = [...new Set([...prefs.symptoms, ...Object.keys(noted.sym)])];
  function toggle(name: string) {
    const on = !noted.factors.includes(name);
    save(({ factors = [] }) => {
      const next = [...factors.filter((f) => f !== name), ...(on ? [name] : [])];
      return { factors: next.length ? next : null };
    });
  }
  return (
    <>
      {names.length > 0 && (
        <Vital name="Factors">
          <div className="chips">
            {names.map((f) => (
              <Action key={f} aria-pressed={noted.factors.includes(f)} onClick={() => toggle(f)}>
                {title(f)}
              </Action>
            ))}
          </div>
        </Vital>
      )}
      {signs.length > 0 && (
        <Vital name="Symptoms">
          <div className="chips">
            {signs.map((s) => (
              <Action
                key={s}
                aria-pressed={!!noted.sym[s]}
                onClick={() => save({ sym: { [s]: noted.sym[s] ? null : 1 } })}
              >
                {title(s)}
              </Action>
            ))}
          </div>
          {Object.entries(noted.sym).map(([s, strength]) => (
            <fieldset className="choices" key={s}>
              <legend>{title(s)}, how strongly</legend>
              <div className="chips">
                {strengths.map((label, i) => (
                  <Action
                    key={label}
                    aria-pressed={strength === i + 1}
                    onClick={() => save({ sym: { [s]: i + 1 } })}
                  >
                    {label}
                  </Action>
                ))}
              </div>
            </fieldset>
          ))}
        </Vital>
      )}
    </>
  );
}
/** One number that is kept when it makes sense, removed when the field is emptied, and never zero. */
function Reading({
  label,
  value,
  places,
  low,
  high,
  commit,
}: {
  label: string;
  value?: number;
  places: number;
  low: number;
  high: number;
  commit: (value: number | null) => void;
}) {
  const [problem, fail] = useState('');
  const say = (n: number) => plain(n, places);
  return (
    <label className="field">
      {label}
      <SettledInput
        inputMode="decimal"
        placeholder="Not noted"
        value={value === undefined ? '' : String(value / 10 ** places)}
        commit={(text) => {
          const next = Math.round(decimal(text) * 10 ** places);
          const ok = !text.trim() || (next >= low && next <= high);
          fail(ok ? '' : `Not saved. This is a number from ${say(low)} to ${say(high)}.`);
          if (ok) commit(text.trim() ? next : null);
        }}
      />
      {problem && (
        <span className="problem" role="alert">
          {problem}
        </span>
      )}
    </label>
  );
}
const fieldOf = (m: Measure) => catalog[m].field;
export const readingOf = (m: Measure) => (d: Noted) => d.m[fieldOf(m)] ?? null;
export function Readings({ diary, prefs }: Part) {
  const { noted, days, day, save } = diary;
  if (!prefs.measures.length) return null;
  const keep = (m: { [K in keyof Measures]?: number | null }) => save({ m });
  const notes = prefs.measures.flatMap((m) => {
    const { label, places, unit } = catalog[m];
    const range = m === 'pressure' ? null : usualOf(days, day, readingOf(m));
    return range
      ? [`${label} is usually ${plain(range.low, places)} to ${plain(range.high, places)} ${unit}`]
      : [];
  });
  return (
    <Vital name="Measurements">
      <div className="controls">
        {prefs.measures.map((m) => {
          const { label, unit, places, low, high } = catalog[m];
          const shared = { places, low, high };
          return m === 'pressure' ? (
            [
              <Reading
                key="sys"
                {...shared}
                label={`Upper pressure (${unit})`}
                value={noted.m.sys}
                commit={(sys) => keep({ sys })}
              />,
              <Reading
                key="dia"
                {...shared}
                label={`Lower pressure (${unit})`}
                value={noted.m.dia}
                commit={(dia) => keep({ dia })}
              />,
            ]
          ) : (
            <Reading
              key={m}
              {...shared}
              label={`${label} (${unit})`}
              value={noted.m[fieldOf(m)]}
              commit={(value) => keep({ [fieldOf(m)]: value })}
            />
          );
        })}
      </div>
      {notes.length > 0 && <p className="quiet">{notes.join('. ')}.</p>}
    </Vital>
  );
}
export function Bleeding({ diary }: { diary: Diary }) {
  const { noted, save, days, day, since: first } = diary;
  const last = cycles(new Map([...days].filter(([d]) => d <= day)), first).at(-1);
  const since = last ? diff(last.start, day) + 1 : 0;
  return (
    <Vital
      name="Cycle"
      note={last && `Day ${since}, counted from ${format(last.start)}. Nothing is predicted.`}
    >
      <div className="chips">
        {flows.map((label, flow) => (
          <Action
            key={label}
            aria-pressed={noted.flow === flow}
            onClick={() => save({ flow: noted.flow === flow ? null : flow })}
          >
            {label}
          </Action>
        ))}
      </div>
    </Vital>
  );
}
export function Line({ diary, today }: { diary: Diary; today: Day }) {
  const { noted, save, day } = diary;
  return (
    <label className="field">
      Body note
      <SettledInput
        maxLength={240}
        placeholder={day === today ? 'A line about today' : 'A line about this day'}
        value={noted.note}
        commit={(note) => save({ note: note.trim() || null })}
      />
    </label>
  );
}
