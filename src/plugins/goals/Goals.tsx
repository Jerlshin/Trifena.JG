import { emitCoreEvent } from '@core/automations/engine';
import { LoadMoreBar } from '@core/connections/Spaces';
import { revise } from '@core/data/documents';
import { type Item, makeItem, useItems } from '@core/data/items';
import { Related } from '@core/links/Related';
import { featureEnabled } from '@core/plugins/live';
import type { GoalMetricOption } from '@core/plugins/types';
import { cash } from '@core/ui/cash';
import { Meter } from '@core/ui/Figures';
import { ModuleMenu } from '@core/ui/ModuleMenu';
import { Comments, Sharing, Totals } from '@core/ui/Sharing';
import { Empty, Sheet, Tabs } from '@core/ui/Surface';
import {
  formatLocalDate as format,
  getTodayLocalDate,
  isValidLocalDate,
} from '@shared/dates/localDate';
import { createMoney, formatMinorToPlainDecimal, parseAmountInput } from '@shared/money/minorUnits';
import { useEffect, useState } from 'react';
import { type Goal, pace, quarterEnd, ratio, remaining, yearEnd } from './engine';

type Row = Item<Goal>;
function useGoals() {
  const model = useItems<Goal>('goals');
  const today = getTodayLocalDate(model.profile.timezone);
  const step = (goal: Goal) => ({ ...goal.activity, [today]: (goal.activity[today] ?? 0) + 1 });
  return { ...model, today, step };
}
type Model = ReturnType<typeof useGoals>;
/** The modules in this space that offer numbers a goal can follow. */
function sources(model: Model) {
  return model.configs
    .filter((c) => c.enabled && c.pluginId !== 'goals')
    .map((c) => model.registry.getById(c.pluginId))
    .filter((p) => p?.goalMetricProvider !== undefined);
}
/**
 * Reads linked numbers live without triggering silent background Firestore writes on mount!
 * Users can persist the latest snapshot explicitly if desired (fixing v1's write-on-render bug).
 */
function useReading(item: Row, model: Model) {
  const { metric, start, state, progress } = item.payload;
  const { registry, context, today, ready } = model;
  const source = metric && model.configs.find((c) => c.pluginId === metric.plugin)?.enabled;
  const [liveReading, setLiveReading] = useState<{ value: number; asOf: string }>();
  const key = `${metric?.plugin} ${metric?.id} ${start} ${today} ${state} ${source} ${ready}`;
  useEffect(() => {
    if (!metric || !source || !ready || state !== 'Active') return;
    let live = true;
    void registry
      .getById(metric.plugin)
      ?.goalMetricProvider?.readMetric(context(metric.plugin), metric.id, {
        startDate: start,
        endDate: today,
      })
      .then((reading) => {
        if (!live || !reading) return;
        setLiveReading({ value: Math.round(reading.value), asOf: reading.asOf });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [key]);
  const value = liveReading?.value ?? progress.value;
  return {
    value,
    asOf: liveReading?.asOf ?? progress.asOf,
    dirty: liveReading !== undefined && liveReading.value !== progress.value,
    linked: !!source,
  };
}
const amount = (goal: Goal, value: number) =>
  goal.currency ? cash(value, goal.currency) : `${value.toLocaleString()} ${goal.unit}`.trim();
function Progress({ item, model, headed }: { item: Row; model: Model; headed?: boolean }) {
  const goal = item.payload;
  const { value } = useReading(item, model);
  const done = ratio(goal, value);
  const steps = goal.milestones.filter((m) => m.done).length;
  return (
    <Meter
      label={headed ? `${Math.round(done * 100)}%` : goal.title}
      ratio={done}
      expected={goal.state === 'Active' ? pace(goal, model.today) : undefined}
      detail={
        goal.target > 0
          ? `${amount(goal, value)} of ${amount(goal, goal.target)}`
          : goal.milestones.length
            ? `${steps} of ${goal.milestones.length} milestones`
            : 'Add a milestone to begin'
      }
    />
  );
}
function readNumber(text: string, currency: string) {
  if (!text.trim()) return null;
  if (currency) {
    try {
      return parseAmountInput(text, currency).minorUnits;
    } catch {
      return null;
    }
  }
  const value = Number(text.replace(/[\s,](?=\d{3}\b)/g, ''));
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}
const plain = (value: number, currency: string) =>
  currency ? formatMinorToPlainDecimal(createMoney(value, currency)) : String(value);
interface Choice extends GoalMetricOption {
  plugin: string;
  name: string;
}
function useChoices(model: Model) {
  const [choices, set] = useState<Choice[]>();
  const key = `${model.space.root}${model.ready}${model.configs.map((c) => c.pluginId + c.enabled)}`;
  // Asks once per space, not on every render.
  useEffect(() => {
    if (!model.ready) return;
    let live = true;
    void Promise.all(
      sources(model).map(async (p) => {
        const options = await p?.goalMetricProvider
          ?.listMetrics(model.context(p.id))
          .catch(() => []);
        return (options ?? []).map((o) => ({
          ...o,
          plugin: p?.id ?? '',
          name: p?.displayName ?? '',
        }));
      }),
    ).then((rows) => {
      if (live) set(rows.flat());
    });
    return () => {
      live = false;
    };
  }, [key]);
  return choices;
}
function GoalForm({ model, item, done }: { model: Model; item?: Row; done: () => void }) {
  const g = item?.payload;
  const choices = useChoices(model);
  const [title, name] = useState(g?.title ?? '');
  const [body, why] = useState(g?.body ?? '');
  const [linked, link] = useState(g?.metric ? `${g.metric.plugin} ${g.metric.id}` : '');
  const [measure, by] = useState<'Milestones' | 'A number' | 'A module'>(
    g ? (g.metric ? 'A module' : g.target ? 'A number' : 'Milestones') : 'A module',
  );
  const choice = choices?.find((c) => `${c.plugin} ${c.id}` === linked) ?? choices?.[0];
  const currency =
    measure === 'A module' ? (choice?.currency ?? (item ? (g?.currency ?? '') : '')) : '';
  const [text, set] = useState(g?.target ? plain(g.target, g.currency) : '');
  const [unit, call] = useState(g?.unit ?? '');
  const [start, from] = useState<string>(g?.start ?? model.today);
  const [due, until] = useState<string>(g ? (g.due ?? '') : yearEnd(model.today));
  const target = measure === 'Milestones' ? 0 : readNumber(text, currency);
  const valid =
    !!title.trim() &&
    isValidLocalDate(start) &&
    (!due || (isValidLocalDate(due) && due > start)) &&
    target !== null &&
    (measure === 'Milestones' || target > 0) &&
    (measure !== 'A module' || !!choice);
  const dates = [
    ['This quarter', quarterEnd(model.today)],
    ['This year', yearEnd(model.today)],
    ['Open-ended', ''],
  ] as const;
  function submit() {
    if (!valid || target === null || !isValidLocalDate(start)) return;
    const metric =
      measure === 'A module' && choice
        ? { plugin: choice.plugin, id: choice.id, label: choice.label }
        : null;
    const same = metric?.id === g?.metric?.id && metric?.plugin === g?.metric?.plugin;
    const next = {
      title: title.trim(),
      body,
      start,
      due: isValidLocalDate(due) ? due : null,
      target,
      currency,
      unit: metric ? (choice?.unit ?? '') : unit.trim(),
      metric,
      progress: g && same ? g.progress : { value: 0, asOf: '' },
    };
    if (item) void model.update(item, next);
    else
      void model.save(
        makeItem<Goal>(
          model.uid,
          { ...next, tags: [], links: [], activity: {}, milestones: [], state: 'Active' },
          !model.mine,
        ),
      );
    done();
  }
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <label className="field">
        Goal
        <input
          required
          maxLength={140}
          placeholder="Lisbon in spring"
          value={title}
          onChange={(e) => name(e.target.value)}
        />
      </label>
      <fieldset className="stack tight">
        <legend className="quiet">Measured by</legend>
        <Tabs values={['A module', 'A number', 'Milestones'] as const} value={measure} set={by} />
      </fieldset>
      {measure === 'A module' &&
        (choices === undefined ? (
          <p className="quiet">Looking at what your modules can count…</p>
        ) : choices.length ? (
          <label className="field">
            Follows
            <select
              value={choice ? `${choice.plugin} ${choice.id}` : ''}
              onChange={(e) => link(e.target.value)}
            >
              {[...new Set(choices.map((c) => c.name))].map((group) => (
                <optgroup key={group} label={group}>
                  {choices
                    .filter((c) => c.name === group)
                    .map((c) => (
                      <option key={c.plugin + c.id} value={`${c.plugin} ${c.id}`}>
                        {c.label}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
          </label>
        ) : (
          <p className="quiet">
            Turn on Habits, Tasks or Money in this space and a goal can follow them by itself.
          </p>
        ))}
      {measure !== 'Milestones' && (
        <div className="split">
          <label className="field">
            Target{' '}
            {currency
              ? `in ${currency}`
              : measure === 'A module' && choice
                ? `in ${choice.unit}`
                : ''}
            <input inputMode="decimal" value={text} onChange={(e) => set(e.target.value)} />
          </label>
          {measure === 'A number' && (
            <label className="field">
              Unit
              <input
                maxLength={24}
                placeholder="books"
                value={unit}
                onChange={(e) => call(e.target.value)}
              />
            </label>
          )}
        </div>
      )}
      <div className="chips">
        {dates.map(([label, value]) => (
          <button
            type="button"
            className="action"
            key={label}
            aria-pressed={due === value}
            onClick={() => until(value)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="split">
        <label className="field">
          Counting from
          <input type="date" value={start} onChange={(e) => from(e.target.value)} />
        </label>
        <label className="field">
          By
          <input type="date" value={due} onChange={(e) => until(e.target.value)} />
        </label>
      </div>
      <label className="field">
        Why it matters
        <textarea maxLength={4000} value={body} onChange={(e) => why(e.target.value)} />
      </label>
      <button type="submit" className="action primary" disabled={!valid}>
        {item ? 'Save changes' : 'Set this goal'}
      </button>
    </form>
  );
}
function GoalCard({ item, model }: { item: Row; model: Model }) {
  const goal = item.payload;
  const editable = model.canEdit(item);
  const reading = useReading(item, model);
  const showMilestones = featureEnabled(model.context('goals').settings, 'milestones', true);
  const [text, set] = useState('');
  const [value, record] = useState('');
  const [editing, edit] = useState(false);
  const [talking, talk] = useState(false);
  const plugin = goal.metric && model.registry.getById(goal.metric.plugin);
  const off =
    goal.metric && !model.configs.some((c) => c.enabled && c.pluginId === goal.metric?.plugin);
  const reached = goal.state !== 'Reached' && ratio(goal, reading.value) >= 1;
  const number = readNumber(value, goal.currency);
  return (
    <section className="panel">
      <div className="line">
        <h2 className="grow">{goal.title}</h2>
        {goal.horizon && <span className="pill">{goal.horizon}</span>}
      </div>
      <Progress item={item} model={model} headed />
      <span className="quiet">
        {goal.state === 'Reached' ? 'Reached' : remaining(goal, model.today)}
        {goal.metric &&
          ` · follows ${goal.metric.label.toLowerCase()} since ${format(goal.start, undefined, { month: 'short', day: 'numeric' })}`}
      </span>
      {reading.dirty && editable && (
        <button
          type="button"
          className="action tonal"
          onClick={() =>
            void model.update(item, {
              progress: { value: reading.value, asOf: reading.asOf },
              ...(reading.value > goal.progress.value ? { activity: model.step(goal) } : {}),
            })
          }
        >
          Save synced progress ({amount(goal, reading.value)})
        </button>
      )}
      {off && (
        <p className="scope">
          Showing the last known progress. Turn on {plugin?.displayName ?? 'the linked module'} to
          keep it current.
        </p>
      )}
      {reached && (
        <div className="line scope">
          <strong className="grow">You made it.</strong>
          {editable && (
            <button
              type="button"
              className="action primary"
              onClick={() => {
                void model.update(item, { state: 'Reached', activity: model.step(goal) });
                emitCoreEvent({
                  event: 'goal.reached',
                  pluginId: 'goals',
                  itemId: item.id,
                  day: model.today,
                  data: { title: goal.title },
                });
              }}
            >
              Mark as reached
            </button>
          )}
        </div>
      )}
      {goal.body && <p className="whitespace-pre-wrap">{goal.body}</p>}
      <Related id={item.id} pluginId="goals" />
      {showMilestones && goal.milestones.length > 0 && (
        <ul className="stack tight">
          {goal.milestones.map((m, i) => (
            <li className="line" key={`${i}-${m.title}`}>
              <label className="line grow">
                <input
                  type="checkbox"
                  checked={m.done}
                  disabled={!editable}
                  onChange={() =>
                    void model.update(item, {
                      milestones: goal.milestones.map((x, j) =>
                        i === j ? { ...x, done: !x.done } : x,
                      ),
                      ...(m.done ? {} : { activity: model.step(goal) }),
                    })
                  }
                />
                <span className={m.done ? 'struck' : ''}>{m.title}</span>
              </label>
              {editable && (
                <button
                  type="button"
                  className="action"
                  aria-label={`Remove milestone ${m.title}`}
                  onClick={() =>
                    void model.update(item, {
                      milestones: goal.milestones.filter((_, j) => i !== j),
                    })
                  }
                >
                  ×
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {editable && goal.state !== 'Reached' && (
        <>
          <form
            className="line"
            onSubmit={(e) => {
              e.preventDefault();
              if (!text.trim()) return;
              void model.update(item, {
                milestones: [...goal.milestones, { title: text.trim(), done: false }],
              });
              set('');
            }}
          >
            <input
              className="input grow"
              aria-label={`New milestone for ${goal.title}`}
              placeholder="Add a milestone"
              maxLength={140}
              value={text}
              onChange={(e) => set(e.target.value)}
            />
            <button type="submit" className="action" disabled={!text.trim()}>
              Add
            </button>
          </form>
          {goal.target > 0 && !goal.metric && (
            <form
              className="line"
              onSubmit={(e) => {
                e.preventDefault();
                if (number === null) return;
                void model.update(item, {
                  progress: { value: number, asOf: new Date().toISOString() },
                  activity: model.step(goal),
                });
                record('');
              }}
            >
              <input
                className="input grow"
                inputMode="decimal"
                aria-label={`Where ${goal.title} stands now`}
                placeholder="Where it stands now"
                value={value}
                onChange={(e) => record(e.target.value)}
              />
              <button type="submit" className="action" disabled={number === null}>
                Update
              </button>
            </form>
          )}
        </>
      )}
      <div className="line">
        {editable && (
          <button type="button" className="action" onClick={() => edit(true)}>
            Edit
          </button>
        )}
        {editable && (
          <button
            type="button"
            className="action"
            onClick={() =>
              void model.update(item, { state: goal.state === 'Active' ? 'Resting' : 'Active' })
            }
          >
            {goal.state === 'Active' ? 'Let it rest' : 'Pick it up again'}
          </button>
        )}
        {(model.space.circle || item.shared) && (
          <button
            type="button"
            className="action"
            aria-expanded={talking}
            onClick={() => talk(!talking)}
          >
            Comments
          </button>
        )}
      </div>
      {talking && <Comments item={item} plugin="goals" />}
      {editing && (
        <Sheet title="Edit goal" close={() => edit(false)}>
          <GoalForm model={model} item={item} done={() => edit(false)} />
          <Sharing item={item} edit={(next) => void model.save(revise(item, next))} />
          <button
            type="button"
            className="action"
            onClick={() => {
              edit(false);
              model.trash(item);
            }}
          >
            Move to Trash
          </button>
        </Sheet>
      )}
    </section>
  );
}
export function Capture({ onComplete }: { onComplete: () => void }) {
  return <GoalForm model={useGoals()} done={onComplete} />;
}
export function Widget() {
  const model = useGoals();
  if (model.scope === 'summary_only') return <Totals plugin="goals" />;
  const active = model.items.filter((g) => g.payload.state === 'Active').slice(0, 3);
  return (
    <div className="widget stack">
      <span className="eyebrow">Goals</span>
      <h2>Active Goals</h2>
      {active.length ? (
        active.map((g) => <Progress key={g.id} item={g} model={model} />)
      ) : (
        <p className="quiet">Name one thing you are moving toward.</p>
      )}
      <button type="button" className="action" onClick={() => model.navigate('/p/goals')}>
        Open goals
      </button>
    </div>
  );
}
export default function Goals() {
  const model = useGoals();
  const [adding, add] = useState(false);
  const [tab, view] = useState<Goal['state']>('Active');
  if (model.scope === 'summary_only') return <Totals plugin="goals" />;
  const shown = model.items
    .filter((g) => g.payload.state === tab)
    .sort((a, b) => (a.payload.due ?? '9999').localeCompare(b.payload.due ?? '9999'));
  return (
    <div className="page">
      <span className="eyebrow">{model.space.title}</span>
      <div className="line">
        <h1 className="grow">Goals</h1>
        <ModuleMenu pluginId="goals" />
        {model.canAdd && (
          <button type="button" className="action primary" onClick={() => add(true)}>
            New goal
          </button>
        )}
      </div>
      <Tabs values={['Active', 'Resting', 'Reached'] as const} value={tab} set={view} />
      <Totals plugin="goals" />
      {shown.length ? (
        <div className="split">
          {shown.map((g) => (
            <GoalCard key={g.id} item={g} model={model} />
          ))}
        </div>
      ) : (
        <Empty>
          {tab === 'Active'
            ? 'A goal can follow your habits, savings or finished tasks and keep count for you.'
            : tab === 'Resting'
              ? 'Goals you set down for a while wait here.'
              : 'What you reach stays here to look back on.'}
        </Empty>
      )}
      <LoadMoreBar pluginId="goals" />
      {adding && (
        <Sheet title="New goal" close={() => add(false)}>
          <GoalForm model={model} done={() => add(false)} />
        </Sheet>
      )}
    </div>
  );
}
