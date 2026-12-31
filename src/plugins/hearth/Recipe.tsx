import { useShellStore } from '@core/state/shellStore';
import { formatLocalDate as format } from '@shared/dates/localDate';
import { ChevronLeft, ChevronRight, Minus, Plus, Timer as TimerIcon, X } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Action } from '../../design-system/Primitives';
import {
  aisleFor,
  dateWords,
  goodKey,
  goodsName,
  goodsText,
  type Planned,
  partsOf,
  type Row,
  type Step,
  scaled,
} from './engine';
import { clock, type Meals, type Model, type Timers, useAwake } from './model';
import { Whole } from './Whole';

/** The number of people, one step at a time. Amounts follow at once. */
function Servings({ eat, set }: { eat: number; set: (n: number) => void }) {
  return (
    <fieldset className="line one-row" aria-label="How many eat">
      <Action tone="ghost" aria-label="One less" disabled={eat <= 1} onClick={() => set(eat - 1)}>
        <Minus size={16} aria-hidden="true" />
      </Action>
      <span className="amount" aria-live="polite">
        For {eat}
      </span>
      <Action tone="ghost" aria-label="One more" disabled={eat >= 200} onClick={() => set(eat + 1)}>
        <Plus size={16} aria-hidden="true" />
      </Action>
    </fieldset>
  );
}
function Ingredients({ item, eat }: { item: Row; eat: number }) {
  const { servings } = item.payload;
  const parts = partsOf(item.payload);
  if (!parts.length) return <p className="quiet">No ingredients are written down yet.</p>;
  return (
    <ul className="ingredients">
      {parts.map((p) => (
        <li key={p.id} dir="auto">
          {goodsText(p.name, scaled(p, eat, servings ?? eat))}
        </li>
      ))}
    </ul>
  );
}
/** A recipe as it is read. `foot` holds what every record ends with. */
export function RecipeView({
  model,
  meals,
  item,
  cook,
  plan,
  children,
}: {
  model: Model;
  meals: Meals;
  item: Row;
  cook?: (eat: number) => void;
  plan?: () => void;
  children: ReactNode;
}) {
  const p = item.payload;
  const [eat, set] = useState(p.servings ?? 1);
  const steps = p.steps ?? [];
  const made = meals.meals.filter((m) => m.recipe === item.id && m.state === 'cooked').reverse();
  const parts = partsOf(p);
  function shop() {
    const listed = new Set(model.toBuy.map((r) => goodKey(r.payload.title)));
    const news = parts.filter((part) => !listed.has(goodKey(goodsName(part))));
    for (const part of news) {
      const title = goodsName(part);
      const { qty, unit } = scaled(part, eat, p.servings ?? eat);
      void model.add({
        kind: 'grocery',
        title,
        qty,
        unit,
        aisle: part.aisle ?? aisleFor(title, model.every),
        checked: false,
        body: `For ${p.title}`,
      });
    }
    useShellStore.getState().pushToast({
      message: news.length
        ? `${news.length} of ${parts.length} ingredients added to the list${news.length < parts.length ? '. The others were on it already' : ''}`
        : 'Every ingredient is on the list already.',
    });
  }
  return (
    <>
      <p className="quiet">
        {[
          p.mins && `${p.mins} min`,
          p.servings && `serves ${p.servings}`,
          p.dayOfWeek && p.dayOfWeek !== 'Unplanned' && `usually on ${p.dayOfWeek}`,
          ...p.tags.map((t) => `#${t}`),
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      <div className="line">
        {cook && (
          <Action tone="primary" onClick={() => cook(eat)}>
            Cook
          </Action>
        )}
        {plan && <Action onClick={plan}>Plan it</Action>}
        {model.canAdd && model.on('groceries') && parts.length > 0 && (
          <Action onClick={shop}>Add ingredients to the list</Action>
        )}
      </div>
      <section className="record-block" aria-label="Ingredients">
        <div className="line">
          <h3 className="eyebrow grow">Ingredients</h3>
          {!!p.servings && parts.length > 0 && <Servings eat={eat} set={set} />}
        </div>
        <Ingredients item={item} eat={eat} />
      </section>
      {steps.length > 0 && (
        <section className="record-block" aria-label="Steps">
          <h3 className="eyebrow">Steps</h3>
          <ol className="steps">
            {steps.map((s) => (
              <li key={s.id} dir="auto">
                {s.text}
              </li>
            ))}
          </ol>
        </section>
      )}
      {p.body && (
        <p className="record-text" dir="auto">
          {p.body}
        </p>
      )}
      <Outside url={p.url} />
      {made.length > 0 && (
        <section className="record-block" aria-label="When it was made">
          <h3 className="eyebrow">Made {made.length === 1 ? 'once' : `${made.length} times`}</h3>
          <p>
            {made
              .slice(0, 8)
              .map((m) =>
                format(m.day, undefined, { day: 'numeric', month: 'short', year: 'numeric' }),
              )
              .join(' · ')}
          </p>
        </section>
      )}
      {children}
    </>
  );
}
/** Only web addresses open. Anything else that was typed here is shown as words. */
export function Outside({ url }: { url?: string }) {
  if (!url) return null;
  if (!/^https?:\/\//i.test(url)) return <p className="quiet">{url}</p>;
  let name = url;
  try {
    name = new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return <p className="quiet">{url}</p>;
  }
  return (
    <a
      className="outlink start"
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      referrerPolicy="no-referrer"
    >
      Open {name}
    </a>
  );
}

export function TimerBar({ timers }: { timers: Timers }) {
  if (!timers.timers.length) return null;
  return (
    <ul className="timers" aria-label="Timers">
      {timers.timers.map((t) => (
        <li key={t.id} data-rung={t.rung} role={t.rung ? 'alert' : undefined}>
          <TimerIcon size={18} aria-hidden="true" />
          <span className="grow" dir="auto">
            {t.label}
          </span>
          <strong className="amount">{t.rung ? 'Time is up' : clock(timers.left(t))}</strong>
          <Action tone="ghost" onClick={() => timers.more(t.id, 1)}>
            +1 min
          </Action>
          <Action tone="ghost" aria-label={`Stop ${t.label}`} onClick={() => timers.stop(t.id)}>
            <X size={16} aria-hidden="true" />
          </Action>
        </li>
      ))}
    </ul>
  );
}
/** One step at a time, readable from a metre away. Arrow keys turn the pages. */
export function Cook({
  item,
  eat: start,
  timers,
  done,
  close,
}: {
  item: Row;
  eat: number;
  timers: Timers;
  /** Missing when this person may not write in the log. */
  done?: (eat: number) => void;
  close: () => void;
}) {
  const p = item.payload;
  const awake = useAwake();
  const [at, go] = useState(-1);
  const [eat, set] = useState(start);
  const steps: Step[] = p.steps?.length
    ? p.steps
    : p.body.trim()
      ? [{ id: 'note', text: p.body }]
      : [];
  const step = steps[at];
  const last = steps.length - 1;
  const turn = (by: number) => go((now) => Math.max(-1, Math.min(last, now + by)));
  const timer = step?.mins
    ? timers.timers.find((t) => t.id === `${item.id} ${step.id}`)
    : undefined;
  return (
    <Whole
      title={p.title}
      note={[
        step ? `Step ${at + 1} of ${steps.length}` : 'Before you begin',
        awake && 'The screen stays on',
      ]
        .filter(Boolean)
        .join(' · ')}
      close={close}
      keys={(e) => {
        const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
        if (!by) return;
        e.preventDefault();
        turn(by);
      }}
    >
      <div className="cook" aria-live="polite">
        {steps.length > 1 && (
          <div className="cook-progress" aria-hidden="true">
            {steps.map((s, i) => (
              <i key={s.id} data-done={i < at} data-now={i === at} />
            ))}
          </div>
        )}
        {step ? (
          <p className="cook-step" dir="auto">
            {step.text}
          </p>
        ) : (
          <section aria-label="Ingredients">
            <div className="line">
              <h3 className="eyebrow grow">Put ready</h3>
              {!!p.servings && <Servings eat={eat} set={set} />}
            </div>
            <Ingredients item={item} eat={eat} />
          </section>
        )}
        {step?.mins && !timer && (
          <Action
            tone="tonal"
            onClick={() =>
              timers.start(`${item.id} ${step.id}`, `${p.title}, step ${at + 1}`, step.mins ?? 1)
            }
          >
            <TimerIcon size={18} aria-hidden="true" />
            Start {step.mins} min
          </Action>
        )}
      </div>
      <footer className="cook-foot">
        <TimerBar timers={timers} />
        <div className="line one-row">
          <Action disabled={at < 0} onClick={() => turn(-1)}>
            <ChevronLeft size={20} aria-hidden="true" />
            Back
          </Action>
          <span className="grow" />
          {at < last ? (
            <Action tone="primary" onClick={() => turn(1)}>
              {at < 0 ? 'Begin' : 'Next'}
              <ChevronRight size={20} aria-hidden="true" />
            </Action>
          ) : done ? (
            <Action
              tone="primary"
              onClick={() => {
                done(eat);
                close();
              }}
            >
              It is cooked
            </Action>
          ) : (
            <Action onClick={close}>Close</Action>
          )}
        </div>
      </footer>
    </Whole>
  );
}
export const lastMade = (days: readonly Planned['day'][] | undefined) => {
  const day = days?.at(-1);
  return day ? `last made ${dateWords(day)}` : 'not made yet';
};
