import { LoadMoreBar } from '@core/connections/Spaces';
import { base, change } from '@core/data/documents';
import { type Item, makeItem, useItems } from '@core/data/items';
import { turns, useRoomVerbs } from '@core/layout/instruments';
import type { Reference } from '@core/links/types';
import { featureEnabled } from '@core/plugins/live';
import { useShellStore } from '@core/state/shellStore';
import { ModuleMenu } from '@core/ui/ModuleMenu';
import { RecordFoot, useOpenRecord } from '@core/ui/Record';
import {
  formatLocalDate as format,
  getTodayLocalDate,
  isValidLocalDate,
} from '@shared/dates/localDate';
import type { BaseDocument } from '@shared/schemas/base';
import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { QuickAdd } from '../../design-system/Fields';
import { Action, Heading, Problem } from '../../design-system/Primitives';
import { Empty, Sheet, Tabs } from '../../design-system/Surface';
import { TickRow } from '../../design-system/Tick';

export interface HearthEntry {
  kind: 'grocery' | 'recipe' | 'wishlist';
  title: string;
  aisle?: string;
  checked?: boolean;
  dayOfWeek?: string;
  ingredients?: string[];
  recipientUid?: string;
  url?: string;
  priceHint?: string;
  revealAt?: string;
  body: string;
  areaId?: string;
  tags: string[];
  links: Reference[];
  activity: Record<string, number>;
}

export interface WishlistClaim extends BaseDocument {
  itemId: string;
  recipientUid: string;
  author: string;
  claimerLabel: string;
  revealAt: number;
}

const AISLES = ['Produce', 'Pantry', 'Dairy & Cold', 'Bakery', 'Household', 'Other'];
const DAYS = [
  'Unplanned',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

const kinds = { Grocery: 'grocery', Meal: 'recipe', Wish: 'wishlist' } as const;
type KindName = keyof typeof kinds;
type Row = Item<HearthEntry>;

function useHearth() {
  const model = useItems<HearthEntry>('hearth');
  const today = getTodayLocalDate(model.profile.timezone);
  const of = (kind: HearthEntry['kind']) => model.items.filter((i) => i.payload.kind === kind);
  const groceries = of('grocery');
  /** One new entry, dated today, in whichever space is open. */
  function add(entry: Pick<HearthEntry, 'kind' | 'title'> & Partial<HearthEntry>) {
    return model.save(
      makeItem<HearthEntry>(
        model.uid,
        { body: '', tags: [], links: [], activity: { [today]: 1 }, ...entry },
        !model.mine,
      ),
    );
  }
  return {
    ...model,
    today,
    add,
    toBuy: groceries.filter((i) => !i.payload.checked),
    bought: groceries.filter((i) => i.payload.checked),
    meals: of('recipe').sort((a, b) => week(a.payload.dayOfWeek) - week(b.payload.dayOfWeek)),
    wishes: of('wishlist'),
  };
}
type Model = ReturnType<typeof useHearth>;
/** Monday first, and anything without a day last. */
const week = (day = 'Unplanned') => (DAYS.indexOf(day) + DAYS.length - 1) % DAYS.length;

function Form({ model, item, done }: { model: Model; item?: Row; done: () => void }) {
  const [opened] = useState(item);
  const old = opened?.payload;
  const [kindName, setKind] = useState<KindName>(
    (Object.keys(kinds) as KindName[]).find((k) => kinds[k] === old?.kind) ?? 'Grocery',
  );
  const kind = kinds[kindName];
  const [title, setTitle] = useState(old?.title ?? '');
  const [aisle, setAisle] = useState(old?.aisle ?? 'Produce');
  const [dayOfWeek, setDay] = useState(old?.dayOfWeek ?? 'Unplanned');
  const [ingredients, setIngredients] = useState(old?.ingredients?.join('\n') ?? '');
  const [priceHint, setPrice] = useState(old?.priceHint ?? '');
  const [revealAt, setReveal] = useState(old?.revealAt ?? '');
  const [body, setBody] = useState(old?.body ?? '');

  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim()) return;
        const entry = {
          kind,
          title: title.trim(),
          body: body.trim(),
          ...(kind === 'grocery' ? { aisle, checked: old?.checked ?? false } : {}),
          ...(kind === 'recipe'
            ? {
                dayOfWeek,
                ingredients: ingredients
                  .split('\n')
                  .map((s) => s.trim())
                  .filter(Boolean),
              }
            : {}),
          ...(kind === 'wishlist'
            ? {
                recipientUid: old?.recipientUid ?? opened?.author ?? model.uid,
                ...(priceHint.trim() ? { priceHint: priceHint.trim() } : {}),
                ...(revealAt ? { revealAt } : {}),
              }
            : {}),
        };
        if (!opened || !old) {
          void model.add(entry);
          return done();
        }
        const { tags, links, activity, areaId } = old;
        const payload = { ...entry, tags, links, activity, ...(areaId ? { areaId } : {}) };
        if (model.edit(opened, { ...opened, payload })) done();
      }}
    >
      {!item && <Tabs values={Object.keys(kinds) as KindName[]} value={kindName} set={setKind} />}
      <label className="field">
        {kind === 'grocery' ? 'Grocery item' : kind === 'recipe' ? 'Meal or recipe' : 'Wish item'}
        <input
          required
          maxLength={120}
          placeholder={
            kind === 'grocery'
              ? 'Oat milk, Sourdough, Spinach…'
              : kind === 'recipe'
                ? 'Roast lemon chicken & greens'
                : 'Ceramic pour-over kettle'
          }
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      {kind === 'grocery' && (
        <label className="field">
          Aisle
          <select value={aisle} onChange={(e) => setAisle(e.target.value)}>
            {AISLES.map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
        </label>
      )}
      {kind === 'recipe' && (
        <>
          <label className="field">
            Planned day
            <select value={dayOfWeek} onChange={(e) => setDay(e.target.value)}>
              {DAYS.map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
          </label>
          <label className="field">
            Ingredients (one per line)
            <textarea
              placeholder={'2 lemons\n1 bunch thyme\nOlive oil'}
              value={ingredients}
              onChange={(e) => setIngredients(e.target.value)}
            />
          </label>
        </>
      )}
      {kind === 'wishlist' && (
        <div className="controls">
          <label className="field">
            Price hint (optional)
            <input
              maxLength={40}
              placeholder="~€45"
              value={priceHint}
              onChange={(e) => setPrice(e.target.value)}
            />
          </label>
          <label className="field">
            Secret reveal date (optional)
            <input type="date" value={revealAt} onChange={(e) => setReveal(e.target.value)} />
          </label>
        </div>
      )}
      <label className="field">
        Notes / Link
        <textarea maxLength={1000} value={body} onChange={(e) => setBody(e.target.value)} />
      </label>
      <div className="sheet-actions">
        <Action type="submit" tone="primary" disabled={!title.trim()}>
          Save {kindName.toLowerCase()}
        </Action>
      </div>
    </form>
  );
}

export function Capture({ onComplete }: { onComplete: () => void }) {
  return <Form model={useHearth()} done={onComplete} />;
}

export function Widget() {
  const model = useHearth();
  const planned = model.meals.filter((m) => week(m.payload.dayOfWeek) < DAYS.length - 1);
  return (
    <div className="widget stack">
      <span className="eyebrow">Hearth</span>
      <h2>{model.toBuy.length ? `${model.toBuy.length} to buy` : 'Groceries & Table'}</h2>
      {model.toBuy.length ? (
        <div>
          {model.toBuy.slice(0, 4).map((item) => (
            <Grocery key={item.id} model={model} item={item} />
          ))}
        </div>
      ) : planned.length ? (
        <div className="entries">
          {planned.slice(0, 3).map((m) => (
            <div key={m.id} className="entry">
              <span className="entry-name">
                <strong>{m.payload.title}</strong>
              </span>
              <span className="pill">{m.payload.dayOfWeek}</span>
            </div>
          ))}
        </div>
      ) : (
        <p className="quiet">Keep groceries, weekly dinners and gift wishlists together.</p>
      )}
      <Action onClick={() => model.navigate('/p/hearth')}>Open hearth</Action>
    </div>
  );
}

function Grocery({ model, item, removable }: { model: Model; item: Row; removable?: boolean }) {
  const line = (
    <TickRow
      label={item.payload.title}
      note={item.payload.body}
      on={!!item.payload.checked}
      disabled={!model.canEdit(item)}
      set={(checked) => void model.update(item, { checked })}
    />
  );
  if (!removable || !model.canEdit(item)) return line;
  return (
    <div className="removable">
      {line}
      <Action
        tone="ghost"
        aria-label={`Remove ${item.payload.title}`}
        onClick={() => model.trash(item)}
      >
        <X size={16} aria-hidden="true" />
      </Action>
    </div>
  );
}
function Groceries({ model }: { model: Model }) {
  const { toBuy, bought } = model;
  const aisles = [...new Set([...AISLES, ...toBuy.map((i) => i.payload.aisle ?? 'Other')])];
  const clearable = bought.filter(model.canEdit);
  return (
    <div className="chapter hearth-groceries">
      {model.canAdd && (
        <div className="hearth-add">
          <QuickAdd
            label="Quick add grocery"
            placeholder="Oat milk, sourdough…"
            add={(title) =>
              void model.add({ kind: 'grocery', title, aisle: 'Produce', checked: false })
            }
          />
        </div>
      )}
      {toBuy.length ? (
        <div className="aisles">
          {aisles.map((aisle) => {
            const rows = toBuy.filter((i) => (i.payload.aisle ?? 'Other') === aisle);
            return (
              rows.length > 0 && (
                <section key={aisle}>
                  <h2 className="eyebrow">{aisle}</h2>
                  {rows.map((item) => (
                    <Grocery key={item.id} model={model} item={item} removable />
                  ))}
                </section>
              )
            );
          })}
        </div>
      ) : (
        <Empty motif="sprig">
          <h2>Your grocery list is clear.</h2>
          <p>Add what the kitchen needs above, and tick items off in any aisle.</p>
        </Empty>
      )}
      {bought.length > 0 && (
        <details className="disclosure" open={!toBuy.length}>
          <summary>In the basket · {bought.length}</summary>
          <div>
            {bought.map((item) => (
              <Grocery key={item.id} model={model} item={item} removable />
            ))}
          </div>
          {clearable.length > 0 && (
            <Action onClick={() => model.trash(...clearable)}>
              <X size={16} aria-hidden="true" />
              Clear the basket
            </Action>
          )}
        </details>
      )}
    </div>
  );
}

function Meals({ model, open }: { model: Model; open: (id: string) => void }) {
  async function shop(recipe: Row) {
    const list = recipe.payload.ingredients ?? [];
    try {
      await Promise.all(
        list.map((title) =>
          model.add({
            kind: 'grocery',
            title,
            aisle: 'Pantry',
            checked: false,
            body: `For ${recipe.payload.title}`,
          }),
        ),
      );
    } catch {
      return; // Saving already said so.
    }
    useShellStore.getState().pushToast({
      message: `Added ${list.length} ingredients to Groceries`,
      tone: 'positive',
    });
  }
  if (!model.meals.length)
    return (
      <Empty motif="sprig">
        <h2>Set the table for the week.</h2>
        <p>Plan weekly meals and push ingredients straight to Groceries.</p>
      </Empty>
    );
  return (
    <div className="meal-list">
      {model.meals.map((meal) => {
        const list = meal.payload.ingredients ?? [];
        return (
          <article key={meal.id} className="meal">
            <p className="eyebrow">{meal.payload.dayOfWeek ?? 'Unplanned'}</p>
            <div className="stack">
              <button type="button" className="lead" onClick={() => open(meal.id)}>
                {meal.payload.title}
              </button>
              {meal.payload.body && <p className="record-text">{meal.payload.body}</p>}
            </div>
            <div className="stack">
              {list.length > 0 ? (
                <ul className="ingredients">
                  {list.map((line, i) => (
                    <li key={`${line}-${i}`}>{line}</li>
                  ))}
                </ul>
              ) : (
                <p className="quiet">No ingredients listed.</p>
              )}
              {model.canAdd && list.length > 0 && (
                <Action
                  tone="tonal"
                  aria-label={`Add ingredients to Groceries: ${meal.payload.title}`}
                  onClick={() => void shop(meal)}
                >
                  Add ingredients to Groceries
                </Action>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}

/** When a claim may be shown to the person it is for. Without a date, never. */
const reveals = (w: Row) =>
  w.payload.revealAt ? Date.parse(`${w.payload.revealAt}T00:00:00Z`) : Infinity;
const recipientOf = (w: Row) => w.payload.recipientUid ?? w.author;

function Wishlists({ model, open }: { model: Model; open: (id: string) => void }) {
  const { wishes, uid, repo, people } = model;
  const { circle } = model.space;
  const [claims, setClaims] = useState<Record<string, WishlistClaim | null>>({});
  const [failed, fail] = useState('');
  // The server opens a claim at midnight UTC. Whoever it is for waits for their own morning as well.
  const surprise = (w: Row) =>
    recipientOf(w) === uid && (Date.now() < reveals(w) || model.today < (w.payload.revealAt ?? ''));
  // Claims about your own wishes are never requested. The server would refuse them as well.
  const readable = wishes
    .filter((w) => !surprise(w))
    .map((w) => w.id)
    .join(' ');
  useEffect(() => {
    if (!circle || !readable) return;
    let alive = true;
    const one = (id: string) =>
      repo
        .read<WishlistClaim>(`circles/${circle}/wishlistClaims/${id}`)
        .then((doc) => [id, doc] as const)
        .catch(() => [id, null] as const);
    void Promise.all(readable.split(' ').map(one)).then((pairs) => {
      if (alive) setClaims(Object.fromEntries(pairs));
    });
    return () => {
      alive = false;
    };
  }, [circle, repo, readable]);

  async function claim(wish: Row) {
    const recipientUid = recipientOf(wish);
    if (!circle || recipientUid === uid) return;
    const doc: WishlistClaim = {
      ...base(wish.id),
      itemId: wish.id,
      recipientUid,
      author: uid,
      claimerLabel: model.profile.displayName,
      revealAt: Number.isFinite(reveals(wish)) ? reveals(wish) : Date.now() + 365 * 86400_000,
    };
    fail('');
    try {
      await repo.write([change(`circles/${circle}/wishlistClaims`, doc)]);
    } catch {
      return fail(wish.id);
    }
    setClaims((all) => ({ ...all, [wish.id]: doc }));
    useShellStore.getState().pushToast({
      message: `Secretly claimed “${wish.payload.title}”. Hidden from the recipient.`,
      tone: 'positive',
    });
  }

  if (!wishes.length)
    return (
      <Empty motif="sprig">
        <h2>Thoughtful wishes, kept in secret.</h2>
        <p>
          Keep gift ideas and wishlists here. In a circle, server rules hide who claimed a gift from
          the person it is for.
        </p>
      </Empty>
    );
  const forWhom = [...new Set(wishes.map(recipientOf))].sort(
    (a, b) => Number(b === uid) - Number(a === uid),
  );
  return (
    <div className="room-list">
      {forWhom.map((person) => (
        <section key={person} className="dated room">
          <h2>
            {person === uid
              ? 'Your wishes'
              : `For ${people.find((p) => p.uid === person)?.label ?? 'a member'}`}
          </h2>
          <div className="dated-body">
            {!circle && (
              <p className="quiet">Share a wish in a circle so others can claim it in secret.</p>
            )}
            {circle && person === uid && (
              <p className="quiet">
                Claims on your wishes stay hidden from you. The server enforces it.
              </p>
            )}
            {wishes
              .filter((w) => recipientOf(w) === person)
              .map((wish) => {
                const taken = !surprise(wish) && claims[wish.id];
                return (
                  <div key={wish.id} className="entry">
                    <button type="button" className="entry-name" onClick={() => open(wish.id)}>
                      <strong>{wish.payload.title}</strong>
                      {(wish.payload.priceHint || wish.payload.body) && (
                        <small>
                          {[wish.payload.priceHint, wish.payload.body].filter(Boolean).join(' · ')}
                        </small>
                      )}
                    </button>
                    {taken ? (
                      <span className="pill positive">
                        Secretly claimed by {taken.claimerLabel}
                      </span>
                    ) : (
                      circle &&
                      model.canAdd &&
                      person !== uid && (
                        <Action
                          tone="tonal"
                          aria-label={`Secretly claim gift: ${wish.payload.title}`}
                          onClick={() => void claim(wish)}
                        >
                          Secretly claim gift
                        </Action>
                      )
                    )}
                    {failed === wish.id && (
                      <Problem>
                        That claim was not saved. Someone may have claimed it first.
                      </Problem>
                    )}
                  </div>
                );
              })}
          </div>
        </section>
      ))}
    </div>
  );
}

export default function Hearth() {
  const model = useHearth();
  const { settings } = model.context('hearth');
  const tabs = (['Groceries', 'Meals', 'Wishlists'] as const).filter((t) =>
    featureEnabled(settings, t.toLowerCase(), true),
  );
  const [chosen, setTab] = useState<(typeof tabs)[number]>('Groceries');
  const tab = tabs.includes(chosen) ? chosen : tabs[0];
  const [adding, setAdding] = useState(false);
  const [editing, edit] = useState(false);
  const { active, open } = useOpenRecord(model, 'hearth');
  const show = (id: string) => {
    edit(false);
    open(id);
  };

  useRoomVerbs([model.canAdd && ['Add item', () => setAdding(true)], ...turns(tabs, setTab)]);
  return (
    <div className="page broad showcase">
      <Heading title="Hearth" kicker={`${model.space.title} · ${format(model.today)}`}>
        <ModuleMenu pluginId="hearth" />
        {model.canAdd && (
          <Action tone="primary" onClick={() => setAdding(true)}>
            Add entry
          </Action>
        )}
      </Heading>
      <div className="page-stock">
        {tabs.length > 1 && tab && <Tabs values={tabs} value={tab} set={setTab} />}
        {tab === 'Groceries' && <Groceries model={model} />}
        {tab === 'Meals' && <Meals model={model} open={show} />}
        {tab === 'Wishlists' && <Wishlists model={model} open={show} />}
        {!tab && (
          <Empty motif="sprig">
            <p>Every part of this module is hidden. Your records are safe.</p>
          </Empty>
        )}
        <LoadMoreBar pluginId="hearth" />
      </div>

      {adding && (
        <Sheet stowable title="Add to Hearth" close={() => setAdding(false)}>
          <Form model={model} done={() => setAdding(false)} />
        </Sheet>
      )}
      {active && (
        <Sheet stowable title={active.payload.title} close={() => open(undefined)}>
          {editing ? (
            <Form model={model} item={active} done={() => edit(false)} />
          ) : (
            <>
              <p className="quiet">
                {active.payload.aisle ??
                  active.payload.dayOfWeek ??
                  active.payload.priceHint ??
                  'A wish'}
                {active.payload.revealAt &&
                  isValidLocalDate(active.payload.revealAt) &&
                  ` · Claims open on ${format(active.payload.revealAt, undefined, { dateStyle: 'long' })}`}
              </p>
              {active.payload.body && <p className="record-text">{active.payload.body}</p>}
              {!!active.payload.ingredients?.length && (
                <ul className="ingredients">
                  {active.payload.ingredients.map((line, i) => (
                    <li key={`${line}-${i}`}>{line}</li>
                  ))}
                </ul>
              )}
              <RecordFoot
                model={model}
                item={active}
                plugin="hearth"
                edit={() => edit(true)}
                close={() => open(undefined)}
              />
            </>
          )}
        </Sheet>
      )}
    </div>
  );
}
