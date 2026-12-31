import { LoadMoreBar } from '@core/connections/Spaces';
import { change } from '@core/data/documents';
import { makeItem } from '@core/data/items';
import { useRoomVerbs } from '@core/layout/instruments';
import { featureEnabled } from '@core/plugins/live';
import { useShellStore } from '@core/state/shellStore';
import { loadable } from '@core/ui/loadable';
import { ModuleMenu } from '@core/ui/ModuleMenu';
import { Comments, Sharing } from '@core/ui/Sharing';
import { Movable, Sort } from '@core/ui/Sort';
import { arrayMove } from '@dnd-kit/sortable';
import {
  assertLocalDate,
  type LocalDateString as Day,
  formatLocalDate as format,
} from '@shared/dates/localDate';
import { useState } from 'react';
import { Heading, Skeleton } from '../../design-system/Primitives';
import { Ring } from '../../design-system/Ring';
import { Empty, Sheet, Tabs } from '../../design-system/Surface';
import {
  anchors,
  clear,
  consistency,
  days,
  type Entry,
  type Habit,
  key,
  modes,
  scheduled,
  schedules,
} from './engine';
import { CheckIn, List, Matrix, Pulse, type Rhythm, useDay, useHabits } from './Today';

const Group = loadable(async () => ({ default: (await import('./Graphs')).Group }));
const Graphs = loadable(() => import('./Graphs'));
function Editor({
  model,
  day,
  entry,
  routine = false,
  close,
}: {
  model: Rhythm;
  day: Day;
  entry?: Entry;
  routine?: boolean;
  close: () => void;
}) {
  const [h, set] = useState<Habit>(
    entry?.payload ?? {
      title: '',
      goal: 8,
      unit: 'glasses',
      anchor: 'Anytime',
      steps: [],
      area: '',
      cue: '',
      start: day,
      schedule: 'Daily',
      interval: 3,
      days: [0, 1, 2, 3, 4, 5, 6],
      state: 'Active',
      summary: false,
      mode: routine ? 'Routine' : 'Binary',
    },
  );
  const patch = (v: Partial<Habit>) => set({ ...h, ...v });
  const [opened] = useState(entry);
  const [cap, limit] = useState(entry?.cap ?? 'full_edit');
  const [circle, select] = useState('');
  const choices = model.members.filter(
    (m) => m.role !== 'viewer' && ['contribute', 'full_edit'].includes(m.scopes.habits ?? ''),
  );
  const [step, write] = useState('');
  const canSave = h.title.trim() && h.days.length && (h.mode !== 'Routine' || h.steps.length);
  const save = () => {
    if (circle) {
      // A shared copy carries the definition only. Existing personal logs stay under the author.
      const copy = makeItem(model.uid, { ...h, summary: false }, true);
      model.repo.post([change(`circles/${circle}/modules/habits/items`, copy)]);
      model.select(`circles/${circle}`);
    } else {
      const saved = opened
        ? model.edit(opened, { ...opened, payload: h, cap })
        : model.save(makeItem(model.uid, h, !!model.space.circle));
      if (!saved) return;
    }
    close();
  };
  function changeState(state: Habit['state']) {
    if (!entry) return;
    void model.update(entry, { state });
    useShellStore.getState().pushToast({
      message: `Habit ${state.toLowerCase()}`,
      undoLabel: 'Undo',
      onUndo: () => void model.update(entry, { state: entry.payload.state }),
    });
    close();
  }
  return (
    <Sheet stowable title={entry ? 'Edit habit' : 'New habit'} close={close}>
      <span className="eyebrow">{model.space.title}</span>
      <label className="field">
        Habit name
        <input
          value={h.title}
          maxLength={90}
          placeholder="Read a chapter"
          onChange={(e) => patch({ title: e.target.value })}
        />
      </label>
      {!entry && <Tabs values={modes} value={h.mode} set={(mode) => patch({ mode })} />}
      {['Target', 'Limit'].includes(h.mode) && (
        <div className="split">
          <label className="field">
            {h.mode === 'Limit' ? 'Maximum' : 'Target'}
            <input
              type="number"
              min={h.mode === 'Limit' ? 0 : 1}
              value={h.goal}
              onChange={(e) =>
                patch({ goal: Math.max(h.mode === 'Limit' ? 0 : 1, Number(e.target.value)) })
              }
            />
          </label>
          <label className="field">
            Unit
            <input value={h.unit} onChange={(e) => patch({ unit: e.target.value })} />
          </label>
          {h.mode === 'Target' && (
            <label className="field">
              Low-battery minimum (optional)
              <input
                type="number"
                min={0}
                placeholder={String(Math.max(1, Math.ceil(h.goal / 3)))}
                value={h.minGoal ?? ''}
                onChange={(e) =>
                  patch({
                    minGoal: e.target.value ? Math.max(0, Number(e.target.value)) : undefined,
                  })
                }
              />
            </label>
          )}
        </div>
      )}
      {h.mode === 'Routine' && (
        <>
          <Sort ids={h.steps} drop={(i, j) => patch({ steps: arrayMove(h.steps, i, j) })}>
            {h.steps.map((s) => (
              <Movable key={s} id={s} label={s} className="line">
                {s}
                <button
                  type="button"
                  className="action"
                  onClick={() => patch({ steps: h.steps.filter((x) => x !== s) })}
                >
                  Remove
                </button>
              </Movable>
            ))}
          </Sort>
          <form
            className="line"
            onSubmit={(e) => {
              e.preventDefault();
              patch({ steps: [...h.steps, step.trim()] });
              write('');
            }}
          >
            <input
              className="input grow"
              aria-label="Routine step"
              value={step}
              onChange={(e) => write(e.target.value)}
            />
            <button
              className="action"
              type="submit"
              disabled={!step.trim() || h.steps.includes(step.trim())}
            >
              Add step
            </button>
          </form>
        </>
      )}
      <div className="line">
        <label className="field grow">
          Schedule
          <select
            value={h.schedule}
            onChange={(e) => {
              const schedule = e.target.value as Habit['schedule'];
              patch({
                schedule,
                ...(schedule === 'Weekdays'
                  ? { days: [0, 1, 2, 3, 4] }
                  : schedule === 'Daily'
                    ? { days: [0, 1, 2, 3, 4, 5, 6] }
                    : {}),
              });
            }}
          >
            {schedules.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        {['Weekly quota', 'Every N days'].includes(h.schedule) && (
          <label className="field">
            {h.schedule === 'Weekly quota' ? 'Times per week' : 'Interval'}
            <input
              type="number"
              min={1}
              max={h.schedule === 'Weekly quota' ? 7 : 365}
              value={h.interval}
              onChange={(e) =>
                patch({
                  interval: Math.min(
                    h.schedule === 'Weekly quota' ? 7 : 365,
                    Math.max(1, Math.floor(Number(e.target.value))),
                  ),
                })
              }
            />
          </label>
        )}
        <label className="field grow">
          Anchor
          <select value={h.anchor} onChange={(e) => patch({ anchor: e.target.value })}>
            {anchors.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
      </div>
      <p className="quiet">Active days · leave rest days unselected</p>
      <div className="line">
        {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((label, i) => (
          <button
            key={label}
            type="button"
            className="action"
            aria-pressed={h.days.includes(i)}
            onClick={() =>
              patch({ days: h.days.includes(i) ? h.days.filter((d) => d !== i) : [...h.days, i] })
            }
          >
            {label}
          </button>
        ))}
      </div>
      <div className="split">
        <label className="field">
          After…
          <input
            value={h.cue}
            placeholder="my morning coffee"
            onChange={(e) => patch({ cue: e.target.value })}
          />
        </label>
        <label className="field">
          Life area
          <input value={h.area} onChange={(e) => patch({ area: e.target.value })} />
        </label>
      </div>
      <label className="field">
        Start date
        <input
          type="date"
          value={h.start}
          max={day}
          onChange={(e) => {
            if (e.target.value) patch({ start: assertLocalDate(e.target.value) });
          }}
        />
      </label>
      {model.mine ? (
        <label className="field">
          Visibility
          <select
            value={circle || (h.summary ? 'summary_only' : 'private')}
            onChange={(e) => {
              const v = e.target.value;
              select(v === 'private' || v === 'summary_only' ? '' : v);
              patch({ summary: v === 'summary_only' });
            }}
          >
            <option value="private">Private</option>
            <option value="summary_only">Summary only · future check-ins</option>
            {choices.map((m) => (
              <option key={m.circle} value={m.circle}>
                Shared circle · {m.name}
              </option>
            ))}
          </select>
          {circle
            ? 'Only the habit definition is copied. Past logs and private notes stay here.'
            : 'Only people with an explicit grant can see summaries.'}
        </label>
      ) : (
        <p className="scope">Shared circle habit · everyone logs independently</p>
      )}
      {entry && model.space.circle && model.space.role === 'owner' && (
        <Sharing item={{ ...entry, cap }} edit={(next) => limit(next.cap)} />
      )}
      <div className="line">
        {entry && (
          <>
            <button type="button" className="action" onClick={() => changeState('Paused')}>
              Pause
            </button>
            <button type="button" className="action" onClick={() => changeState('Archived')}>
              Archive
            </button>
          </>
        )}
        <button
          className="action primary grow"
          type="button"
          disabled={!canSave}
          onClick={() => save()}
        >
          {circle ? 'Create circle habit' : 'Save habit'}
        </button>
      </div>
    </Sheet>
  );
}
export default function Habits() {
  const today = useDay();
  const [chosen, choose] = useState<Day>();
  const date = chosen ?? today;
  const model = useHabits(date);
  const dailyRate = consistency(model.active, [date], model.marks);
  const [editor, edit] = useState<Entry | 'new' | 'routine'>();
  const [tab, set] = useState<'Check in' | 'Graphs'>('Check in');

  const [picker, pick] = useState<'Log habit' | 'Grace' | 'Routine'>();
  const [logging, log] = useState<Entry>();
  const scheduledToday = model.active.filter((h) => scheduled(h.payload, date));
  const routines = scheduledToday.filter((h) => h.payload.mode === 'Routine');

  useRoomVerbs(
    model.canLog
      ? [
          scheduledToday.length > 0 && ['Log habit', () => pick('Log habit')],
          scheduledToday.length > 0 && ['Grace', () => pick('Grace')],
          ['Routine', () => (routines.length ? pick('Routine') : edit('routine'))],
          ['New habit', () => edit('new')],
          ['Graphs', () => set('Graphs')],
          ['Check in', () => set('Check in')],
        ]
      : [],
  );
  if (!model.ready) return <Skeleton label="Opening habits…" />;
  return (
    <div className="page habits showcase">
      <Heading title="Habits" kicker={`${model.space.title} · ${format(today)}`}>
        <ModuleMenu pluginId="habits" />
        {model.canLog && (
          <button className="action primary" type="button" onClick={() => edit('new')}>
            New habit
          </button>
        )}
      </Heading>
      <div className="page-stock">
        {!model.canLog ? (
          <>
            <Pulse root={model.space.root} date={today} title="Shared progress" />
            {model.space.circle && (
              <Group
                waiting={<Skeleton label="Opening group history…" />}
                model={model}
                today={today}
              />
            )}
            {model.active.map((h) => (
              <p key={h.id}>{h.payload.title}</p>
            ))}
          </>
        ) : (
          <>
            <Tabs values={['Check in', 'Graphs'] as const} value={tab} set={set} />
            {tab === 'Graphs' ? (
              <Graphs
                waiting={<Skeleton label="Opening your year…" />}
                model={model}
                today={today}
              />
            ) : (
              <>
                <div className="line date-line">
                  <span className="grow">{date === today ? 'Today' : format(date)}</span>
                  <input
                    type="date"
                    aria-label="Log date"
                    className="input"
                    max={today}
                    value={date}
                    onChange={(e) => {
                      if (e.target.value && e.target.value <= today)
                        choose(assertLocalDate(e.target.value));
                    }}
                  />
                  <button
                    type="button"
                    className="action"
                    disabled={date === today}
                    onClick={() => choose(undefined)}
                  >
                    Today
                  </button>
                </div>
                <div className="strip day-strip">
                  {days(today, 14)
                    .reverse()
                    .map((d) => (
                      <button
                        type="button"
                        className="day-key"
                        key={d}
                        aria-pressed={d === date}
                        onClick={() => choose(d)}
                      >
                        {format(d, undefined, { weekday: 'short' })}
                        <strong>{d.slice(-2)}</strong>
                      </button>
                    ))}
                </div>
                {model.active.length ? (
                  <>
                    <div className="daily-checks">
                      <div className="completion">
                        <Ring value={dailyRate ?? 0} size={114} />
                        <div>
                          <p className="eyebrow">Daily rhythm</p>
                          <h2>
                            {dailyRate === null ? 'Rest day' : `${Math.round(dailyRate * 100)}%`}
                          </h2>
                        </div>
                      </div>
                      <List model={model} date={date} edit={edit} />
                    </div>
                    {featureEnabled(model.context('habits').settings, 'matrix', true) && (
                      <Matrix model={model} date={date} />
                    )}
                    <LoadMoreBar pluginId="habits" />
                  </>
                ) : (
                  <Empty motif="sprig">
                    <h2>Start with a ritual you already enjoy.</h2>
                    <p>A walk, a page or a glass of water.</p>
                    <button type="button" className="action" onClick={() => edit('new')}>
                      Plan a habit
                    </button>
                  </Empty>
                )}
                {model.items
                  .filter((h) => h.payload.state !== 'Active')
                  .map((h) => (
                    <div className="line panel" key={h.id}>
                      {h.payload.title} · {h.payload.state}
                      {model.canEdit(h) && (
                        <button
                          type="button"
                          className="action"
                          onClick={() => void model.update(h, { state: 'Active' })}
                        >
                          Resume
                        </button>
                      )}
                    </div>
                  ))}
              </>
            )}
          </>
        )}
        {tab === 'Check in' &&
          model.space.circle &&
          model.active.map((h) => <Discussion key={h.id} item={h} />)}
      </div>
      {picker && (
        <Sheet title={picker} close={() => pick(undefined)}>
          <p className="quiet">
            {format(date)} ·{' '}
            {picker === 'Grace' ? 'Choose a habit to rest today.' : 'Choose a habit to check in.'}
          </p>
          {(picker === 'Routine' ? routines : scheduledToday).map((h) => (
            <button
              type="button"
              className="action"
              key={h.id}
              onClick={() => {
                if (picker === 'Grace')
                  model.log(h, date, { ...(model.marks[key(h.id, date)] ?? clear), skip: true });
                else log(h);
                pick(undefined);
              }}
            >
              {h.payload.title}
            </button>
          ))}
        </Sheet>
      )}
      {logging && <CheckIn h={logging} model={model} d={date} close={() => log(undefined)} />}
      {editor && (
        <Editor
          day={date}
          model={model}
          entry={typeof editor === 'string' ? undefined : editor}
          routine={editor === 'routine'}
          close={() => edit(undefined)}
        />
      )}
    </div>
  );
}

function Discussion({ item }: { item: Entry }) {
  const [open, set] = useState(false);
  return (
    <details className="panel" onToggle={(e) => set(e.currentTarget.open)}>
      <summary>Discuss {item.payload.title}</summary>
      {open && <Comments item={item} plugin="habits" />}
    </details>
  );
}
