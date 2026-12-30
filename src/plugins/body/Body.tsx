import { useList, useSpace } from '@core/connections/Spaces';
import { base, change } from '@core/data/documents';
import { makeItem, useItems } from '@core/data/items';
import { featureEnabled } from '@core/plugins/live';
import { useShellStore } from '@core/state/shellStore';
import { Stat } from '@core/ui/Figures';
import { ModuleMenu } from '@core/ui/ModuleMenu';
import { Empty, Tabs } from '@core/ui/Surface';
import {
  addDaysLocalDate as addDays,
  formatLocalDate as format,
  getTodayLocalDate,
  type LocalDateString,
} from '@shared/dates/localDate';
import type { BaseDocument } from '@shared/schemas/base';
import { useState } from 'react';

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

function useBodyDay(day: LocalDateString) {
  const { repo, profile, mine } = useSpace();
  const uid = profile.uid;
  const month = day.slice(0, 7);
  const path = mine ? `users/${uid}/bodyRollups` : '';
  const doc = useList<BodyMonth>(repo, path, { id: month }, 1)[0];
  const mark: BodyDay = doc?.marks?.[day] ?? emptyDay;

  async function save(patch: Partial<BodyDay>) {
    if (!mine) return;
    const nextMark: BodyDay = { ...mark, ...patch };
    const nextDoc: BodyMonth = { ...base(month), marks: { [day]: nextMark } };
    const status = useShellStore.getState();
    status.setSyncStatus('syncing');
    try {
      await repo.write([{ ...change(path, nextDoc), mergeKey: day }]);
      status.setSyncStatus(navigator.onLine ? 'synced' : 'offline');
    } catch {
      status.setSyncStatus('error');
    }
  }
  return { mark, doc, save, mine };
}

function DayCheckIn({ day, brief = false }: { day: LocalDateString; brief?: boolean }) {
  const { context } = useSpace();
  const ctx = context('body');
  const showSleep = featureEnabled(ctx.settings, 'sleep', true);
  const showHydration = featureEnabled(ctx.settings, 'hydration', true);
  const showCare = featureEnabled(ctx.settings, 'care', true);
  const { mark, save, mine } = useBodyDay(day);
  if (!mine)
    return <p className="quiet">Body &amp; health records stay private to your own space.</p>;

  return (
    <div className="stack">
      <div className="split">
        {showSleep && (
          <label className="field">
            Sleep (hours)
            <input
              type="number"
              step={0.5}
              min={0}
              max={24}
              value={mark.sleepHours || ''}
              placeholder="7.5"
              onChange={(e) => void save({ sleepHours: Math.max(0, Number(e.target.value)) })}
            />
          </label>
        )}
        <label className="field">
          Movement (minutes)
          <input
            type="number"
            min={0}
            max={600}
            value={mark.moveMins || ''}
            placeholder="30"
            onChange={(e) =>
              void save({ moveMins: Math.max(0, Math.floor(Number(e.target.value))) })
            }
          />
        </label>
        {showHydration && (
          <div className="field">
            <span>Hydration</span>
            <div className="line">
              <strong className="tabular-nums">{mark.water} glasses</strong>
              <button
                type="button"
                className="action tonal"
                onClick={() => void save({ water: mark.water + 1 })}
              >
                +1
              </button>
              {mark.water > 0 && (
                <button
                  type="button"
                  className="action ghost"
                  onClick={() => void save({ water: Math.max(0, mark.water - 1) })}
                >
                  −1
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      <fieldset className="stack tight">
        <legend className="quiet">Movement type (rest counts too)</legend>
        <div className="chips">
          {MOVE_TYPES.map((t) => (
            <button
              key={t}
              type="button"
              className="action"
              aria-pressed={mark.moveType === t}
              onClick={() => void save({ moveType: t })}
            >
              {t}
            </button>
          ))}
        </div>
      </fieldset>

      {!brief && (
        <>
          <fieldset className="stack tight">
            <legend className="quiet">Body recovery posture</legend>
            <div className="chips">
              {RECOVERIES.map((r) => (
                <button
                  key={r}
                  type="button"
                  className="action"
                  aria-pressed={mark.recovery === r}
                  onClick={() => void save({ recovery: r })}
                >
                  {r}
                </button>
              ))}
            </div>
          </fieldset>

          {showCare && (
            <fieldset className="stack tight">
              <legend className="quiet">Care, supplements &amp; factors</legend>
              <div className="chips">
                {FACTORS.map((f) => {
                  const on = mark.factors.includes(f);
                  return (
                    <button
                      key={f}
                      type="button"
                      className="action"
                      aria-pressed={on}
                      onClick={() =>
                        void save({
                          factors: on ? mark.factors.filter((x) => x !== f) : [...mark.factors, f],
                        })
                      }
                    >
                      {f}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          )}

          <label className="field">
            Body note
            <input
              maxLength={240}
              placeholder="How did movement or rest feel today?"
              value={mark.note}
              onChange={(e) => void save({ note: e.target.value })}
            />
          </label>
        </>
      )}
    </div>
  );
}

export function Capture({ onComplete }: { onComplete: () => void }) {
  const { profile } = useSpace();
  const today = getTodayLocalDate(profile.timezone);
  return (
    <div className="stack">
      <DayCheckIn day={today} brief />
      <button type="button" className="action primary" onClick={onComplete}>
        Done
      </button>
    </div>
  );
}

export function Widget() {
  const { profile, navigate, mine } = useSpace();
  const today = getTodayLocalDate(profile.timezone);
  const { mark, save } = useBodyDay(today);
  if (!mine) return <p className="quiet widget">Body &amp; health records are strictly private.</p>;
  return (
    <div className="widget stack">
      <span className="eyebrow">Body &amp; Care</span>
      <h2>Today’s Rhythm</h2>
      <div className="stats">
        <Stat label="Sleep" value={mark.sleepHours ? `${mark.sleepHours}h` : '–'} />
        <Stat label="Move" value={mark.moveMins ? `${mark.moveMins}m` : mark.moveType} />
        <Stat label="Water" value={`${mark.water}`} />
      </div>
      <div className="line">
        <button
          type="button"
          className="action tonal"
          onClick={() => void save({ water: mark.water + 1 })}
        >
          +1 water
        </button>
        <button type="button" className="action grow" onClick={() => navigate('/p/body')}>
          Open body
        </button>
      </div>
    </div>
  );
}

export default function Body() {
  const { profile, mine } = useSpace();
  const routines = useItems<CareRoutine>('body');
  const today = getTodayLocalDate(profile.timezone);
  const [day, setDay] = useState(today);
  const [tab, setTab] = useState<'Today' | 'Routines'>('Today');
  const [title, setTitle] = useState('');
  const [mins, setMins] = useState('30');
  const { doc } = useBodyDay(day);

  if (!mine) return <Empty>Body &amp; health logs stay strictly private to your own space.</Empty>;

  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(today, -i));
  const marks = doc?.marks ?? {};
  const weekMove = weekDays.reduce((s, d) => s + (marks[d]?.moveMins ?? 0), 0);
  const sleepEntries = weekDays.map((d) => marks[d]?.sleepHours ?? 0).filter((h) => h > 0);
  const avgSleep = sleepEntries.length
    ? (sleepEntries.reduce((a, b) => a + b, 0) / sleepEntries.length).toFixed(1)
    : '–';

  return (
    <div className="page">
      <span className="eyebrow">Private to you · {format(day)}</span>
      <div className="line">
        <h1 className="grow">Body, Fitness &amp; Care</h1>
        <ModuleMenu pluginId="body" />
      </div>
      <div className="stats">
        <Stat label="7-day movement" value={`${weekMove}m`} />
        <Stat label="Average sleep" value={avgSleep === '–' ? '–' : `${avgSleep}h`} />
      </div>
      <Tabs values={['Today', 'Routines'] as const} value={tab} set={setTab} />

      {tab === 'Today' ? (
        <section className="panel stack">
          <div className="line">
            <button type="button" className="action" onClick={() => setDay(addDays(day, -1))}>
              ← Day before
            </button>
            <strong className="grow text-center">{day === today ? 'Today' : format(day)}</strong>
            <button
              type="button"
              className="action"
              disabled={day >= today}
              onClick={() => setDay(addDays(day, 1))}
            >
              Next →
            </button>
          </div>
          <DayCheckIn key={day} day={day} />
        </section>
      ) : (
        <div className="stack">
          <form
            className="panel line"
            onSubmit={(e) => {
              e.preventDefault();
              if (!title.trim()) return;
              void routines.save(
                makeItem(
                  routines.uid,
                  {
                    kind: 'workout',
                    title: title.trim(),
                    category: 'Workout',
                    targetMins: Number(mins) || 30,
                    body: '',
                    tags: [],
                    links: [],
                    activity: { [today]: 1 },
                  },
                  false,
                ),
              );
              setTitle('');
            }}
          >
            <input
              className="input grow"
              aria-label="New routine name"
              placeholder="Morning mobility, Strength A, Supplements…"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <input
              className="input w-24"
              type="number"
              aria-label="Target minutes"
              value={mins}
              onChange={(e) => setMins(e.target.value)}
            />
            <button type="submit" className="action primary" disabled={!title.trim()}>
              Save routine
            </button>
          </form>
          {routines.items.length ? (
            <div className="panel">
              {routines.items.map((r) => (
                <div key={r.id} className="line rule">
                  <span className="grow">
                    <strong>{r.payload.title}</strong>
                    <span className="block quiet">{r.payload.targetMins} min</span>
                  </span>
                  <button type="button" className="action ghost" onClick={() => routines.trash(r)}>
                    Remove
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <Empty>Keep your reusable workout or care protocols here.</Empty>
          )}
        </div>
      )}
    </div>
  );
}
