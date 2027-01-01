import { useShellStore } from '@core/state/shellStore';
import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  diffDaysLocalDate as diff,
  formatLocalDate as format,
} from '@shared/dates/localDate';
import { ChevronLeft, ChevronRight, Flame } from 'lucide-react';
import { type DragEvent, type KeyboardEvent, useMemo, useState } from 'react';
import { Heat } from '../../design-system/Heat';
import { type Place, WeekPlaces } from '../../design-system/Month';
import { Action, Skeleton } from '../../design-system/Primitives';
import { Empty, Sheet } from '../../design-system/Surface';
import {
  byRest,
  cookedOf,
  type Fill,
  fillOf,
  goodKey,
  goodsText,
  isHome,
  type Line,
  type Meal,
  type Planned,
  type Row,
  SLOTS,
  type Slot,
  slotNames,
  suggestions,
  weekDays,
} from './engine';
import type { Meals, Model } from './model';
import { lastMade } from './Recipe';

export interface Seat {
  day: Day;
  slot: Slot;
}
const words = { planned: '', cooked: 'Cooked', out: 'Eating out', left: 'Leftovers' } as const;
const kindOf = { planned: 'solid', cooked: 'solid', out: 'outline', left: 'hatched' } as const;
const count = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
const nameOf = (day: Day) => format(day, undefined, { weekday: 'long' });

/** What stands on the table today, and what is still missing for it. */
export function Tonight({
  model,
  meals,
  open,
  seat,
  cook,
}: {
  model: Model;
  meals: Meals;
  open: (id: string) => void;
  seat: (seat: Seat) => void;
  cook?: (item: Row, meal: Planned) => void;
}) {
  const { today, recipes, toBuy } = model;
  const [meal] = meals.on(today, 'dinner');
  if (!meals.ready || !meals.open) return null;
  const idea = suggestions([today], meals.meals, recipes, today).get(today);
  const recipe = recipes.find((r) => r.id === meal?.recipe);
  const missing = toBuy.filter((r) =>
    r.payload.from?.some((s) => s.meal.slice(0, 10) === today),
  ).length;
  return (
    <section className="hearth-tonight" aria-label="Tonight">
      <div className="grow">
        <p className="eyebrow">Tonight</p>
        {recipe ? (
          <button type="button" className="lead" dir="auto" onClick={() => open(recipe.id)}>
            {recipe.payload.title}
          </button>
        ) : (
          <p className="lead" dir="auto">
            {meal?.title ?? 'What is for dinner?'}
          </p>
        )}
        <p className="quiet">
          {meal
            ? [
                words[meal.state],
                recipe?.payload.mins && `${recipe.payload.mins} min`,
                missing > 0 && `${count(missing, 'thing')} for tonight still to buy`,
              ]
                .filter(Boolean)
                .join(' · ')
            : idea
              ? `${idea.payload.title} is usual on a ${nameOf(today)}.`
              : 'Nothing planned for tonight.'}
        </p>
      </div>
      {meals.may && !meal && (
        <Action
          tone="tonal"
          onClick={() =>
            idea
              ? meals.plan(
                  today,
                  'dinner',
                  { title: idea.payload.title, recipe: idea.id, state: 'planned' },
                  `${idea.payload.title} is planned for tonight`,
                )
              : seat({ day: today, slot: 'dinner' })
          }
        >
          {idea ? `Plan ${idea.payload.title}` : 'Plan dinner'}
        </Action>
      )}
      {meal?.state === 'planned' && recipe && cook && (
        <Action tone="tonal" onClick={() => cook(recipe, meal)}>
          <Flame size={17} aria-hidden="true" />
          Cook
        </Action>
      )}
      {meal?.state === 'planned' && meals.may && (
        <Action onClick={() => meals.cooked(meal)}>Cooked</Action>
      )}
    </section>
  );
}

/** Who sits where this week. The evening is set large, and other meals appear once they are used. */
export function Week({
  model,
  meals,
  day,
  turn,
  open,
  seat,
  plan,
}: {
  model: Model;
  meals: Meals;
  /** Any day of the week shown. */
  day: Day;
  turn: (day: Day) => void;
  open: (id: string) => void;
  seat: (seat: Seat) => void;
  plan: (recipe: Row) => void;
}) {
  const { today, weekStart, recipes } = model;
  const [all, showAll] = useState(false);
  const [filling, fill] = useState(false);
  const week = weekDays(day, weekStart);
  const [first = day, last = day] = [week[0], week.at(-1)];
  const planned = meals.meals.filter((m) => m.day >= first && m.day <= last);
  const ideas = suggestions(week, meals.meals, recipes, today);
  const small = all || planned.some((m) => m.slot !== 'dinner');
  const slots = SLOTS.filter((s) => small || s === 'dinner');
  const places: Place[] = [
    ...planned.map((m) => ({
      day: m.day,
      slot: m.slot,
      title: m.title,
      note: [words[m.state], m.eat && `for ${m.eat}`].filter(Boolean).join(' · ') || undefined,
      kind: kindOf[m.state],
    })),
    ...[...ideas].map(([d, r]) => ({
      day: d,
      slot: 'dinner',
      title: r.payload.title,
      note: 'Usual here. Not planned yet',
      kind: 'outline' as const,
    })),
  ];
  const dinners = new Set(planned.filter((m) => m.slot === 'dinner').map((m) => m.day));
  const free = week.filter((d) => d >= today && !dinners.has(d));
  const finding = !planned.length
    ? 'Nothing is planned for this week yet.'
    : [
        `${count(dinners.size, 'evening')} planned.`,
        free.length === 1
          ? `Nothing planned for ${nameOf(free[0] ?? day)}.`
          : free.length
            ? `${free.length} are still open.`
            : '',
      ]
        .filter(Boolean)
        .join(' ');
  const away = diff(weekDays(today, weekStart)[0] ?? today, first);
  const title = { '-7': 'Last week', '0': 'This week', '7': 'Next week' }[String(away)];
  const span = `${format(first, undefined, { day: 'numeric', month: 'short' })} – ${format(last, undefined, { day: 'numeric', month: 'short', ...(last.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }) })}`;
  /** Where a recipe was let go. The table numbers its places in the order they are read. */
  function drop(e: DragEvent) {
    const recipe = recipes.find((r) => r.id === e.dataTransfer.getData('text/recipe'));
    const place = (e.target as Element).closest?.('[data-stop]');
    const narrow = !!(e.target as Element).closest?.('[data-narrow="true"]');
    const at = Number(place?.getAttribute('data-stop'));
    if (!recipe || !place || !Number.isInteger(at)) return;
    e.preventDefault();
    const to = week[narrow ? Math.floor(at / slots.length) : at % 7];
    const slot = slots[narrow ? at % slots.length : Math.floor(at / 7)];
    if (to && slot) planRecipe(meals, recipe, { day: to, slot });
  }
  if (!meals.ready) return <Skeleton label="Laying the table…" />;
  return (
    <div className="chapter">
      <div className="line week-bar">
        <Action tone="ghost" aria-label="The week before" onClick={() => turn(add(first, -7))}>
          <ChevronLeft size={18} aria-hidden="true" />
        </Action>
        <h2 className="grow">
          {title ?? 'Week'} <small className="quiet">{span}</small>
        </h2>
        {away !== 0 && <Action onClick={() => turn(today)}>Today</Action>}
        <Action tone="ghost" aria-label="The week after" onClick={() => turn(add(first, 7))}>
          <ChevronRight size={18} aria-hidden="true" />
        </Action>
      </div>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: dropping is a second way. Each place opens by press and by key */}
      <div
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('text/recipe') && meals.may) e.preventDefault();
        }}
        onDrop={drop}
      >
        <WeekPlaces
          label={`Meals, ${span}`}
          finding={finding}
          days={week}
          slots={slots.map((id) => ({ id, label: slotNames[id], lead: id === 'dinner' }))}
          places={places}
          today={today}
          free="Nothing planned"
          open={(d, slot) => seat({ day: d, slot: slot as Slot })}
        />
      </div>
      <div className="line">
        {model.on('groceries') &&
          model.canAdd &&
          planned.some((m) => m.recipe) &&
          last >= today && (
            <Action tone="primary" onClick={() => fill(true)}>
              Fill the list
            </Action>
          )}
        {!small && meals.may && (
          <Action tone="ghost" onClick={() => showAll(true)}>
            Plan breakfast and lunch too
          </Action>
        )}
      </div>
      <Recipes model={model} meals={meals} open={open} plan={plan} />
      <Cooked meals={meals} today={today} seat={seat} />
      {filling && <FillSheet model={model} meals={meals} week={week} close={() => fill(false)} />}
    </div>
  );
}
export function planRecipe(meals: Meals, recipe: Row, { day, slot }: Seat, eat?: number) {
  const { title, servings } = recipe.payload;
  meals.plan(
    day,
    slot,
    {
      title,
      recipe: recipe.id,
      state: 'planned',
      ...(eat && eat !== servings ? { eat } : {}),
    },
    `${title} is planned for ${nameOf(day)}`,
  );
}

/** Every recipe, what was not cooked for a while first. */
function Recipes({
  model,
  meals,
  open,
  plan,
}: {
  model: Model;
  meals: Meals;
  open: (id: string) => void;
  plan: (recipe: Row) => void;
}) {
  const [query, find] = useState('');
  const [tag, choose] = useState<string>();
  const [shown, show] = useState(24);
  const { recipes } = model;
  const cooked = useMemo(() => cookedOf(meals.meals), [meals.meals]);
  const tags = [...new Set(recipes.flatMap((r) => r.payload.tags))].sort().slice(0, 12);
  const wanted = goodKey(query);
  const rows = byRest(recipes, cooked).filter(
    ({ payload: p }) =>
      (!tag || p.tags.includes(tag)) &&
      (!wanted ||
        [p.title, ...(p.ingredients ?? [])].some((t) => t.toLocaleLowerCase().includes(wanted))),
  );
  if (!recipes.length)
    return (
      <Empty motif="wheat">
        <h2>No recipes yet.</h2>
        <p>
          Add one with its ingredients, or paste the text of one you like. Its steps are read here.
        </p>
      </Empty>
    );
  return (
    <section className="chapter" aria-label="Recipes">
      <div className="line">
        <h2 className="grow">Recipes</h2>
        {recipes.length > 8 && (
          <input
            type="search"
            className="input"
            aria-label="Find a recipe or an ingredient"
            placeholder="Find a dish or an ingredient"
            value={query}
            onChange={(e) => find(e.target.value)}
          />
        )}
      </div>
      {tags.length > 0 && (
        <div className="filters">
          {tags.map((t) => (
            <Action
              key={t}
              aria-pressed={tag === t}
              onClick={() => choose(tag === t ? undefined : t)}
            >
              #{t}
            </Action>
          ))}
        </div>
      )}
      {rows.length ? (
        <ul className="recipes">
          {rows.slice(0, shown).map((r) => (
            <li
              key={r.id}
              className="entry"
              draggable={meals.may}
              onDragStart={(e) => {
                e.dataTransfer.setData('text/recipe', r.id);
                e.dataTransfer.effectAllowed = 'copy';
              }}
            >
              <button
                type="button"
                className="entry-name"
                aria-keyshortcuts={meals.may ? 'd' : undefined}
                onClick={() => open(r.id)}
                onKeyDown={(e: KeyboardEvent) => {
                  if (e.key !== 'd' || !meals.may || e.metaKey || e.ctrlKey || e.altKey) return;
                  e.preventDefault();
                  plan(r);
                }}
              >
                <strong dir="auto">{r.payload.title}</strong>
                <small>
                  {[r.payload.mins && `${r.payload.mins} min`, lastMade(cooked.get(r.id))]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </button>
              {meals.may && (
                <Action aria-label={`Plan ${r.payload.title}`} onClick={() => plan(r)}>
                  Plan
                </Action>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="quiet">No recipe matches. Try another word or fewer filters.</p>
      )}
      {rows.length > shown && (
        <Action className="start" onClick={() => show(shown + 48)}>
          Show {Math.min(48, rows.length - shown)} more
        </Action>
      )}
    </section>
  );
}
/** Thirteen weeks of evenings and lunches cooked at home. */
function Cooked({ meals, today, seat }: { meals: Meals; today: Day; seat: (seat: Seat) => void }) {
  const range = useMemo(() => Array.from({ length: 91 }, (_, i) => add(today, i - 90)), [today]);
  const from = range[0] ?? today;
  const byDay = new Map<Day, Planned[]>();
  for (const m of meals.meals)
    if (isHome(m) && m.day >= from && m.day <= today)
      byDay.set(m.day, [...(byDay.get(m.day) ?? []), m]);
  if (!byDay.size) return null;
  const most = Math.max(...[...byDay.values()].map((m) => m.length));
  return (
    <section className="chapter" aria-label="What we cooked">
      <h2>What we cooked</h2>
      <Heat
        label="Meals cooked at home"
        finding={`Cooked at home on ${byDay.size} of the last 91 days.`}
        layout="weeks"
        range={range}
        values={range.map((d) => (byDay.get(d)?.length ?? 0) / most)}
        say={(d) =>
          byDay
            .get(d)
            ?.map((m) => m.title)
            .join(', ') ?? 'Nothing written down'
        }
        onOpen={(d) => seat({ day: d, slot: 'dinner' })}
      />
    </section>
  );
}

/** One place at the table: what stands there, and what could. */
export function SeatSheet({
  model,
  meals,
  seat: { day, slot },
  open,
  close,
}: {
  model: Model;
  meals: Meals;
  seat: Seat;
  open: (id: string) => void;
  close: () => void;
}) {
  const { recipes, today } = model;
  const [text, write] = useState('');
  const [eat, setEat] = useState('');
  const here = meals.on(day, slot);
  const cooked = useMemo(() => cookedOf(meals.meals), [meals.meals]);
  const wanted = goodKey(text);
  const ideas = byRest(recipes, cooked).filter((r) => goodKey(r.payload.title).includes(wanted));
  const idea = slot === 'dinner' && suggestions([day], meals.meals, recipes, today).get(day);
  const first = idea && !wanted ? [idea, ...ideas.filter((r) => r !== idea)] : ideas;
  const many = Number(eat) > 0 ? Math.round(Number(eat)) : undefined;
  const past = day < today;
  const put = (meal: Meal) => {
    meals.plan(
      day,
      slot,
      { ...meal, ...(many ? { eat: many } : {}) },
      `${meal.title}, ${nameOf(day)}`,
    );
    close();
  };
  const take = (r: Row) => {
    if (past) put({ title: r.payload.title, recipe: r.id, state: 'cooked' });
    else {
      planRecipe(meals, r, { day, slot }, many);
      close();
    }
  };
  // What was cooked most lately is what may be left.
  const rest = meals.meals.filter((m) => isHome(m) && m.day < day && diff(m.day, day) <= 4).at(-1);
  const name = `${slotNames[slot]}, ${format(day, undefined, { weekday: 'long', day: 'numeric', month: 'long' })}`;
  return (
    <Sheet title={name} close={close}>
      {here.length > 0 && (
        <ul className="entries">
          {here.map((m) => (
            <li className="entry" key={m.key}>
              <span className="entry-name">
                <strong dir="auto">{m.title}</strong>
                <small>
                  {[words[m.state], m.eat && `for ${m.eat}`].filter(Boolean).join(' · ') ||
                    'Planned'}
                </small>
              </span>
              {recipes.some((r) => r.id === m.recipe) && (
                <Action
                  onClick={() => {
                    close();
                    open(m.recipe ?? '');
                  }}
                >
                  Recipe
                </Action>
              )}
              {m.state === 'planned' && meals.may && day <= today && (
                <Action
                  tone="tonal"
                  onClick={() => {
                    meals.cooked(m);
                    close();
                  }}
                >
                  Cooked
                </Action>
              )}
              {meals.own(m) && (
                <Action
                  tone="ghost"
                  onClick={() => {
                    meals.remove(m);
                    close();
                  }}
                >
                  Take off
                </Action>
              )}
            </li>
          ))}
        </ul>
      )}
      {!here.length && !meals.may && <p className="quiet">Nothing planned for {nameOf(day)}.</p>}
      {meals.may && (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            const title = text.trim();
            if (!title) return;
            const known = recipes.find((r) => goodKey(r.payload.title) === wanted);
            if (known) take(known);
            else put({ title, state: past ? 'cooked' : 'planned' });
          }}
        >
          <div className="controls">
            <label className="field">
              {here.length
                ? 'Something else as well'
                : past
                  ? 'What was there?'
                  : 'What is for it?'}
              <input
                maxLength={120}
                dir="auto"
                placeholder="A dish, or any words"
                value={text}
                onChange={(e) => write(e.target.value)}
              />
            </label>
            <label className="field">
              How many eat
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={200}
                placeholder="As in the recipe"
                value={eat}
                onChange={(e) => setEat(e.target.value)}
              />
            </label>
          </div>
          <div className="line">
            <Action type="submit" tone="primary" disabled={!text.trim()}>
              {past ? 'Write it down' : 'Plan it'}
            </Action>
            <Action onClick={() => put({ title: 'Eating out', state: 'out' })}>Eating out</Action>
            <Action
              onClick={() =>
                put(
                  rest
                    ? {
                        title: rest.title,
                        state: 'left',
                        ...(rest.recipe ? { recipe: rest.recipe } : {}),
                      }
                    : { title: 'Leftovers', state: 'left' },
                )
              }
            >
              {rest ? `Leftovers of ${rest.title}` : 'Leftovers'}
            </Action>
          </div>
        </form>
      )}
      {meals.may && first.length > 0 && (
        <ul className="entries" aria-label="Recipes">
          {first.slice(0, 12).map((r) => (
            <li className="entry" key={r.id}>
              <button type="button" className="entry-name" onClick={() => take(r)}>
                <strong dir="auto">{r.payload.title}</strong>
                <small>
                  {[
                    r === idea && `Usual on a ${nameOf(day)}`,
                    r.payload.mins && `${r.payload.mins} min`,
                    lastMade(cooked.get(r.id)),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}
/** A recipe looks for its day. The number keys choose one as well. */
export function DaySheet({
  model,
  meals,
  recipe,
  day,
  close,
}: {
  model: Model;
  meals: Meals;
  recipe: Row;
  /** Any day of the week shown. */
  day: Day;
  close: () => void;
}) {
  const { today, weekStart } = model;
  const first = weekDays(day, weekStart)[0] ?? day;
  const later = first > today;
  const days = Array.from({ length: 7 }, (_, i) => add(later ? first : today, i));
  const take = (d: Day | undefined) => {
    if (!d) return;
    planRecipe(meals, recipe, { day: d, slot: 'dinner' });
    close();
  };
  return (
    <Sheet title={`Plan ${recipe.payload.title}`} close={close}>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: number keys are a second way to the buttons inside */}
      <div
        className="entries"
        onKeyDown={(e) => {
          if (/^[1-7]$/.test(e.key)) take(days[Number(e.key) - 1]);
        }}
      >
        {days.map((d, i) => {
          const there = meals.on(d, 'dinner');
          return (
            <div className="entry" key={d}>
              <button
                type="button"
                className="entry-name"
                // biome-ignore lint/a11y/noAutofocus: number keys work from the first press on
                autoFocus={!i}
                aria-keyshortcuts={String(i + 1)}
                onClick={() => take(d)}
              >
                <strong>
                  {format(d, undefined, { weekday: 'long', day: 'numeric', month: 'short' })}
                </strong>
                <small>
                  {there.length ? there.map((m) => m.title).join(', ') : 'Nothing planned'}
                </small>
              </button>
            </div>
          );
        })}
      </div>
    </Sheet>
  );
}

/** What the week still needs, to look over before it goes on the list. */
function FillSheet({
  model,
  meals,
  week,
  close,
}: {
  model: Model;
  meals: Meals;
  week: Day[];
  close: () => void;
}) {
  const { every, recipes, today, stored } = model;
  const [plan] = useState<Fill>(() => fillOf(meals.meals, recipes, every, { days: week, today }));
  const home = new Set(stored.atHome ?? []);
  const [without, leave] = useState<ReadonlySet<string>>(
    () => new Set(plan.add.filter((l) => home.has(goodKey(l.title))).map((l) => l.key)),
  );
  const [kept, keep] = useState<ReadonlySet<string>>(new Set());
  const taking = plan.add.filter((l) => !without.has(l.key));
  const changing = plan.change.filter(({ row }) => !kept.has(row.id) && model.canEdit(row));
  const dropping = plan.drop.filter((row) => !kept.has(row.id) && model.canEdit(row));
  const total = taking.length + changing.length + dropping.length;
  const flip = (set: typeof keep, key: string) =>
    set((now) => new Set(now.has(key) ? [...now].filter((k) => k !== key) : [...now, key]));
  const body = (l: Line) => `For ${l.dishes.join(', ')}`.slice(0, 1000);
  function save() {
    const undo = model.fill({ add: taking, change: changing, drop: dropping }, body);
    // What was left out is in the kitchen, so it starts unticked next time.
    const left = plan.add.filter((l) => without.has(l.key)).map((l) => goodKey(l.title));
    const took = new Set(taking.map((l) => goodKey(l.title)));
    const next = [...new Set([...home, ...left])].filter((k) => !took.has(k)).slice(-100);
    if (next.join() !== [...home].join()) model.set({ atHome: next });
    const said = [
      taking.length && `${count(taking.length, 'thing')} added`,
      changing.length && `${changing.length} adjusted`,
      dropping.length && `${dropping.length} taken off`,
    ].filter(Boolean);
    useShellStore
      .getState()
      .pushToast({ message: `Your list: ${said.join(', ')}`, undoLabel: 'Undo', onUndo: undo });
    close();
  }
  if (!plan.add.length && !plan.change.length && !plan.drop.length)
    return (
      <Sheet title="Fill the list" close={close}>
        <p>The list already has everything for this week.</p>
        <div className="sheet-actions">
          <Action tone="primary" onClick={close}>
            Good
          </Action>
        </div>
      </Sheet>
    );
  return (
    <Sheet title="Fill the list" close={close}>
      <p className="quiet">
        Untick what is in the kitchen already. It starts unticked the next time.
      </p>
      {plan.add.length > 0 && (
        <div>
          {plan.add.map((l) => (
            <Choice
              key={l.key}
              title={goodsText(l.title, l)}
              note={`${l.aisle} · ${l.dishes.join(', ')}`}
              on={!without.has(l.key)}
              flip={() => flip(leave, l.key)}
            />
          ))}
        </div>
      )}
      {(plan.change.length > 0 || plan.drop.length > 0) && (
        <section className="record-block" aria-label="The plan has changed">
          <h3 className="eyebrow">The plan has changed</h3>
          {plan.change.map(({ row, to }) => (
            <Choice
              key={row.id}
              title={`${goodsText(to.title, row.payload)} → ${goodsText(to.title, to)}`}
              note={to.dishes.join(', ')}
              on={!kept.has(row.id)}
              flip={() => flip(keep, row.id)}
            />
          ))}
          {plan.drop.map((row) => (
            <Choice
              key={row.id}
              title={`Take off ${goodsText(row.payload.title, row.payload)}`}
              note="No planned meal needs it any more"
              on={!kept.has(row.id)}
              flip={() => flip(keep, row.id)}
            />
          ))}
        </section>
      )}
      <div className="sheet-actions">
        <Action tone="primary" disabled={!total} onClick={save}>
          {!changing.length && !dropping.length
            ? `Add ${count(taking.length, 'thing')}`
            : `Make ${count(total, 'change')}`}
        </Action>
      </div>
    </Sheet>
  );
}
function Choice({
  title,
  note,
  on,
  flip,
}: {
  title: string;
  note: string;
  on: boolean;
  flip: () => void;
}) {
  return (
    <label className="check-line">
      <input type="checkbox" checked={on} onChange={flip} />
      <span className="grow" dir="auto">
        {title}
      </span>
      <small className="quiet">{note}</small>
    </label>
  );
}
