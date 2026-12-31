import { linksOf } from '@core/capture/handoff';
import { entryId } from '@core/data/documents';
import type { HandoffDraft } from '@core/plugins/types';
import { cash } from '@core/ui/cash';
import { TagInput } from '@core/ui/TagInput';
import { findMoney, findQuantity, without } from '@shared/capture';
import { useId, useState } from 'react';
import { Action, Problem } from '../../design-system/Primitives';
import { Tabs } from '../../design-system/Surface';
import {
  AISLES,
  type Amount,
  aisleFor,
  amountText,
  findUrl,
  goodsText,
  type HearthEntry,
  partsOf,
  type Recipe,
  type Row,
  readGoods,
  readPart,
  readRecipe,
  readStep,
  WEEKDAYS,
} from './engine';
import { type Model, useHearth } from './model';

type Kind = HearthEntry['kind'];
type Entry = Pick<HearthEntry, 'kind' | 'title'> & Partial<HearthEntry>;
interface Props {
  model: Model;
  item?: Row;
  draft?: HandoffDraft;
  done: () => void;
}

/** Saves the form. It stays open when the record is not complete, or changed meanwhile. */
function keep({ model, item, draft, done }: Props, entry: Entry) {
  const saved = item
    ? model.edit(item, {
        ...item,
        payload: {
          // What this form does not show stays as it is.
          ...Object.fromEntries(Object.entries(item.payload).filter(([name]) => !(name in entry))),
          ...entry,
        } as HearthEntry,
      })
    : model.add({ ...entry, links: linksOf(draft) });
  if (saved) done();
}
/** Empty fields are left out, so an old record and a new one look the same. */
const some = (text: string) => text.trim() || undefined;
const lines = (text: string) =>
  text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

/** "2 kg" as an amount. Undefined when it is something else. */
function readAmount(text: string): Amount | undefined {
  if (!text.trim()) return {};
  const found = findQuantity(text);
  return found && !without(text, found) ? found.value : undefined;
}
function GroceryForm(props: Props) {
  const { model, item } = props;
  const old = item?.payload;
  const [title, setTitle] = useState(old?.title ?? '');
  const [amount, setAmount] = useState(amountText(old ?? {}));
  const [aisle, setAisle] = useState(old?.aisle ?? 'Other');
  const [list, setList] = useState(old?.list ?? '');
  const [who, setWho] = useState(old?.for ?? '');
  const [body, setBody] = useState(old?.body ?? '');
  const [url, setUrl] = useState(old?.url ?? '');
  const id = useId();
  const read = readAmount(amount);
  const lists = [...new Set(model.items.flatMap((i) => i.payload.list ?? []))];
  const aisles = [
    ...new Set([
      ...AISLES,
      ...Object.values(model.stored.aisles ?? {}).flat(),
      ...model.items.flatMap((i) => (i.payload.kind === 'grocery' && i.payload.aisle) || []),
    ]),
  ];
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim() || !read) return;
        keep(props, {
          kind: 'grocery',
          title: title.trim(),
          qty: read.qty,
          unit: read.unit,
          aisle: some(aisle) ?? 'Other',
          list: some(list),
          for: some(who),
          url: some(url),
          body: body.trim(),
          checked: old?.checked ?? false,
        });
      }}
    >
      <label className="field">
        Grocery item
        <input
          required
          maxLength={120}
          dir="auto"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <div className="controls">
        <label className="field">
          How much
          <input
            maxLength={30}
            placeholder="2, 500 g, 1 ½ cups"
            aria-invalid={!read}
            aria-describedby={read ? undefined : `${id}-amount`}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </label>
        <label className="field">
          Aisle
          <input
            list={`${id}-aisles`}
            maxLength={40}
            value={aisle}
            onChange={(e) => setAisle(e.target.value)}
          />
        </label>
        <datalist id={`${id}-aisles`}>
          {aisles.map((a) => (
            <option key={a} value={a} />
          ))}
        </datalist>
        <label className="field">
          List or shop
          <input
            list={`${id}-lists`}
            maxLength={60}
            placeholder="Market, pharmacy…"
            value={list}
            onChange={(e) => setList(e.target.value)}
          />
        </label>
        <datalist id={`${id}-lists`}>
          {lists.map((l) => (
            <option key={l} value={l} />
          ))}
        </datalist>
        <label className="field">
          For whom
          <input maxLength={80} value={who} onChange={(e) => setWho(e.target.value)} />
        </label>
      </div>
      {!read && (
        <div id={`${id}-amount`}>
          <Problem>
            Write an amount such as 2, 500 g or 1 ½ cups. Other words fit in the note.
          </Problem>
        </div>
      )}
      <label className="field">
        Note
        <textarea
          maxLength={1000}
          dir="auto"
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
      </label>
      <label className="field">
        Link
        <input type="url" maxLength={2000} value={url} onChange={(e) => setUrl(e.target.value)} />
      </label>
      <Save label="Save grocery" ready={!!title.trim() && !!read} />
    </form>
  );
}
/** One line becomes several rows. What is shown here is what will be stored. */
function GoodsForm({ model, draft, done }: Props) {
  const [text, write] = useState(draft?.title ?? '');
  const goods = readGoods(text);
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!goods.length) return;
        model.addGoods(goods, undefined, linksOf(draft));
        done();
      }}
    >
      <label className="field">
        What do you need?
        <textarea
          dir="auto"
          maxLength={2000}
          placeholder="Milk, 6 eggs, bread"
          value={text}
          onChange={(e) => write(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            e.currentTarget.form?.requestSubmit();
          }}
        />
      </label>
      {goods.length > 0 && (
        <ul className="entries" aria-label="Will be added">
          {goods.map((good, i) => (
            <li className="entry" key={`${good.title}-${i}`}>
              <span className="entry-name">
                <strong dir="auto">{goodsText(good.title, good)}</strong>
                <small>
                  {[aisleFor(good.title, model.every), good.for && `for ${good.for}`, good.note]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </span>
            </li>
          ))}
        </ul>
      )}
      <Save
        label={goods.length > 1 ? `Add ${goods.length} things` : 'Add to the list'}
        ready={!!goods.length}
      />
    </form>
  );
}
const asText = ({ parts, steps }: Pick<Recipe, 'parts' | 'steps'>) => ({
  parts: parts.map((p) => goodsText(p.name, p, 'en')).join('\n'),
  steps: steps.map((s) => s.text).join('\n'),
});
function RecipeForm(props: Props) {
  const { item, draft } = props;
  const old = item?.payload;
  const known = old ? partsOf(old) : [];
  const [title, setTitle] = useState(old?.title ?? draft?.title ?? '');
  const [servings, setServings] = useState(old?.servings ? String(old.servings) : '');
  const [mins, setMins] = useState(old?.mins ? String(old.mins) : '');
  const [url, setUrl] = useState(old?.url ?? draft?.url ?? '');
  const [goods, setGoods] = useState(
    old?.ingredients?.join('\n') ?? asText({ parts: known, steps: [] }).parts,
  );
  const [steps, setSteps] = useState(old?.steps?.map((s) => s.text).join('\n') ?? '');
  const [day, setDay] = useState(old?.dayOfWeek ?? 'Unplanned');
  const [body, setBody] = useState(old?.body ?? draft?.body ?? '');
  const [tags, setTags] = useState(old?.tags ?? draft?.tags ?? []);
  const [pasting, paste] = useState<string>();
  const number = (text: string) => (Number(text) > 0 ? Math.round(Number(text)) : undefined);
  function take(text: string) {
    const found = readRecipe(text);
    const words = asText(found);
    if (found.title && !title.trim()) setTitle(found.title);
    if (found.servings) setServings(String(found.servings));
    if (found.mins) setMins(String(found.mins));
    if (found.url) setUrl(found.url);
    if (words.parts) setGoods(words.parts);
    if (words.steps) setSteps(words.steps);
    paste(undefined);
  }
  if (pasting !== undefined)
    return (
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          take(pasting);
        }}
      >
        <label className="field">
          The text of the recipe
          <textarea
            // biome-ignore lint/a11y/noAutofocus: opened by a press to paste right here
            autoFocus
            rows={12}
            maxLength={20_000}
            value={pasting}
            onChange={(e) => paste(e.target.value)}
          />
        </label>
        <p className="quiet">
          It is read on this device and sent nowhere. You can correct everything before you save.
        </p>
        <div className="sheet-actions">
          <Action type="submit" tone="primary" disabled={!pasting.trim()}>
            Sort it out
          </Action>
          <Action onClick={() => paste(undefined)}>Back</Action>
        </div>
      </form>
    );
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim()) return;
        const all = lines(goods);
        // A line that stayed the same keeps its identifier, so the list knows it is still the same.
        const free = [...known];
        const parts = all.map((line) => {
          const read = readPart(line, '');
          const at = free.findIndex((p) => p.name === read.name);
          const [same] = at < 0 ? [] : free.splice(at, 1);
          return {
            ...read,
            id: same?.id ?? entryId(),
            ...(same?.aisle ? { aisle: same.aisle } : {}),
          };
        });
        const before = [...(old?.steps ?? [])];
        keep(props, {
          kind: 'recipe',
          title: title.trim(),
          body: body.trim(),
          tags,
          dayOfWeek: day,
          ingredients: all,
          parts,
          steps: lines(steps).map((line) => {
            const at = before.findIndex((s) => s.text === line);
            const [same] = at < 0 ? [] : before.splice(at, 1);
            return same ?? { id: entryId(), ...readStep(line) };
          }),
          servings: number(servings),
          mins: number(mins),
          url: some(url),
        });
      }}
    >
      {!item && <Action onClick={() => paste('')}>Paste a recipe</Action>}
      <label className="field">
        Meal or recipe
        <input
          required
          maxLength={120}
          dir="auto"
          placeholder="Roast lemon chicken & greens"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <div className="controls">
        <label className="field">
          Serves
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={200}
            value={servings}
            onChange={(e) => setServings(e.target.value)}
          />
        </label>
        <label className="field">
          Minutes
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={6000}
            value={mins}
            onChange={(e) => setMins(e.target.value)}
          />
        </label>
        <label className="field">
          Usually on
          <select value={day} onChange={(e) => setDay(e.target.value)}>
            <option value="Unplanned">No usual day</option>
            {WEEKDAYS.map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
        </label>
      </div>
      <label className="field">
        Ingredients (one per line)
        <textarea
          rows={6}
          dir="auto"
          placeholder={'2 lemons\n500 g potatoes\nOlive oil'}
          value={goods}
          onChange={(e) => setGoods(e.target.value)}
        />
      </label>
      <label className="field">
        Steps (one per line)
        <textarea
          rows={6}
          dir="auto"
          placeholder={'Heat the oven\nRoast for 40 minutes'}
          value={steps}
          onChange={(e) => setSteps(e.target.value)}
        />
      </label>
      <label className="field">
        Link
        <input type="url" maxLength={2000} value={url} onChange={(e) => setUrl(e.target.value)} />
      </label>
      <TagInput value={tags} onChange={setTags} />
      <label className="field">
        Note
        <textarea
          maxLength={1000}
          dir="auto"
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
      </label>
      <Save label="Save recipe" ready={!!title.trim()} />
    </form>
  );
}
const house = 'the house';
function WishForm(props: Props) {
  const { model, item, draft } = props;
  const old = item?.payload;
  const { circle } = model.space;
  const others = circle ? model.people.filter((p) => p.uid !== model.uid) : [];
  const [title, setTitle] = useState(old?.title ?? draft?.title ?? '');
  const [price, setPrice] = useState(
    old?.priceHint ??
      (draft?.minorUnits && draft.currency ? cash(draft.minorUnits, draft.currency) : ''),
  );
  const [size, setSize] = useState(old?.size ?? '');
  const [url, setUrl] = useState(old?.url ?? draft?.url ?? '');
  const [day, setDay] = useState(old?.revealAt ?? '');
  const [body, setBody] = useState(old?.body ?? draft?.body ?? '');
  const [person, setPerson] = useState(old?.recipientUid ?? item?.author ?? model.uid);
  const [name, setName] = useState(old?.for ?? '');
  const [other, setOther] = useState(!!old?.for);
  // In a circle the server checks claims against this person, so it cannot change any more.
  const fixed = !!item && !!circle;
  // "45" alone is an amount. In "2 for 30" nobody can tell which number is the price.
  const bare = /^[\d.,'’ ]+$/.test(price.trim());
  const money = findMoney(price, model.profile.displayCurrency, { bare });
  const whom = person !== model.uid ? person : other ? (name === house ? house : 'other') : person;
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim()) return;
        keep(props, {
          kind: 'wishlist',
          title: title.trim(),
          body: body.trim(),
          recipientUid: person,
          for: other ? some(name) : undefined,
          size: some(size),
          url: some(url) ?? (item ? undefined : findUrl(body)?.value),
          priceHint: some(price),
          minor: money?.value.minorUnits,
          currency: money?.value.currency,
          revealAt: some(day),
        });
      }}
    >
      <label className="field">
        Wish
        <input
          required
          maxLength={120}
          dir="auto"
          placeholder="Ceramic pour-over kettle"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      {fixed && person !== model.uid ? (
        <p className="quiet">
          For {model.people.find((p) => p.uid === person)?.label ?? 'a former member'}. This stays
          as it is, so that secrets stay safe.
        </p>
      ) : (
        <div className="controls">
          <label className="field">
            Who is it for?
            <select
              value={whom}
              onChange={({ target: { value } }) => {
                const free = value === 'other' || value === house;
                setOther(free);
                setName(value === house ? house : '');
                setPerson(free ? model.uid : value);
              }}
            >
              <option value={model.uid}>For me</option>
              {!fixed &&
                others.map((p) => (
                  <option key={p.uid} value={p.uid}>
                    {p.label}
                  </option>
                ))}
              <option value={house}>The house</option>
              <option value="other">Someone else</option>
            </select>
          </label>
          {whom === 'other' && (
            <label className="field">
              Name
              <input
                maxLength={80}
                placeholder="Ida"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
          )}
        </div>
      )}
      <div className="controls">
        <label className="field">
          Price
          <input
            maxLength={40}
            placeholder="About 45 €"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
          />
        </label>
        <label className="field">
          Size or colour
          <input maxLength={80} value={size} onChange={(e) => setSize(e.target.value)} />
        </label>
        <label className="field">
          Its day
          <input type="date" value={day} onChange={(e) => setDay(e.target.value)} />
        </label>
      </div>
      <label className="field">
        Link
        <input type="url" maxLength={2000} value={url} onChange={(e) => setUrl(e.target.value)} />
      </label>
      <label className="field">
        Note
        <textarea
          maxLength={1000}
          dir="auto"
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
      </label>
      <Save label="Save wish" ready={!!title.trim()} />
    </form>
  );
}
function Save({ label, ready }: { label: string; ready: boolean }) {
  return (
    <div className="sheet-actions">
      <Action type="submit" tone="primary" disabled={!ready}>
        {label}
      </Action>
    </div>
  );
}

const names = { grocery: 'Groceries', recipe: 'Recipe', wishlist: 'Wish' } as const;
const partOf = { grocery: 'groceries', recipe: 'meals', wishlist: 'wishlists' } as const;
type Name = (typeof names)[Kind];
export function Form({ start, ...props }: Props & { start?: Kind }) {
  const { model, item, draft } = props;
  const open = (Object.keys(names) as Kind[]).filter((k) => model.on(partOf[k]));
  const guess = draft?.minorUnits || draft?.url ? 'wishlist' : open[0];
  const [chosen, choose] = useState<Kind | undefined>(item?.payload.kind ?? start ?? guess);
  const kind = item ? item.payload.kind : chosen && open.includes(chosen) ? chosen : open[0];
  if (!kind) return <p>Every part of this module is hidden. Your records are safe.</p>;
  return (
    <>
      {!item && open.length > 1 && (
        <Tabs
          values={open.map((k) => names[k])}
          value={names[kind]}
          set={(name: Name) => choose(open.find((k) => names[k] === name))}
        />
      )}
      {kind === 'recipe' ? (
        <RecipeForm {...props} />
      ) : kind === 'wishlist' ? (
        <WishForm {...props} />
      ) : item ? (
        <GroceryForm {...props} />
      ) : (
        <GoodsForm {...props} />
      )}
    </>
  );
}
export function Capture({ onComplete, draft }: { onComplete: () => void; draft?: HandoffDraft }) {
  return <Form model={useHearth()} draft={draft} done={onComplete} />;
}
