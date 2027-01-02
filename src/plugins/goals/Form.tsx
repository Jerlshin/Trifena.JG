import { linksOf } from '@core/capture/handoff';
import { makeItem } from '@core/data/items';
import { Tip } from '@core/guide/Tip';
import type { GoalMetricOption, HandoffDraft } from '@core/plugins/types';
import { resolveLifeAreas } from '@core/taxonomy/areas';
import { TagInput } from '@core/ui/TagInput';
import {
  type LocalDateString as Day,
  formatLocalDate as format,
  isValidLocalDate,
} from '@shared/dates/localDate';
import { ISO_4217_CURRENCIES } from '@shared/money/minorUnits';
import { useEffect, useState } from 'react';
import { Action } from '../../design-system/Primitives';
import { Tabs } from '../../design-system/Surface';
import {
  aimed,
  aimOf,
  amount,
  atScale,
  currencyOf,
  type Direction,
  fromOf,
  type Goal,
  type Horizon,
  horizonFor,
  isCounted,
  isKept,
  type Metric,
  quarterEnd,
  readNumber,
  rescaled,
  reviewed,
  type Scale,
  scaleOf,
  toText,
  yearEnd,
} from './engine';
import { Links } from './Links';
import type { Row } from './reading';
import type { Model } from './useGoals';

interface Choice extends GoalMetricOption {
  plugin: string;
  name: string;
}
const keyOf = (m: { plugin: string; id: string } | null | undefined) =>
  m ? `${m.plugin} ${m.id}` : '';
/** What the modules of this space can count. Undefined until all of them have answered. */
function useChoices(model: Model) {
  const [choices, set] = useState<Choice[]>();
  const { configs, registry, context, allReady } = model;
  const on = configs.filter((c) => c.enabled && c.pluginId !== 'goals').map((c) => c.pluginId);
  const key = `${model.space.root} ${allReady} ${on.join()}`;
  // Asks once per space, not on every render.
  useEffect(() => {
    if (!allReady) return;
    let live = true;
    void Promise.all(
      on.map(async (id) => {
        const plugin = registry.getById(id);
        const options = await plugin?.goalMetricProvider?.listMetrics(context(id)).catch(() => []);
        const name = plugin?.displayName ?? id;
        return (options ?? []).map((o): Choice => ({ ...o, plugin: id, name }));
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
/** Where the chosen measure stands today, so nobody has to look it up elsewhere. */
function useNow(model: Model, metric: Metric | null, start: Day | undefined) {
  const [found, set] = useState<{ of: string; value: number }>();
  const of = metric && start ? `${keyOf(metric)} ${start}` : '';
  const { c, today } = model;
  useEffect(() => {
    if (!metric || !start || !of) return;
    let live = true;
    void c
      .measure?.(metric.plugin, metric.id)
      .then((m) => m?.read({ startDate: start, endDate: today }))
      .then(
        (reading) => {
          if (live && reading) set({ of, value: Math.round(reading.value) });
        },
        () => {},
      );
    return () => {
      live = false;
    };
  }, [of]);
  return found?.of === of ? found.value : undefined;
}

const measures = ['A module', 'A number', 'Milestones'] as const;
const ways: Record<Direction, string> = { up: 'Reach', down: 'Come down', keep: 'Keep up' };
const wayNames = Object.values(ways);
const rhythms = {
  Monthly: 'Once a month',
  Quarterly: 'Every three months',
  None: 'Never',
} as const;
const horizons: Horizon[] = ['Quarter', 'Year', 'Life'];
const blank: Goal = {
  title: '',
  body: '',
  tags: [],
  links: [],
  activity: {},
  start: '2026-01-01',
  due: null,
  target: 0,
  unit: '',
  currency: '',
  metric: null,
  progress: { value: 0, asOf: '' },
  milestones: [],
  state: 'Active',
};

/**
 * One form for a new goal and an old one. Nothing is changed that was not touched: a measure that is
 * not offered any more stays with its last number, and a change of what is counted asks first.
 */
export function GoalForm({
  model,
  item,
  now,
  draft,
  title: suggested = '',
  done,
}: {
  model: Model;
  item?: Row;
  /** Where the goal stands on the page. */
  now?: number;
  draft?: HandoffDraft;
  title?: string;
  done: (id: string) => void;
}) {
  const [opened] = useState(item);
  const old = opened?.payload;
  const g = old ?? blank;
  const { today, parts, profile } = model;
  const choices = useChoices(model);
  const [title, name] = useState(old?.title ?? draft?.title ?? suggested);
  const [body, why] = useState(old?.body ?? draft?.body ?? '');
  const [links, relate] = useState(old?.links ?? linksOf(draft));
  const drafted = draft?.minorUnits !== undefined && draft.currency ? draft : undefined;
  const [measure, by] = useState<(typeof measures)[number]>(() => {
    if (drafted) return 'A number';
    if (!old) return 'A module';
    return old.metric ? 'A module' : isCounted(old) ? 'A number' : 'Milestones';
  });
  const [way, turn] = useState<Direction>(g.direction ?? 'up');
  const [linked, link] = useState(keyOf(g.metric));
  const counted = !!old && isCounted(old);
  const was = { currency: currencyOf(g), scale: scaleOf(g) };
  const [money, pay] = useState(old ? (old.metric ? '' : was.currency) : (drafted?.currency ?? ''));
  const [unit, call] = useState(g.unit);
  const [aimText, aim] = useState(
    counted
      ? toText(aimOf(g), was.currency, was.scale)
      : drafted
        ? toText(drafted.minorUnits ?? 0, drafted.currency ?? '', 0)
        : '',
  );
  const [fromText, begin] = useState<string | undefined>(
    g.from === undefined ? undefined : toText(g.from, was.currency, was.scale),
  );
  const usualStep = g.step ? toText(g.step, was.currency, was.scale) : '';
  const [stepTyped, press] = useState(usualStep);
  const [nowText, stand] = useState('');
  const [start, from] = useState<string>(old?.start ?? today);
  const year = yearEnd(today);
  const quarter = quarterEnd(today);
  const [due, until] = useState<string>(() => {
    if (old) return old.due ?? '';
    if (draft?.day && isValidLocalDate(draft.day) && draft.day > today) return draft.day;
    return year > today ? year : '';
  });
  const [horizon, sort] = useState<Horizon | '' | undefined>(old ? (old.horizon ?? '') : undefined);
  const [area, place] = useState(g.areaId ?? '');
  const [tags, tag] = useState<string[]>(old?.tags ?? draft?.tags ?? []);
  const [review, look] = useState(g.review ?? 'Monthly');

  const choice = choices?.find((c) => keyOf(c) === linked);
  // Still the measure from before, although its module does not offer it now.
  const missing = !!choices && !choice && !!linked && linked === keyOf(g.metric);
  const follows = measure === 'A module';
  const byNumber = measure !== 'Milestones';
  const currency = follows ? (choice ? (choice.currency ?? '') : was.currency) : money;
  const metric: Metric | null = !follows
    ? null
    : choice
      ? { plugin: choice.plugin, id: choice.id, label: choice.label }
      : linked === keyOf(g.metric)
        ? g.metric
        : null;
  const startDay = isValidLocalDate(start) ? start : undefined;
  const reads = useNow(model, follows && choice ? metric : null, startDay);
  const read = (text: string) => readNumber(text, currency);
  const typedAim = read(aimText);
  const floor = follows ? (choice?.scale ?? (choice ? 0 : was.scale)) : counted ? was.scale : 0;
  const readsText = reads === undefined ? undefined : toText(reads, currency, floor);
  const beginText = fromText ?? (way === 'down' && follows ? (readsText ?? '') : '');
  const typedFrom = beginText.trim() ? read(beginText) : { value: 0, scale: 0 as Scale };
  // Fifty euros a press are not fifty nights. With another unit the step begins anew.
  const stepText = currency !== was.currency && stepTyped === usualStep ? '' : stepTyped;
  const typedStep = stepText.trim() ? read(stepText) : null;
  const scale = (
    currency
      ? 0
      : Math.max(
          floor,
          ...(follows ? [] : [typedAim, typedFrom, typedStep].map((t) => t?.scale ?? 0)),
        )
  ) as Scale;
  const inside = (t: ReturnType<typeof readNumber>) =>
    t && t.scale <= scale ? atScale(t, scale) : null;
  const aimNumber = inside(typedAim);
  const fromNumber = inside(typedFrom);
  const namedUnit = follows ? (choice ? choice.unit : g.unit) : money ? '' : unit.trim();

  // Fifty tasks are not fifty euros. What was noted in another unit cannot be counted on.
  const keeps = byNumber && way === 'keep';
  const other =
    counted &&
    byNumber &&
    (currency !== was.currency ||
      keeps !== isKept(g) ||
      (keyOf(metric) !== keyOf(g.metric) && !!metric && namedUnit !== g.unit));
  const noted = other && (!!g.progress.asOf || Object.keys(g.activity).length > 0);
  const asks = noted && !follows && !keeps;
  const typedNow = asks ? inside(read(nowText)) : undefined;

  const numbers =
    !byNumber ||
    (aimNumber !== null &&
      fromNumber !== null &&
      (keeps
        ? aimNumber > 0
        : way === 'down'
          ? !!beginText.trim() && aimNumber < fromNumber
          : aimNumber > fromNumber));
  const dates = !!startDay && (!due || (isValidLocalDate(due) && due > start));
  const valid =
    !!title.trim() &&
    dates &&
    numbers &&
    (!follows || !!metric) &&
    typedNow !== null &&
    (!stepText.trim() || inside(typedStep) !== null);
  const dueDay = isValidLocalDate(due) ? due : null;
  const sorted = horizon ?? (dates ? horizonFor(dueDay, today) : '');

  function fill(): Goal | undefined {
    if (!valid || !startDay) return undefined;
    const shape = aimed({
      direction: byNumber ? way : undefined,
      aim: aimNumber ?? 0,
      from: fromNumber ?? 0,
      scale,
      currency,
      linked: !!metric,
    });
    const base = old && counted && !other ? rescaled(old, Math.max(was.scale, scale) as Scale) : g;
    const { progress } = base;
    const begins = keeps ? 0 : (fromNumber ?? 0);
    const kept: Goal['progress'] =
      asks || !old || !counted || (noted && keeps && !follows)
        ? {
            value: asks ? (typedNow ?? 0) : begins,
            asOf: asks ? new Date().toISOString() : '',
            ...(follows ? {} : { base: asks ? (typedNow ?? 0) : begins }),
          }
        : other
          ? { value: 0, asOf: '' }
          : // A new beginning moves the total with it, as long as nothing else set it.
            progress.base !== undefined && progress.base === fromOf(base) && !metric
            ? { ...progress, base: begins, value: progress.value + begins - progress.base }
            : // A number that moved by itself goes on by hand from where the page showed it.
              old.metric && !metric && now !== undefined
              ? {
                  value: atScale({ value: now, scale: was.scale }, scaleOf(base)),
                  asOf: new Date().toISOString(),
                }
              : progress;
    return {
      ...base,
      ...shape,
      // Said once, so nobody is asked again whether it was meant to come down.
      ...(old && way === 'up' && byNumber && old.direction ? { direction: 'up' as const } : {}),
      title: title.trim(),
      body,
      links,
      start: startDay,
      due: dueDay,
      unit: byNumber ? namedUnit : old && !counted ? g.unit : '',
      metric,
      progress: kept,
      tags,
      areaId: area || undefined,
      ...(parts.horizons || old?.horizon ? { horizon: sorted || undefined } : {}),
      step: !follows && byNumber && typedStep ? (inside(typedStep) ?? undefined) : undefined,
      ...(noted ? { epoch: Math.floor(Date.now() / 1000) } : {}),
      ...(parts.reviews && (!old || review !== (g.review ?? 'Monthly'))
        ? { review, nextReview: reviewed({ ...g, review }, today) }
        : {}),
    };
  }
  function submit() {
    const next = fill();
    if (!next) return;
    if (!opened || !old) {
      const made = makeItem<Goal>(model.uid, next, !model.mine);
      if (model.save(made)) done(made.id);
      return;
    }
    if (!model.edit(opened, { ...opened, payload: next })) return;
    done(opened.id);
  }
  const chips = [
    ...(quarter === year ? [] : [['This quarter', quarter] as const]),
    ['This year', year] as const,
    ['Open-ended', ''] as const,
  ];
  const sample = { ...blank, unit: namedUnit, scale, money: currency };
  const problem = !byNumber
    ? undefined
    : aimText.trim() && aimNumber === null
      ? typedAim
        ? 'This measure counts with fewer decimals.'
        : 'This is not a number. At most two decimals work here.'
      : aimNumber !== null && fromNumber !== null && !keeps && beginText.trim() && !numbers
        ? way === 'down'
          ? 'To come down, the target has to lie below the start.'
          : 'To reach it, the target has to lie above the start.'
        : undefined;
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
        <Tip about="goals.measure" name="how a goal is measured">
          <Tabs
            values={measures.filter((m) => m !== 'Milestones' || parts.milestones || m === measure)}
            value={measure}
            set={by}
          />
        </Tip>
      </fieldset>
      {byNumber && (
        <fieldset className="choices">
          <legend>Which way</legend>
          <Tabs
            values={wayNames}
            value={ways[way]}
            set={(chosen) =>
              turn((Object.keys(ways) as Direction[]).find((w) => ways[w] === chosen) ?? 'up')
            }
          />
        </fieldset>
      )}
      {follows &&
        (choices === undefined ? (
          <p className="quiet">Looking at what your modules can count…</p>
        ) : choices.length || missing ? (
          <label className="field">
            Follows
            <select required value={linked} onChange={(e) => link(e.target.value)}>
              {!linked && <option value="">Choose what it follows</option>}
              {missing && g.metric && (
                <option value={linked}>{g.metric.label} (not offered now)</option>
              )}
              {[...new Set(choices.map((c) => c.name))].map((group) => (
                <optgroup key={group} label={group}>
                  {choices
                    .filter((c) => c.name === group)
                    .map((c) => (
                      <option key={keyOf(c)} value={keyOf(c)}>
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
      {follows && missing && (
        <p className="quiet">
          Its module does not offer this now. The goal keeps its last number until you choose
          another one here.
        </p>
      )}
      {byNumber && !follows && (
        <div className="controls">
          <label className="field">
            Counted in
            <select value={money} onChange={(e) => pay(e.target.value)}>
              <option value="">A unit of its own</option>
              {[
                ...new Set([
                  profile.displayCurrency,
                  ...(money ? [money] : []),
                  ...Object.keys(ISO_4217_CURRENCIES),
                ]),
              ].map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
          </label>
          {!money && (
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
      {byNumber && (
        <div className="controls">
          {!keeps && (
            <label className="field">
              Starting at
              <input
                inputMode="decimal"
                placeholder="0"
                required={way === 'down'}
                value={beginText}
                onChange={(e) => begin(e.target.value)}
              />
            </label>
          )}
          <label className="field">
            {keeps ? 'Every week' : 'Target'}
            {currency || namedUnit ? ` in ${currency || namedUnit}` : ''}
            <input
              inputMode="decimal"
              value={aimText}
              aria-invalid={!!problem}
              onChange={(e) => aim(e.target.value)}
            />
          </label>
        </div>
      )}
      {problem && <p role="alert">{problem}</p>}
      {follows && reads !== undefined && startDay && (
        <p className="quiet">
          {`${amount(sample, reads)} since ${format(startDay, undefined, { day: 'numeric', month: 'short', year: 'numeric' })}.`}
          {choice?.usual !== undefined && ` ${amount(sample, choice.usual)} in a usual week.`}
        </p>
      )}
      {noted && (
        <fieldset className="leaf plain">
          <legend className="eyebrow">It counts something else from here on</legend>
          <p>
            Until now it counted{' '}
            {isKept(g) ? 'week by week' : `in ${was.currency || g.unit || 'numbers'}`}, and stood at{' '}
            {amount(g, now ?? g.progress.value)}. These numbers stay in the history and are not
            added to the new ones.
          </p>
          {asks && (
            <label className="field">
              Where it stands now{currency || namedUnit ? `, in ${currency || namedUnit}` : ''}
              <input
                required
                inputMode="decimal"
                value={nowText}
                onChange={(e) => stand(e.target.value)}
              />
            </label>
          )}
        </fieldset>
      )}
      <div className="chips">
        {chips.map(([label, value]) => (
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
          <input type="date" required value={start} onChange={(e) => from(e.target.value)} />
        </label>
        <label className="field">
          By
          <input type="date" value={due} onChange={(e) => until(e.target.value)} />
        </label>
      </div>
      {!!due && due <= start && <p role="alert">The end has to come after the beginning.</p>}
      <label className="field">
        Why it matters
        <textarea maxLength={4000} value={body} onChange={(e) => why(e.target.value)} />
      </label>
      <details className="disclosure" open={!!(tags.length || area || links.length) || undefined}>
        <summary>Tags, links, reviews and more</summary>
        <TagInput value={tags} onChange={tag} />
        <Links model={model} value={links} set={relate} />
        <div className="controls">
          {parts.horizons && (
            <label className="field">
              Horizon
              <select value={sorted} onChange={(e) => sort(e.target.value as Horizon | '')}>
                <option value="">Not sorted</option>
                {horizons.map((h) => (
                  <option key={h}>{h}</option>
                ))}
              </select>
            </label>
          )}
          {parts.reviews && (
            <label className="field">
              Look at it again
              <select value={review} onChange={(e) => look(e.target.value as typeof review)}>
                {Object.entries(rhythms).map(([value, words]) => (
                  <option key={value} value={value}>
                    {words}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="field">
            Life area
            <select value={area} onChange={(e) => place(e.target.value)}>
              <option value="">None</option>
              {resolveLifeAreas(model.c.lifeAreas).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                </option>
              ))}
            </select>
          </label>
          {byNumber && !follows && !keeps && (
            <label className="field">
              Usual step
              <input
                inputMode="decimal"
                placeholder={money ? '' : '1'}
                value={stepText}
                onChange={(e) => press(e.target.value)}
              />
            </label>
          )}
        </div>
      </details>
      <div className="sheet-actions">
        <Action type="submit" tone="primary" disabled={!valid}>
          {item ? 'Save changes' : 'Set this goal'}
        </Action>
      </div>
    </form>
  );
}
