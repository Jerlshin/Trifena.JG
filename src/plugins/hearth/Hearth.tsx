import { LoadMoreBar } from '@core/connections/Spaces';
import { base, change } from '@core/data/documents';
import { type Item, makeItem, useItems } from '@core/data/items';
import { Related } from '@core/links/Related';
import type { Reference } from '@core/links/types';
import { featureEnabled } from '@core/plugins/live';
import { useShellStore } from '@core/state/shellStore';
import { ModuleMenu } from '@core/ui/ModuleMenu';
import { Comments, Sharing } from '@core/ui/Sharing';
import { Empty, Sheet, Tabs } from '@core/ui/Surface';
import { getTodayLocalDate } from '@shared/dates/localDate';
import type { BaseDocument } from '@shared/schemas/base';
import { useEffect, useState } from 'react';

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

function Form({
  model,
  done,
}: {
  model: ReturnType<typeof useItems<HearthEntry>>;
  done: () => void;
}) {
  const today = getTodayLocalDate(model.profile.timezone);
  const [kind, setKind] = useState<'grocery' | 'recipe' | 'wishlist'>('grocery');
  const [title, setTitle] = useState('');
  const [aisle, setAisle] = useState('Produce');
  const [dayOfWeek, setDayOfWeek] = useState('Unplanned');
  const [ingredientsText, setIngredientsText] = useState('');
  const [priceHint, setPriceHint] = useState('');
  const [revealAt, setRevealAt] = useState('');
  const [body, setBody] = useState('');

  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim()) return;
        const ingredients = ingredientsText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean);
        const entry: HearthEntry = {
          kind,
          title: title.trim(),
          ...(kind === 'grocery' ? { aisle, checked: false } : {}),
          ...(kind === 'recipe' ? { dayOfWeek, ingredients } : {}),
          ...(kind === 'wishlist'
            ? {
                recipientUid: model.uid,
                ...(priceHint.trim() ? { priceHint: priceHint.trim() } : {}),
                ...(revealAt ? { revealAt } : {}),
              }
            : {}),
          body: body.trim(),
          tags: [],
          links: [],
          activity: { [today]: 1 },
        };
        void model.save(makeItem(model.uid, entry, !model.mine));
        done();
      }}
    >
      <Tabs values={['grocery', 'recipe', 'wishlist'] as const} value={kind} set={setKind} />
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
            <select value={dayOfWeek} onChange={(e) => setDayOfWeek(e.target.value)}>
              {DAYS.map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
          </label>
          <label className="field">
            Ingredients (one per line — send to Groceries in 1 tap)
            <textarea
              placeholder={'2 lemons\n1 bunch thyme\nOlive oil'}
              value={ingredientsText}
              onChange={(e) => setIngredientsText(e.target.value)}
            />
          </label>
        </>
      )}
      {kind === 'wishlist' && (
        <div className="split">
          <label className="field">
            Price hint (optional)
            <input
              maxLength={40}
              placeholder="~€45"
              value={priceHint}
              onChange={(e) => setPriceHint(e.target.value)}
            />
          </label>
          <label className="field">
            Secret reveal date (optional)
            <input type="date" value={revealAt} onChange={(e) => setRevealAt(e.target.value)} />
          </label>
        </div>
      )}
      <label className="field">
        Notes / Link
        <textarea maxLength={1000} value={body} onChange={(e) => setBody(e.target.value)} />
      </label>
      <button type="submit" className="action primary" disabled={!title.trim()}>
        Save
      </button>
    </form>
  );
}

export function Capture({ onComplete }: { onComplete: () => void }) {
  return <Form model={useItems<HearthEntry>('hearth')} done={onComplete} />;
}

export function Widget() {
  const model = useItems<HearthEntry>('hearth');
  const openGroceries = model.items.filter(
    (i) => i.payload.kind === 'grocery' && !i.payload.checked,
  );
  const meals = model.items.filter(
    (i) =>
      i.payload.kind === 'recipe' && i.payload.dayOfWeek && i.payload.dayOfWeek !== 'Unplanned',
  );

  return (
    <div className="widget stack">
      <div className="line">
        <span className="eyebrow grow">Hearth &amp; Kitchen</span>
        <span className="pill tabular-nums">{openGroceries.length} to buy</span>
      </div>
      <h2>Groceries &amp; Table</h2>
      {openGroceries.length ? (
        openGroceries.slice(0, 4).map((item) => (
          <label key={item.id} className="line rule cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(item.payload.checked)}
              disabled={!model.canEdit(item)}
              onChange={() =>
                void model.save({
                  ...item,
                  payload: { ...item.payload, checked: !item.payload.checked },
                })
              }
            />
            <span className="grow">{item.payload.title}</span>
            <span className="quiet">{item.payload.aisle}</span>
          </label>
        ))
      ) : meals.length ? (
        meals.slice(0, 3).map((m) => (
          <div key={m.id} className="line rule">
            <strong className="grow">{m.payload.title}</strong>
            <span className="pill">{m.payload.dayOfWeek}</span>
          </div>
        ))
      ) : (
        <p className="quiet">
          Keep groceries, weekly dinners, and secret gift wishlists calmly synced.
        </p>
      )}
      <button type="button" className="action" onClick={() => model.navigate('/p/hearth')}>
        Open hearth
      </button>
    </div>
  );
}

export default function Hearth() {
  const model = useItems<HearthEntry>('hearth');
  const ctx = model.context('hearth');
  const showGroceries = featureEnabled(ctx.settings, 'groceries', true);
  const showMeals = featureEnabled(ctx.settings, 'meals', true);
  const showWishlists = featureEnabled(ctx.settings, 'wishlists', true);
  const today = getTodayLocalDate(model.profile.timezone);
  const [tab, setTab] = useState<'Groceries' | 'Meals' | 'Wishlists'>('Groceries');
  const [adding, setAdding] = useState(false);
  const [quickGrocery, setQuickGrocery] = useState('');
  const [active, setActive] = useState<Item<HearthEntry>>();
  const [claims, setClaims] = useState<Record<string, WishlistClaim | null>>({});

  const groceries = model.items.filter((i) => i.payload.kind === 'grocery');
  const recipes = model.items.filter((i) => i.payload.kind === 'recipe');
  const wishlists = model.items.filter((i) => i.payload.kind === 'wishlist');

  // Load server-enforced secret claims ONLY for items where viewer is NOT the recipient (or revealAt passed).
  useEffect(() => {
    const circleId = model.space.circle;
    if (!circleId || !wishlists.length) return;
    let alive = true;
    const now = Date.now();
    void Promise.all(
      wishlists.map(async (w) => {
        const recipient = w.payload.recipientUid ?? w.author;
        const revealMs = w.payload.revealAt
          ? Date.parse(`${w.payload.revealAt}T00:00:00Z`)
          : Infinity;
        if (recipient === model.uid && now < revealMs) return [w.id, null] as const;
        try {
          const doc = await model.repo.read<WishlistClaim>(
            `circles/${circleId}/wishlistClaims/${w.id}`,
          );
          return [w.id, doc] as const;
        } catch {
          return [w.id, null] as const;
        }
      }),
    ).then((pairs) => {
      if (!alive) return;
      setClaims(Object.fromEntries(pairs));
    });
    return () => {
      alive = false;
    };
  }, [model.space.circle, model.repo, model.uid, wishlists.length]);

  async function claimGift(item: Item<HearthEntry>) {
    const circleId = model.space.circle;
    if (!circleId) return;
    const recipientUid = item.payload.recipientUid ?? item.author;
    if (recipientUid === model.uid) return;
    const revealAt = item.payload.revealAt
      ? Date.parse(`${item.payload.revealAt}T00:00:00Z`)
      : Date.now() + 365 * 86400_000;
    const doc: WishlistClaim = {
      ...base(item.id),
      itemId: item.id,
      recipientUid,
      author: model.uid,
      claimerLabel: model.profile.displayName,
      revealAt,
    };
    await model.repo.write([change(`circles/${circleId}/wishlistClaims`, doc)]);
    setClaims((prev) => ({ ...prev, [item.id]: doc }));
    useShellStore.getState().pushToast({
      message: `Secretly claimed "${item.payload.title}" — hidden from the recipient`,
      tone: 'positive',
    });
  }

  async function sendIngredientsToGroceries(recipe: Item<HearthEntry>) {
    const list = recipe.payload.ingredients ?? [];
    for (const ing of list) {
      await model.save(
        makeItem(
          model.uid,
          {
            kind: 'grocery',
            title: ing,
            aisle: 'Pantry',
            checked: false,
            body: `For ${recipe.payload.title}`,
            tags: [],
            links: [],
            activity: { [today]: 1 },
          },
          !model.mine,
        ),
      );
    }
    useShellStore.getState().pushToast({
      message: `Added ${list.length} ingredients to Groceries`,
      tone: 'positive',
    });
  }

  const tabs = [
    ...(showGroceries ? (['Groceries'] as const) : []),
    ...(showMeals ? (['Meals'] as const) : []),
    ...(showWishlists ? (['Wishlists'] as const) : []),
  ];

  return (
    <div className="page">
      <span className="eyebrow">{model.space.title} · Shared Table &amp; Gifts</span>
      <div className="line">
        <h1 className="grow">Hearth, Meals &amp; Wishlists</h1>
        <ModuleMenu pluginId="hearth" />
        {model.canAdd && (
          <button type="button" className="action primary" onClick={() => setAdding(true)}>
            Add entry
          </button>
        )}
      </div>

      {tabs.length > 1 && <Tabs values={tabs} value={tab} set={setTab} />}

      {tab === 'Groceries' && showGroceries && (
        <div className="stack">
          {model.canAdd && (
            <form
              className="panel line"
              onSubmit={(e) => {
                e.preventDefault();
                if (!quickGrocery.trim()) return;
                void model.save(
                  makeItem(
                    model.uid,
                    {
                      kind: 'grocery',
                      title: quickGrocery.trim(),
                      aisle: 'Produce',
                      checked: false,
                      body: '',
                      tags: [],
                      links: [],
                      activity: { [today]: 1 },
                    },
                    !model.mine,
                  ),
                );
                setQuickGrocery('');
              }}
            >
              <input
                className="grow"
                aria-label="Quick add grocery"
                placeholder="Quick add grocery item…"
                value={quickGrocery}
                onChange={(e) => setQuickGrocery(e.target.value)}
              />
              <button type="submit" className="action primary" disabled={!quickGrocery.trim()}>
                Add
              </button>
            </form>
          )}
          {groceries.length ? (
            <div className="panel">
              {groceries
                .sort(
                  (a, b) => Number(Boolean(a.payload.checked)) - Number(Boolean(b.payload.checked)),
                )
                .map((item) => (
                  <div key={item.id} className="line rule">
                    <label className="line grow cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(item.payload.checked)}
                        disabled={!model.canEdit(item)}
                        onChange={() =>
                          void model.save({
                            ...item,
                            payload: { ...item.payload, checked: !item.payload.checked },
                          })
                        }
                      />
                      <span className={item.payload.checked ? 'line-through quiet' : ''}>
                        {item.payload.title}
                      </span>
                    </label>
                    <span className="pill">{item.payload.aisle ?? 'Pantry'}</span>
                    {model.canEdit(item) && (
                      <button
                        type="button"
                        className="action ghost"
                        onClick={() => model.trash(item)}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                ))}
            </div>
          ) : (
            <Empty>Your grocery list is clear.</Empty>
          )}
        </div>
      )}

      {tab === 'Meals' &&
        showMeals &&
        (recipes.length ? (
          <div className="split">
            {recipes.map((recipe) => (
              <section key={recipe.id} className="panel stack tight">
                <div className="line">
                  <h2 className="grow">{recipe.payload.title}</h2>
                  {recipe.payload.dayOfWeek && (
                    <span className="pill accent">{recipe.payload.dayOfWeek}</span>
                  )}
                </div>
                {(recipe.payload.ingredients?.length ?? 0) > 0 && (
                  <p className="quiet">{recipe.payload.ingredients?.join(' · ')}</p>
                )}
                <div className="line">
                  {model.canAdd && (recipe.payload.ingredients?.length ?? 0) > 0 && (
                    <button
                      type="button"
                      className="action tonal"
                      onClick={() => void sendIngredientsToGroceries(recipe)}
                    >
                      Add ingredients to Groceries
                    </button>
                  )}
                  <button type="button" className="action ghost" onClick={() => setActive(recipe)}>
                    Details
                  </button>
                </div>
              </section>
            ))}
          </div>
        ) : (
          <Empty>Plan weekly meals and push ingredients straight to Groceries.</Empty>
        ))}

      {tab === 'Wishlists' &&
        showWishlists &&
        (wishlists.length ? (
          <div className="split">
            {wishlists.map((wish) => {
              const recipientUid = wish.payload.recipientUid ?? wish.author;
              const isRecipient = recipientUid === model.uid;
              const claim = claims[wish.id];
              return (
                <section key={wish.id} className="panel stack tight">
                  <div className="line">
                    <h2 className="grow">{wish.payload.title}</h2>
                    {wish.payload.priceHint && (
                      <span className="pill tabular-nums">{wish.payload.priceHint}</span>
                    )}
                  </div>
                  {wish.payload.body && <p className="quiet">{wish.payload.body}</p>}
                  {model.space.circle ? (
                    isRecipient ? (
                      <p className="quiet">
                        Secret claim status is enforced on the server — surprises stay hidden from
                        you!
                      </p>
                    ) : claim ? (
                      <span className="pill positive">
                        Secretly claimed by {claim.claimerLabel}
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="action tonal"
                        onClick={() => void claimGift(wish)}
                      >
                        Secretly claim gift
                      </button>
                    )
                  ) : (
                    <p className="quiet">
                      Share in a Circle to enable server-enforced secret claims.
                    </p>
                  )}
                  <div className="line">
                    <button type="button" className="action ghost" onClick={() => setActive(wish)}>
                      Details
                    </button>
                    {model.canEdit(wish) && (
                      <button
                        type="button"
                        className="action ghost"
                        onClick={() => model.trash(wish)}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        ) : (
          <Empty>
            Keep gift ideas and wishlists — in a Circle, server rules hide secret claims from the
            recipient!
          </Empty>
        ))}

      <LoadMoreBar pluginId="hearth" />

      {adding && (
        <Sheet title="Add to Hearth" close={() => setAdding(false)}>
          <Form model={model} done={() => setAdding(false)} />
        </Sheet>
      )}

      {active && (
        <Sheet title={active.payload.title} close={() => setActive(undefined)}>
          {active.payload.body && <p className="whitespace-pre-wrap">{active.payload.body}</p>}
          <Related id={active.id} pluginId="hearth" />
          {model.canEdit(active) && (
            <Sharing
              item={active}
              edit={(next) => {
                setActive(next);
                void model.save(next);
              }}
            />
          )}
          {(model.space.circle || active.shared) && <Comments item={active} plugin="hearth" />}
        </Sheet>
      )}
    </div>
  );
}
