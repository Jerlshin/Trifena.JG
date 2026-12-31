import { useList, useSpace } from '@core/connections/Spaces';
import { base, change } from '@core/data/documents';
import { makeItem, useItems } from '@core/data/items';
import { useRoomVerbs } from '@core/layout/instruments';
import { featureEnabled } from '@core/plugins/live';
import { ModuleMenu } from '@core/ui/ModuleMenu';
import {
  addDaysLocalDate as addDays,
  formatLocalDate as format,
  getTodayLocalDate,
  isValidLocalDate,
  type LocalDateString,
} from '@shared/dates/localDate';
import type { BaseDocument } from '@shared/schemas/base';
import { useLayoutEffect, useRef, useState } from 'react';
import { SettledInput } from '../../design-system/Fields';
import { Stat } from '../../design-system/Figures';
import { Ledger } from '../../design-system/Ledger';
import { Action, Heading } from '../../design-system/Primitives';
import { Ring } from '../../design-system/Ring';
import { Empty, Tabs } from '../../design-system/Surface';
import { Tick } from '../../design-system/Tick';

export interface BodyDay {
  sleepHours: number;
  moveMins: number;
  moveType: string;
  water: number;
  recovery: 'Rest & Recover' | 'Light' | 'Steady' | 'Strong';
  factors: string[];
  note: string;
}

export interface BodyMonth extends BaseDocument {
  marks: Record<string, BodyDay>;
}

export interface CareRoutine {
  kind: 'workout' | 'care';
  title: string;
  category: string;
  targetMins: number;
  body: string;
  tags: string[];
  links: [];
  activity: Record<string, number>;
}

const emptyDay: BodyDay = {
  sleepHours: 0,
  moveMins: 0,
  moveType: 'Rest',
  water: 0,
  recovery: 'Steady',
  factors: [],
  note: '',
};

const MOVE_TYPES = ['Rest', 'Walk', 'Run', 'Strength', 'Mobility', 'Cycle', 'Swim'] as const;
const RECOVERIES = ['Rest & Recover', 'Light', 'Steady', 'Strong'] as const;
const FACTORS = [
  'hydrated',
  'vitamins',
  'meds',
  'stretched',
  'outdoors',
  'late-caffeine',
  'sore',
  'headache',
] as const;

/** A week can straddle two months, so the month a week began in is read alongside this one. */
function useBody(day: LocalDateString) {
  const { repo, profile, mine } = useSpace();
  const path = mine ? `users/${profile.uid}/bodyRollups` : '';
  const month = day.slice(0, 7);
  const before = addDays(day, -6).slice(0, 7);
  const doc = useList<BodyMonth>(repo, path, { id: month }, 1)[0];
  const earlier = useList<BodyMonth>(repo, before === month ? '' : path, { id: before }, 1)[0];
  const marks: Record<string, BodyDay | undefined> = { ...earlier?.marks, ...doc?.marks };
  const mark: BodyDay = { ...emptyDay, ...marks[day] };
  // Leaving a field and pressing a button can save twice before the first is read back.
  const latest = useRef(mark);
  const read = JSON.stringify(mark);
  useLayoutEffect(() => {
    latest.current = JSON.parse(read);
  }, [day, read]);

  function save(patch: Partial<BodyDay> | ((day: BodyDay) => Partial<BodyDay>)) {
    if (!mine) return;
    const { current } = latest;
    latest.current = { ...current, ...(typeof patch === 'function' ? patch(current) : patch) };
    const next: BodyMonth = { ...base(month), marks: { [day]: latest.current } };
    repo.post([{ ...change(path, next), mergeKey: day }]);
  }
  const week = Array.from({ length: 7 }, (_, i) => addDays(day, -i));
  return { mark, marks, week, save, mine };
}
type Diary = ReturnType<typeof useBody>;
const number = (value: string, most: number) =>
  Math.max(0, Math.min(most, Number(value.replace(',', '.')) || 0));

function Choices<T extends string>({
  label,
  options,
  on,
  choose,
}: {
  label: string;
  options: readonly T[];
  on: (value: T) => boolean;
  choose: (value: T) => void;
}) {
  return (
    <fieldset className="choices">
      <legend>{label}</legend>
      <div className="chips">
        {options.map((o) => (
          <Action key={o} aria-pressed={on(o)} onClick={() => choose(o)}>
            {o.replace('-', ' ')}
          </Action>
        ))}
      </div>
    </fieldset>
  );
}
function DayCheckIn({ diary, brief = false }: { diary: Diary; brief?: boolean }) {
  const { settings } = useSpace().context('body');
  const { mark, save, mine } = diary;
  if (!mine)
    return <p className="quiet">Body &amp; health records stay private to your own space.</p>;
  return (
    <div className="stack check-in">
      <div className="controls">
        {featureEnabled(settings, 'sleep', true) && (
          <label className="field">
            Sleep (hours)
            <SettledInput
              inputMode="decimal"
              placeholder="7.5"
              value={mark.sleepHours ? String(mark.sleepHours) : ''}
              commit={(v) => void save({ sleepHours: number(v, 24) })}
            />
          </label>
        )}
        <label className="field">
          Movement (minutes)
          <SettledInput
            inputMode="numeric"
            placeholder="30"
            value={mark.moveMins ? String(mark.moveMins) : ''}
            commit={(v) => void save({ moveMins: Math.round(number(v, 600)) })}
          />
        </label>
      </div>
      {featureEnabled(settings, 'hydration', true) && (
        <div className="line hydration">
          <span className="grow">
            <strong>Hydration</strong>
            <span className="quiet">{mark.water === 1 ? '1 glass' : `${mark.water} glasses`}</span>
          </span>
          {mark.water > 0 && (
            <Action
              aria-label="−1 glass"
              onClick={() => void save((d) => ({ water: Math.max(0, d.water - 1) }))}
            >
              −1
            </Action>
          )}
          <Action
            tone="tonal"
            aria-label="+1 glass"
            onClick={() => void save((d) => ({ water: d.water + 1 }))}
          >
            +1
          </Action>
        </div>
      )}
      <Choices
        label="Movement type (rest counts too)"
        options={MOVE_TYPES}
        on={(t) => mark.moveType === t}
        choose={(moveType) => void save({ moveType })}
      />
      {!brief && (
        <>
          <Choices
            label="How the body feels"
            options={RECOVERIES}
            on={(r) => mark.recovery === r}
            choose={(recovery) => void save({ recovery })}
          />
          {featureEnabled(settings, 'care', true) && (
            <Choices
              label="Care, supplements & factors"
              options={FACTORS}
              on={(f) => mark.factors.includes(f)}
              choose={(f) =>
                void save({
                  factors: mark.factors.includes(f)
                    ? mark.factors.filter((x) => x !== f)
                    : [...mark.factors, f],
                })
              }
            />
          )}
          <label className="field">
            Body note
            <SettledInput
              maxLength={240}
              placeholder="How did movement or rest feel today?"
              value={mark.note}
              commit={(note) => void save({ note })}
            />
          </label>
        </>
      )}
    </div>
  );
}

export function Capture({ onComplete }: { onComplete: () => void }) {
  const { profile } = useSpace();
  const diary = useBody(getTodayLocalDate(profile.timezone));
  return (
    <div className="stack">
      <DayCheckIn diary={diary} brief />
      <Action tone="primary" onClick={onComplete}>
        Done
      </Action>
    </div>
  );
}

export function Widget() {
  const { profile, navigate } = useSpace();
  const { mark, save, mine } = useBody(getTodayLocalDate(profile.timezone));
  if (!mine) return <p className="quiet widget">Body &amp; health records are strictly private.</p>;
  return (
    <div className="widget stack">
      <span className="eyebrow">Body</span>
      <h2>Today’s Care</h2>
      <div className="stats">
        <Stat label="Sleep" value={mark.sleepHours ? `${mark.sleepHours} h` : '–'} />
        <Stat label="Movement" value={mark.moveMins ? `${mark.moveMins} min` : mark.moveType} />
        <Stat label="Water" value={String(mark.water)} />
      </div>
      <div className="line">
        <Action tone="tonal" onClick={() => void save((d) => ({ water: d.water + 1 }))}>
          +1 water
        </Action>
        <Action className="grow" onClick={() => navigate('/p/body')}>
          Open body
        </Action>
      </div>
    </div>
  );
}

/** Today beside your own recent days. A full ring means “as usual for you”, never a target. */
function Vitals({ diary }: { diary: Diary }) {
  const { settings } = useSpace().context('body');
  const usual = (read: (d: BodyDay) => number) => {
    const past = diary.week
      .slice(1)
      .map((d) => diary.marks[d])
      .map((d) => (d ? read(d) : 0))
      .filter((n) => n > 0);
    return past.length ? past.reduce((a, b) => a + b, 0) / past.length : 0;
  };
  const rows = [
    {
      key: 'sleep',
      label: 'Sleep',
      now: diary.mark.sleepHours,
      usual: usual((d) => d.sleepHours),
      unit: 'h',
    },
    {
      key: 'movement',
      label: 'Movement',
      now: diary.mark.moveMins,
      usual: usual((d) => d.moveMins),
      unit: 'min',
    },
    {
      key: 'hydration',
      label: 'Water',
      now: diary.mark.water,
      usual: usual((d) => d.water),
      unit: '',
    },
  ].filter((r) => r.key === 'movement' || featureEnabled(settings, r.key, true));
  const shown = (n: number) => String(Math.round(n * 10) / 10);
  return (
    <section className="leaf vitals" aria-label="Beside your usual">
      <h2 className="eyebrow">Beside your usual</h2>
      {rows.map((r) => (
        <div key={r.key} className="vital">
          <Ring size={76} value={r.usual ? r.now / r.usual : 0} />
          <p>
            <span className="quiet">{r.label}</span>
            <strong className="vital-now">{r.now ? `${shown(r.now)} ${r.unit}` : '–'}</strong>
            <span className="quiet">
              {r.usual ? `Usually ${shown(r.usual)} ${r.unit}` : 'No recent days yet'}
            </span>
          </p>
        </div>
      ))}
    </section>
  );
}
function Routines({ today }: { today: LocalDateString }) {
  const routines = useItems<CareRoutine>('body');
  const [title, setTitle] = useState('');
  const [mins, setMins] = useState('30');
  const [kind, setKind] = useState<CareRoutine['kind']>('workout');
  const [body, write] = useState('');
  return (
    <div className="spread">
      {routines.items.length ? (
        <div className="entries">
          {routines.items.map((r) => {
            const done = !!r.payload.activity[today];
            return (
              <div key={r.id} className="entry">
                <Tick
                  label={`Did ${r.payload.title} today`}
                  on={done}
                  set={(on) => {
                    const { [today]: _, ...rest } = r.payload.activity;
                    void routines.update(r, { activity: on ? { ...rest, [today]: 1 } : rest });
                  }}
                />
                <div className="entry-name">
                  <strong>{r.payload.title}</strong>
                  <small>
                    {r.payload.category}
                    {r.payload.body && ` · ${r.payload.body}`}
                  </small>
                </div>
                <span className="entry-value">{r.payload.targetMins} min</span>
                <Action
                  tone="ghost"
                  aria-label={`Remove ${r.payload.title}`}
                  onClick={() => routines.trash(r)}
                >
                  Remove
                </Action>
              </div>
            );
          })}
        </div>
      ) : (
        <Empty motif="sprig">
          <h2>Build a repeatable care routine.</h2>
          <p>Keep your reusable workout or care routines here.</p>
        </Empty>
      )}
      <form
        className="leaf plain routine-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!title.trim()) return;
          void routines.save(
            makeItem(
              routines.uid,
              {
                kind,
                title: title.trim(),
                category: kind === 'care' ? 'Care' : 'Workout',
                targetMins: Math.round(number(mins, 600)),
                body: body.trim(),
                tags: [],
                links: [] as [],
                activity: {},
              },
              false,
            ),
          );
          setTitle('');
          write('');
        }}
      >
        <h2>New routine</h2>
        <label className="field">
          Name
          <input
            placeholder="Morning mobility, Strength A…"
            maxLength={120}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <div className="controls">
          <label className="field">
            Kind
            <select value={kind} onChange={(e) => setKind(e.target.value as CareRoutine['kind'])}>
              <option value="workout">Workout</option>
              <option value="care">Care</option>
            </select>
          </label>
          <label className="field">
            Target minutes
            <input inputMode="numeric" value={mins} onChange={(e) => setMins(e.target.value)} />
          </label>
        </div>
        <label className="field">
          Steps (optional)
          <textarea rows={2} maxLength={600} value={body} onChange={(e) => write(e.target.value)} />
        </label>
        <Action type="submit" tone="primary" disabled={!title.trim()}>
          Save routine
        </Action>
      </form>
    </div>
  );
}

export default function Body() {
  const { profile, mine } = useSpace();
  const { settings } = useSpace().context('body');
  const today = getTodayLocalDate(profile.timezone);
  const [day, setDay] = useState(today);
  const [tab, setTab] = useState<'Today' | 'Routines'>('Today');
  const diary = useBody(day);

  useRoomVerbs(
    mine
      ? [
          [
            'Today',
            () => {
              setDay(today);
              setTab('Today');
            },
          ],
          ['Routines', () => setTab('Routines')],
          [
            'Yesterday',
            () => {
              setDay(addDays(today, -1));
              setTab('Today');
            },
          ],
        ]
      : [],
  );
  if (!mine)
    return (
      <Empty motif="sprig">
        <h1>Body stays with its owner</h1>
        <p>Body &amp; health logs are private to each person’s own space.</p>
      </Empty>
    );
  const recorded = diary.week.filter((d) => diary.marks[d]);
  const slept = recorded.map((d) => diary.marks[d]?.sleepHours ?? 0).filter((h) => h > 0);
  const moved = recorded.reduce((n, d) => n + (diary.marks[d]?.moveMins ?? 0), 0);
  const asleep = slept.reduce((a, b) => a + b, 0) / slept.length;
  // Two weeks up to today, or the days around an earlier one.
  const until = day < addDays(today, -13) ? addDays(day, 6) : today;
  return (
    <div className="page broad showcase body-page">
      <Heading title="Body" kicker={`Private to you · ${format(day)}`}>
        <ModuleMenu pluginId="body" />
      </Heading>
      <div className="page-stock">
        <Tabs values={['Today', 'Routines'] as const} value={tab} set={setTab} />
        {tab === 'Routines' ? (
          <Routines today={today} />
        ) : (
          <>
            <div className="line date-line">
              <span className="grow">{day === today ? 'Today' : format(day)}</span>
              <input
                type="date"
                className="input"
                aria-label="Another day"
                max={today}
                value={day}
                onChange={(e) => {
                  const { value } = e.target;
                  if (isValidLocalDate(value) && value <= today) setDay(value);
                }}
              />
              <Action disabled={day === today} onClick={() => setDay(today)}>
                Today
              </Action>
            </div>
            <div className="strip day-strip">
              {Array.from({ length: 14 }, (_, i) => addDays(until, -i)).map((d) => (
                <button
                  type="button"
                  className="day-key"
                  key={d}
                  aria-pressed={d === day}
                  onClick={() => setDay(d)}
                >
                  {format(d, undefined, { weekday: 'short' })}
                  <strong>{d.slice(-2)}</strong>
                </button>
              ))}
            </div>
            <div className="spread">
              <DayCheckIn key={day} diary={diary} />
              <Vitals diary={diary} />
            </div>
            {recorded.length > 0 && (
              <section className="chapter">
                <h2>{day === today ? 'The last seven days' : `Seven days to ${format(day)}`}</h2>
                <p className="quiet">
                  {moved} minutes of movement
                  {slept.length > 0 &&
                    featureEnabled(settings, 'sleep', true) &&
                    `, ${asleep.toFixed(1)} hours of sleep on average`}
                  .
                </p>
                <Ledger
                  caption="Movement, sleep and water over seven days"
                  rows={recorded}
                  rowKey={(d) => d}
                  columns={[
                    {
                      label: 'Day',
                      role: 'lead',
                      cell: (d) => <strong>{d === today ? 'Today' : format(d)}</strong>,
                    },
                    { label: 'Movement', cell: (d) => diary.marks[d]?.moveType ?? 'Rest' },
                    ...(featureEnabled(settings, 'sleep', true)
                      ? [
                          {
                            label: 'Sleep',
                            cell: (d: LocalDateString) =>
                              diary.marks[d]?.sleepHours
                                ? `${diary.marks[d]?.sleepHours} h asleep`
                                : '–',
                          },
                        ]
                      : []),
                    {
                      label: 'Minutes',
                      role: 'figure',
                      cell: (d) =>
                        diary.marks[d]?.moveMins ? `${diary.marks[d]?.moveMins} min` : 'Rest',
                    },
                  ]}
                />
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
