import { linksOf } from '@core/capture/handoff';
import { change, entryId } from '@core/data/documents';
import { makeItem } from '@core/data/item';
import { Tip } from '@core/guide/Tip';
import type { HandoffDraft } from '@core/plugins/types';
import { Sharing } from '@core/ui/Sharing';
import { Movable, Sort } from '@core/ui/Sort';
import { arrayMove } from '@dnd-kit/sortable';
import {
  assertLocalDate,
  type LocalDateString as Day,
  formatLocalDate as format,
} from '@shared/dates/localDate';
import { useState } from 'react';
import { Action } from '../../design-system/Primitives';
import { Sheet, Tabs } from '../../design-system/Surface';
import {
  amended,
  anchors,
  counts,
  type Entry,
  type Habit,
  modes,
  ruleOf,
  ruleWords,
  stepIds,
} from './engine';
import type { Model } from './useHabits';

const kinds = {
  Binary: 'Yes or no',
  Target: 'An amount to reach',
  Limit: 'An amount to stay under',
  Routine: 'Several steps',
} as const;
const plans = [
  ['Daily', 'On chosen days'],
  ['Weekdays', 'Monday to Friday'],
  ['Weekly quota', 'Times a week'],
  ['month', 'Times a month'],
  ['Every N days', 'Every few days'],
] as const;
const all = [0, 1, 2, 3, 4, 5, 6];
const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const whole = (value: string, low: number, high: number) =>
  Math.min(high, Math.max(low, Math.floor(Number(value)) || low));
/** The nearest number of times a week, for an app that does not know months. */
const weekly = (perMonth: number) => Math.min(7, Math.max(1, Math.round((perMonth * 7) / 30.4)));

const blank = (day: Day, draft?: HandoffDraft): Habit => {
  const links = linksOf(draft);
  return {
    title: draft?.title ?? '',
    goal: 8,
    unit: 'glasses',
    by: 1,
    anchor: 'Anytime',
    steps: [],
    area: '',
    cue: '',
    start: day,
    schedule: 'Daily',
    interval: 3,
    days: all,
    state: 'Active',
    summary: false,
    mode: 'Binary',
    ...(links.length ? { links } : {}),
  };
};
/** Leaves out what another kind of habit left behind in the form. */
function cleaned(h: Habit): Habit {
  const rest = { ...h, title: h.title.trim() };
  if (h.mode !== 'Routine') delete rest.stepIds;
  if (h.mode !== 'Target') delete rest.minGoal;
  if (!counts(h)) delete rest.by;
  if (h.schedule !== 'Weekly quota') delete rest.perMonth;
  return rest;
}

/** Without a sheet around it, because the capture sheet brings its own. */
export function Form({
  model,
  entry,
  draft,
  close,
  saved,
}: {
  model: Model;
  entry?: Entry;
  draft?: HandoffDraft;
  close: () => void;
  saved?: (h: Entry) => void;
}) {
  const { today } = model;
  const [opened] = useState(entry);
  const [h, set] = useState<Habit>(() =>
    opened ? { ...opened.payload, stepIds: stepIds(opened.payload) } : blank(today, draft),
  );
  const patch = (v: Partial<Habit>) => set((now) => ({ ...now, ...v }));
  const [cap, limit] = useState(opened?.cap ?? 'full_edit');
  const [circle, select] = useState('');
  const [step, write] = useState('');
  const choices = model.members.filter(
    (m) => m.role !== 'viewer' && ['contribute', 'full_edit'].includes(m.scopes.habits ?? ''),
  );
  const ids = stepIds(h);
  const steps = (rows: [id: string, name: string][]) =>
    patch({ stepIds: rows.map(([id]) => id), steps: rows.map(([, name]) => name) });
  const named = ids.map((id, i) => [id, h.steps[i] ?? ''] as [string, string]);
  const canSave =
    !!h.title.trim() &&
    h.days.length > 0 &&
    (h.mode !== 'Routine' || (h.steps.length > 0 && h.steps.every((s) => s.trim())));
  const plan = h.schedule === 'Weekly quota' && h.perMonth ? 'month' : h.schedule;
  const changed =
    opened &&
    opened.payload.start < today &&
    JSON.stringify(ruleOf(opened.payload)) !== JSON.stringify(ruleOf(cleaned(h)));

  function schedule(value: string) {
    if (value === 'month') patch({ schedule: 'Weekly quota', perMonth: 4, interval: 1, days: all });
    else
      patch({
        schedule: value as Habit['schedule'],
        perMonth: undefined,
        interval: 3,
        days: value === 'Weekdays' ? [0, 1, 2, 3, 4] : all,
      });
  }
  function save() {
    const next = cleaned(h);
    if (circle) {
      // A shared copy carries the definition only. Existing personal logs stay under the author.
      const { links: _, ...shared } = next;
      const copy = makeItem(model.uid, { ...shared, summary: false }, true);
      model.repo.post([change(`circles/${circle}/modules/habits/items`, copy)]);
      model.select(`circles/${circle}`);
      close();
      return;
    }
    const row = opened
      ? { ...opened, payload: amended(opened.payload, next, today), cap }
      : makeItem(model.uid, next, !!model.space.circle);
    if (!(opened ? model.edit(opened, row) : model.save(row))) return;
    close();
    saved?.(row);
  }
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (canSave) save();
      }}
    >
      <Tip about="habits.kinds" name="kinds of habits">
        <span className="eyebrow">{model.space.title}</span>
      </Tip>
      <label className="field">
        Habit name
        <input
          value={h.title}
          maxLength={90}
          placeholder="Read a chapter"
          onChange={(e) => patch({ title: e.target.value })}
        />
      </label>
      {!opened && (
        <>
          <Tabs
            values={modes.map((m) => kinds[m])}
            value={kinds[h.mode]}
            set={(kind) => patch({ mode: modes.find((m) => kinds[m] === kind) ?? 'Binary' })}
          />
          {h.mode === 'Limit' && (
            <p className="quiet">Each tap adds to it. The day is kept while it stays under.</p>
          )}
        </>
      )}
      {counts(h) && (
        <div className="split">
          <label className="field">
            {h.mode === 'Limit' ? 'At most' : 'Goal for a day'}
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
            <input
              value={h.unit}
              maxLength={24}
              onChange={(e) => patch({ unit: e.target.value })}
            />
          </label>
          <label className="field">
            One tap adds
            <input
              type="number"
              min={1}
              step={1}
              placeholder={h.mode === 'Limit' ? '1' : 'All of it'}
              value={h.by ?? ''}
              onChange={(e) =>
                patch({ by: e.target.value ? whole(e.target.value, 1, 100_000) : undefined })
              }
            />
          </label>
          {h.mode === 'Target' && model.on('lowBattery') && (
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
        <section aria-label="Steps" className="stack">
          <Sort ids={ids} drop={(i, j) => steps(arrayMove(named, i, j))}>
            {named.map(([id, name], i) => (
              <Movable key={id} id={id} label={name} className="line one-row">
                <input
                  className="input grow"
                  aria-label={`Step ${i + 1}`}
                  maxLength={90}
                  value={name}
                  onChange={(e) =>
                    steps(named.map((s) => (s[0] === id ? [id, e.target.value] : s)))
                  }
                />
                <Action
                  tone="ghost"
                  aria-label={`Remove ${name}`}
                  onClick={() => steps(named.filter((s) => s[0] !== id))}
                >
                  Remove
                </Action>
              </Movable>
            ))}
          </Sort>
          <div className="line one-row">
            <input
              className="input grow"
              aria-label="Routine step"
              placeholder="Another step"
              maxLength={90}
              value={step}
              onChange={(e) => write(e.target.value)}
              onKeyDown={(e) => {
                // Enter adds the step. The habit itself is not finished yet.
                if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
                e.preventDefault();
                if (!step.trim()) return;
                steps([...named, [entryId(), step.trim()]]);
                write('');
              }}
            />
            <Action
              disabled={!step.trim()}
              onClick={() => {
                steps([...named, [entryId(), step.trim()]]);
                write('');
              }}
            >
              Add step
            </Action>
          </div>
        </section>
      )}
      <div className="split">
        <label className="field">
          Schedule
          <select value={plan} onChange={(e) => schedule(e.target.value)}>
            {plans.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {plan === 'month' && (
          <label className="field">
            Times a month
            <input
              type="number"
              min={1}
              max={31}
              value={h.perMonth ?? 4}
              onChange={(e) => {
                const perMonth = whole(e.target.value, 1, 31);
                patch({ perMonth, interval: weekly(perMonth) });
              }}
            />
          </label>
        )}
        {(plan === 'Weekly quota' || plan === 'Every N days') && (
          <label className="field">
            {plan === 'Weekly quota' ? 'Times a week' : 'Days from one to the next'}
            <input
              type="number"
              min={1}
              max={plan === 'Weekly quota' ? 7 : 365}
              value={h.interval}
              onChange={(e) =>
                patch({
                  interval: whole(e.target.value, 1, plan === 'Weekly quota' ? 7 : 365),
                })
              }
            />
          </label>
        )}
      </div>
      {plan !== 'Weekdays' && (
        <fieldset className="habit-days">
          <legend>Days it may fall on</legend>
          {weekdays.map((label, i) => (
            <Action
              key={label}
              aria-pressed={h.days.includes(i)}
              onClick={() =>
                patch({
                  days: h.days.includes(i)
                    ? h.days.filter((d) => d !== i)
                    : [...h.days, i].sort((a, b) => a - b),
                })
              }
            >
              <span aria-hidden="true">{label.slice(0, 2)}</span>
              <span className="sr-only">{label}</span>
            </Action>
          ))}
        </fieldset>
      )}
      <p className="quiet" aria-live="polite">
        {h.days.length ? `${ruleWords(cleaned(h))}.` : 'Choose at least one day.'}
        {changed &&
          ` This counts from today. Days before ${format(today, undefined, { day: 'numeric', month: 'long' })} keep the rule they had.`}
      </p>
      <div className="split">
        <label className="field">
          Time of day
          <select value={h.anchor} onChange={(e) => patch({ anchor: e.target.value })}>
            {anchors.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        {model.on('cues') && (
          <label className="field">
            After…
            <input
              value={h.cue}
              maxLength={120}
              placeholder="my morning coffee"
              onChange={(e) => patch({ cue: e.target.value })}
            />
          </label>
        )}
        <label className="field">
          Life area
          <select
            value={h.areaId ?? ''}
            onChange={(e) => {
              const area = model.areas.find((a) => a.id === e.target.value);
              patch({ areaId: area?.id, area: area?.label ?? '' });
            }}
          >
            <option value="">{(!h.areaId && h.area) || 'Not set'}</option>
            {model.areas.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Start date
          <input
            type="date"
            value={h.start}
            max={opened && opened.payload.start > today ? opened.payload.start : today}
            onChange={(e) => {
              if (e.target.value) patch({ start: assertLocalDate(e.target.value) });
            }}
          />
        </label>
      </div>
      {model.mine ? (
        <label className="field">
          Who can see it
          <select
            value={circle || (h.summary ? 'summary_only' : 'private')}
            onChange={(e) => {
              const v = e.target.value;
              select(v === 'private' || v === 'summary_only' ? '' : v);
              patch({ summary: v === 'summary_only' });
            }}
          >
            <option value="private">Only you</option>
            <option value="summary_only">Count it in the totals you share</option>
            {choices.map((m) => (
              <option key={m.circle} value={m.circle}>
                A habit of its own in {m.name}
              </option>
            ))}
          </select>
          {circle
            ? 'Only the habit is copied. What you noted before stays here.'
            : 'Totals say how many were kept on a day. They hold no name and no note.'}
        </label>
      ) : (
        <p className="scope">A habit of this circle. Everyone notes their own days.</p>
      )}
      {opened && model.space.circle && model.space.role === 'owner' && (
        <Sharing item={{ ...opened, cap }} edit={(next) => limit(next.cap)} />
      )}
      <div className="sheet-actions">
        <Action tone="primary" type="submit" disabled={!canSave}>
          {circle ? 'Create circle habit' : 'Save habit'}
        </Action>
      </div>
    </form>
  );
}

export function Editor(props: Parameters<typeof Form>[0]) {
  return (
    <Sheet stowable title={props.entry ? 'Edit habit' : 'New habit'} close={props.close}>
      <Form {...props} />
    </Sheet>
  );
}
