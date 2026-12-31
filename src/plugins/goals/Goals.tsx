import { emitCoreEvent } from '@core/automations/engine';
import { LoadMoreBar } from '@core/connections/Spaces';
import { type Item, makeItem, useItems } from '@core/data/items';
import { turns, useRoomVerbs } from '@core/layout/instruments';
import { Related } from '@core/links/Related';
import { featureEnabled } from '@core/plugins/live';
import type { GoalMetricOption } from '@core/plugins/types';
import { cash } from '@core/ui/cash';
import { ModuleMenu } from '@core/ui/ModuleMenu';
import { RecordFoot, useOpenRecord } from '@core/ui/Record';
import { Comments, Sharing, Totals } from '@core/ui/Sharing';
import {
  formatLocalDate as format,
  getTodayLocalDate,
  isValidLocalDate,
} from '@shared/dates/localDate';
import { createMoney, formatMinorToPlainDecimal, parseAmountInput } from '@shared/money/minorUnits';
import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { QuickAdd } from '../../design-system/Fields';
import { Meter } from '../../design-system/Figures';
import { Action, Heading } from '../../design-system/Primitives';
import { Empty, Sheet, Tabs } from '../../design-system/Surface';
import { TickRow } from '../../design-system/Tick';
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
/** Reads a linked number as it stands now. Opening a goal never writes, so keeping it is a choice. */
function useReading(item: Row, model: Model) {
  const { metric, start, state, progress } = item.payload;
  const { registry, context, today, allReady: ready, settled } = model;
  const source = metric && model.configs.find((c) => c.pluginId === metric.plugin)?.enabled;
  const [liveReading, setLiveReading] = useState<{ value: number; asOf: string }>();
  const [silent, giveUp] = useState(false);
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
        if (!live) return;
        giveUp(!reading);
        if (reading) setLiveReading({ value: Math.round(reading.value), asOf: reading.asOf });
      })
      .catch(() => live && giveUp(true));
    return () => {
      live = false;
    };
  }, [key, settled]);
  const value = liveReading?.value ?? progress.value;
  return {
    value,
    asOf: liveReading?.asOf ?? progress.asOf,
    dirty: liveReading !== undefined && liveReading.value !== progress.value,
    // Zero is a reading. Never having had one is not, and is said in words.
    known: !metric || !!liveReading || !!progress.asOf,
    linked: !!source,
    silent,
  };
}
const amount = (goal: Goal, value: number) =>
  goal.currency ? cash(value, goal.currency) : `${value.toLocaleString()} ${goal.unit}`.trim();
function Progress({ item, model, headed }: { item: Row; model: Model; headed?: boolean }) {
  const goal = item.payload;
  const { value, known, linked, silent } = useReading(item, model);
  const done = ratio(goal, value);
  const steps = goal.milestones.filter((m) => m.done).length;
  if (!known)
    return (
      <p className="quiet">
        {!headed && `${goal.title}: `}
        {linked && !silent
          ? 'Reading the latest number…'
          : 'No reading yet from the module it follows.'}
      </p>
    );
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
  const key = `${model.space.root}${model.allReady}${model.configs.map((c) => c.pluginId + c.enabled)}`;
  // Asks once per space, not on every render.
  useEffect(() => {
    if (!model.allReady) return;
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
  const [opened] = useState(item);
  const g = opened?.payload;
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
  const year = yearEnd(model.today);
  const quarter = quarterEnd(model.today);
  const [due, until] = useState<string>(g ? (g.due ?? '') : year > model.today ? year : '');
  const target = measure === 'Milestones' ? 0 : readNumber(text, currency);
  const valid =
    !!title.trim() &&
    isValidLocalDate(start) &&
    (!due || (isValidLocalDate(due) && due > start)) &&
    target !== null &&
    (measure === 'Milestones' || target > 0) &&
    (measure !== 'A module' || !!choice);
  const dates = [
    ...(quarter === year ? [] : [['This quarter', quarter] as const]),
    ['This year', year],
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
    if (opened && g) {
      if (!model.edit(opened, { ...opened, payload: { ...g, ...next } })) return;
    } else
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
      <fieldset className="choices">
        <legend>Measured by</legend>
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
        <div className="controls">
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
          <Action
            key={label}
            disabled={!!value && value <= start}
            aria-pressed={due === value}
            onClick={() => until(value)}
          >
            {label}
          </Action>
        ))}
      </div>
      <div className="controls">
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
      <div className="sheet-actions">
        <Action type="submit" tone="primary" disabled={!valid}>
          {item ? 'Save changes' : 'Set this goal'}
        </Action>
      </div>
    </form>
  );
}
function EditGoal({ item, model, close }: { item: Row; model: Model; close: () => void }) {
  return (
    <Sheet stowable title="Edit goal" close={close}>
      <GoalForm model={model} item={item} done={close} />
      <Sharing item={item} edit={(next) => void model.edit(item, next)} />
      <div className="sheet-actions">
        <Action
          tone="ghost"
          onClick={() => {
            close();
            model.trash(item);
          }}
        >
          Move to Trash
        </Action>
      </div>
    </Sheet>
  );
}
function Milestones({ item, model }: { item: Row; model: Model }) {
  const goal = item.payload;
  const editable = model.canEdit(item);
  return (
    <section aria-label={`Milestones for ${goal.title}`}>
      {goal.milestones.map((m, i) => (
        <div className="removable" key={`${i}-${m.title}`}>
          <TickRow
            label={m.title}
            on={m.done}
            disabled={!editable}
            set={(done) =>
              void model.update(item, {
                milestones: goal.milestones.map((x, j) => (i === j ? { ...x, done } : x)),
                ...(done ? { activity: model.step(goal) } : {}),
              })
            }
          />
          {editable && (
            <Action
              tone="ghost"
              aria-label={`Remove milestone ${m.title}`}
              onClick={() =>
                void model.update(item, { milestones: goal.milestones.filter((_, j) => i !== j) })
              }
            >
              <X size={16} aria-hidden="true" />
            </Action>
          )}
        </div>
      ))}
      {editable && goal.state !== 'Reached' && (
        <QuickAdd
          label={`New milestone for ${goal.title}`}
          placeholder="Add a milestone"
          maxLength={140}
          add={(title) =>
            void model.update(item, { milestones: [...goal.milestones, { title, done: false }] })
          }
        />
      )}
    </section>
  );
}
/** An active goal, open on the page: how far, how long, and the next steps. */
function GoalChapter({ item, model, current }: { item: Row; model: Model; current: boolean }) {
  const goal = item.payload;
  const editable = model.canEdit(item);
  const reading = useReading(item, model);
  const showMilestones = featureEnabled(model.context('goals').settings, 'milestones', true);
  const [value, record] = useState('');
  const [editing, edit] = useState(false);
  const [looking, look] = useState(false);
  const article = useRef<HTMLElement>(null);
  // Once for each time it is asked for. After that the page belongs to the reader.
  useEffect(() => {
    if (current) article.current?.scrollIntoView({ block: 'center' });
  }, [current, model.visit]);
  const plugin = goal.metric && model.registry.getById(goal.metric.plugin);
  const reached = reading.known && ratio(goal, reading.value) >= 1;
  const number = readNumber(value, goal.currency);
  return (
    <article className="goal" ref={article}>
      <div className="stack goal-story">
        <div>
          <p className="eyebrow">
            {[goal.horizon, remaining(goal, model.today)].filter(Boolean).join(' · ')}
          </p>
          <h2>{goal.title}</h2>
        </div>
        <Progress item={item} model={model} headed />
        {goal.metric && (
          <p className="quiet">
            Follows {goal.metric.label.toLowerCase()} since{' '}
            {format(goal.start, undefined, { month: 'short', day: 'numeric' })}.
            {!reading.linked &&
              ` Turn on ${plugin?.displayName ?? 'the linked module'} to keep it current.`}
          </p>
        )}
        {reached && (
          <div className="line leaf">
            <strong className="lead grow">You made it.</strong>
            {editable && (
              <Action
                tone="primary"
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
              </Action>
            )}
          </div>
        )}
        {goal.body && <p className="record-text">{goal.body}</p>}
        <div className="filters">
          {reading.dirty && editable && (
            <Action
              tone="tonal"
              onClick={() =>
                void model.update(item, {
                  progress: { value: reading.value, asOf: reading.asOf },
                  ...(reading.value > goal.progress.value ? { activity: model.step(goal) } : {}),
                })
              }
            >
              Save synced progress ({amount(goal, reading.value)})
            </Action>
          )}
          {editable && <Action onClick={() => edit(true)}>Edit</Action>}
          {editable && (
            <Action tone="ghost" onClick={() => void model.update(item, { state: 'Resting' })}>
              Let it rest
            </Action>
          )}
        </div>
      </div>
      <div className="stack goal-steps">
        {editable && goal.target > 0 && !goal.metric && (
          <form
            className="quick-add"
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
              className="input"
              inputMode="decimal"
              aria-label={`Where ${goal.title} stands now`}
              placeholder="Where it stands now"
              value={value}
              onChange={(e) => record(e.target.value)}
            />
            <Action type="submit" tone="tonal" disabled={number === null}>
              Update
            </Action>
          </form>
        )}
        {showMilestones && <Milestones item={item} model={model} />}
        <details className="disclosure" onToggle={(e) => look(e.currentTarget.open)}>
          <summary>
            {model.space.circle || item.shared ? 'Links and comments' : 'Linked records'}
          </summary>
          {looking && (
            <>
              <Related id={item.id} pluginId="goals" />
              {(model.space.circle || item.shared) && <Comments item={item} plugin="goals" />}
            </>
          )}
        </details>
      </div>
      {editing && <EditGoal item={item} model={model} close={() => edit(false)} />}
    </article>
  );
}
/** A goal set down or finished: one line in a list, with all of it a press away. */
function GoalRow({ item, model, open }: { item: Row; model: Model; open: () => void }) {
  const goal = item.payload;
  const last = Object.keys(goal.activity).filter(isValidLocalDate).sort().at(-1);
  const steps = goal.milestones.filter((m) => m.done).length;
  const how = goal.target
    ? amount(goal, goal.target)
    : `${steps} of ${goal.milestones.length} milestones`;
  return (
    <div className="entry">
      <button type="button" className="entry-name" onClick={open}>
        <strong>{goal.title}</strong>
        <small>
          {goal.state === 'Reached'
            ? `Reached ${last ? format(last, undefined, { dateStyle: 'long' }) : ''} · ${how}`
            : `Resting · ${how}`}
        </small>
      </button>
      {model.canEdit(item) && (
        <Action
          aria-label={`Pick it up again: ${goal.title}`}
          onClick={() => void model.update(item, { state: 'Active' })}
        >
          Pick it up again
        </Action>
      )}
    </div>
  );
}
function GoalSheet({ item, model, close }: { item: Row; model: Model; close: () => void }) {
  const goal = item.payload;
  const [editing, edit] = useState(false);
  const milestones = featureEnabled(model.context('goals').settings, 'milestones', true);
  return (
    <Sheet stowable title={goal.title} close={close}>
      {editing ? (
        <GoalForm model={model} item={item} done={() => edit(false)} />
      ) : (
        <>
          <Progress item={item} model={model} headed />
          {goal.body && <p className="record-text">{goal.body}</p>}
          {milestones && <Milestones item={item} model={model} />}
          <RecordFoot
            model={model}
            item={item}
            plugin="goals"
            edit={() => edit(true)}
            close={close}
          />
        </>
      )}
    </Sheet>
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
      <Action onClick={() => model.navigate('/p/goals')}>Open goals</Action>
    </div>
  );
}
const nothing = {
  Active: 'A goal can follow your habits, savings or finished tasks and keep count for you.',
  Resting: 'Goals you set down for a while wait here.',
  Reached: 'What you reach stays here to look back on.',
};
const emptyHeadings = {
  Active: 'Chart a quiet horizon.',
  Resting: 'Nothing resting right now.',
  Reached: 'Milestones reached stay here.',
};
export default function Goals() {
  const model = useGoals();
  const { active, open } = useOpenRecord(model, 'goals');
  const [adding, add] = useState(false);
  const [tab, view] = useState<Goal['state']>('Active');
  const found = active?.payload.state;
  useEffect(() => {
    if (active && found) view(found);
  }, [active?.id, model.visit]);

  useRoomVerbs(
    model.scope === 'summary_only'
      ? []
      : [
          model.canAdd && ['New goal', () => add(true)],
          ...turns(['Active', 'Resting', 'Reached'] as const, view),
        ],
  );
  if (model.scope === 'summary_only') return <Totals plugin="goals" />;
  const latest = (g: Row) => Object.keys(g.payload.activity).sort().at(-1) ?? '';
  const shown = model.items
    .filter((g) => g.payload.state === tab)
    .sort((a, b) =>
      tab === 'Active'
        ? (a.payload.due ?? '9999').localeCompare(b.payload.due ?? '9999')
        : latest(b).localeCompare(latest(a)),
    );
  return (
    <div className="page broad showcase">
      <Heading title="Goals" kicker={`${model.space.title} · ${format(model.today)}`}>
        <ModuleMenu pluginId="goals">
          <Totals plugin="goals" />
        </ModuleMenu>
        {model.canAdd && (
          <Action tone="primary" onClick={() => add(true)}>
            New goal
          </Action>
        )}
      </Heading>
      <div className="page-stock">
        <Tabs
          values={['Active', 'Resting', 'Reached'] as const}
          value={tab}
          set={(next) => {
            open(undefined);
            view(next);
          }}
        />
        {!shown.length ? (
          <Empty motif="hill">
            <h2>{emptyHeadings[tab]}</h2>
            <p>{nothing[tab]}</p>
            {tab === 'Active' && model.canAdd && (
              <Action tone="tonal" onClick={() => add(true)}>
                Set your first goal
              </Action>
            )}
          </Empty>
        ) : tab === 'Active' ? (
          <div className="goal-list">
            {shown.map((g) => (
              <GoalChapter key={g.id} item={g} model={model} current={g.id === active?.id} />
            ))}
          </div>
        ) : (
          <div className="entries goals-secondary">
            {shown.map((g) => (
              <GoalRow key={g.id} item={g} model={model} open={() => open(g.id)} />
            ))}
          </div>
        )}
        <LoadMoreBar pluginId="goals" />
      </div>
      {active && tab !== 'Active' && tab === found && (
        <GoalSheet item={active} model={model} close={() => open(undefined)} />
      )}
      {adding && (
        <Sheet stowable title="New goal" close={() => add(false)}>
          <GoalForm model={model} done={() => add(false)} />
        </Sheet>
      )}
    </div>
  );
}
