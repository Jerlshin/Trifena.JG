import { useHandoff } from '@core/capture/handoff';
import { entryId } from '@core/data/documents';
import { Tip } from '@core/guide/Tip';
import { useShellStore } from '@core/state/shellStore';
import { cash } from '@core/ui/cash';
import {
  createMoney,
  formatMinorToPlainDecimal,
  ISO_4217_CURRENCIES,
  parseAmountInput,
} from '@shared/money/minorUnits';
import { ExternalLink } from 'lucide-react';
import { useState } from 'react';
import { QuickAdd } from '../../design-system/Fields';
import { Action } from '../../design-system/Primitives';
import { type Gift, giftsOf, webAddress, withGifts } from './engine';
import { type Friend, type Friends, keepInMine } from './store';

const states = { idea: 'Idea', bought: 'Bought', given: 'Given' } as const;

function GiftForm({
  gift,
  model,
  friend,
  save,
  remove,
  close,
}: {
  gift: Gift;
  model: Friends;
  friend: Friend;
  save: (gift: Gift) => void;
  remove: () => void;
  close: () => void;
}) {
  const hand = useHandoff('people');
  const [text, setText] = useState(gift.text);
  const [state, setState] = useState(gift.state);
  const [currency, setCurrency] = useState(gift.currency ?? model.profile.displayCurrency);
  const [price, setPrice] = useState(
    gift.minor === undefined || !gift.currency
      ? ''
      : formatMinorToPlainDecimal(createMoney(gift.minor, gift.currency)),
  );
  const [url, setUrl] = useState(gift.url ?? '');
  const [occasion, setOccasion] = useState(gift.occasion ?? '');
  const [year, setYear] = useState(gift.year ? String(gift.year) : '');
  const amount = () => {
    try {
      return price.trim() ? parseAmountInput(price, currency).minorUnits : undefined;
    } catch {
      return null;
    }
  };
  const minor = amount();
  const link = url.trim() ? webAddress(url.trim()) : undefined;
  const wrong = minor === null || (url.trim() !== '' && !link);
  const next: Gift = {
    id: gift.id,
    text: text.trim(),
    state,
    ...(typeof minor === 'number' ? { minor, currency } : {}),
    ...(link ? { url: link } : {}),
    ...(occasion.trim() ? { occasion: occasion.trim() } : {}),
    ...(year ? { year: Number(year) } : {}),
  };
  const { title, tags } = friend.item.payload;
  const draft = {
    title: next.text,
    url: next.url,
    minorUnits: next.minor,
    currency: next.currency,
  };
  // What is meant as a surprise leaves this space only when nobody else reads the other place.
  const wish = model.mine ? hand('hearth', { ...draft, body: `For ${title}` }) : undefined;
  const expense = model.mine
    ? hand('money', { ...draft, title: `${next.text} for ${title}`, tags }, friend.item)
    : undefined;
  return (
    <form
      className="leaf plain"
      aria-label={`Gift: ${gift.text}`}
      onSubmit={(e) => {
        e.preventDefault();
        if (next.text && !wrong) save(next);
      }}
    >
      <label className="field">
        Gift
        <input required maxLength={120} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <fieldset className="filters">
        <legend className="sr-only">State</legend>
        {(Object.keys(states) as Gift['state'][]).map((key) => (
          <Action
            key={key}
            aria-pressed={state === key}
            onClick={() => {
              setState(key);
              if (key === 'given' && !year) setYear(model.today.slice(0, 4));
            }}
          >
            {states[key]}
          </Action>
        ))}
      </fieldset>
      <div className="controls">
        <label className="field">
          Price
          <input
            inputMode="decimal"
            value={price}
            aria-invalid={minor === null}
            onChange={(e) => setPrice(e.target.value)}
          />
        </label>
        <label className="field">
          Currency
          <select value={currency} onChange={(e) => setCurrency(e.target.value)}>
            {Object.keys(ISO_4217_CURRENCIES).map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label className="field">
          Occasion
          <input
            maxLength={60}
            placeholder="Birthday"
            value={occasion}
            onChange={(e) => setOccasion(e.target.value)}
          />
        </label>
        <label className="field">
          Year
          <input
            type="number"
            inputMode="numeric"
            min={1900}
            max={2200}
            value={year}
            onChange={(e) => setYear(e.target.value)}
          />
        </label>
      </div>
      <label className="field">
        Link
        <input maxLength={500} value={url} onChange={(e) => setUrl(e.target.value)} />
      </label>
      {wrong && (
        <p className="quiet">
          {minor === null
            ? 'Please check the price.'
            : 'The link does not look like a web address.'}
        </p>
      )}
      <div className="line">
        <Action type="submit" tone="primary" disabled={!next.text || wrong}>
          Save gift
        </Action>
        <Action onClick={close}>Cancel</Action>
        {wish && <Action onClick={wish}>Add to wishes</Action>}
        {expense && <Action onClick={expense}>Add expense</Action>}
        <Action tone="ghost" onClick={remove}>
          Remove
        </Action>
      </div>
    </form>
  );
}

/** Ideas all year, and what was given before. In a circle an idea goes to Mine unless one says no. */
export function Gifts({ model, friend }: { model: Friends; friend: Friend }) {
  const { item } = friend;
  const { title } = item.payload;
  const gifts = giftsOf(item.payload);
  const editable = model.canEdit(item);
  const [editing, edit] = useState<string>();
  const [mine, setMine] = useState(true);
  const [showing, show] = useState(false);
  const elsewhere = !model.mine;
  const open = gifts.filter((g) => g.state !== 'given');
  const given = gifts
    .filter((g) => g.state === 'given')
    .sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
  if (!gifts.length && !editable && !elsewhere) return null;
  const last = Number(model.today.slice(0, 4)) - 1;
  const lately = given.filter((g) => g.year === last).map((g) => g.text);
  const store = (next: Gift[], say?: string) => model.update(item, withGifts(next), say);
  async function add(text: string) {
    const gift: Gift = { id: entryId(), text, state: 'idea' };
    if (!elsewhere || !mine) return void store([...gifts, gift]);
    const { pushToast } = useShellStore.getState();
    const { repo, uid, profile, registry } = model;
    const manifest = registry.getById('people');
    const result = await keepInMine(
      { repo, uid, timezone: profile.timezone, manifest },
      title,
      gift,
    );
    if (result.ok)
      pushToast({ message: result.label, undoLabel: 'Undo', onUndo: () => result.undo?.() });
    else pushToast({ message: result.why, tone: 'warning' });
  }
  const row = (g: Gift) =>
    editing === g.id ? (
      <GiftForm
        key={g.id}
        gift={g}
        model={model}
        friend={friend}
        close={() => edit(undefined)}
        save={(next) => {
          if (store(gifts.map((x) => (x.id === g.id ? next : x)))) edit(undefined);
        }}
        remove={() => {
          edit(undefined);
          store(
            gifts.filter((x) => x.id !== g.id),
            `${g.text} removed`,
          );
        }}
      />
    ) : (
      <div key={g.id} className="entry">
        <button
          type="button"
          className="entry-name"
          disabled={!editable}
          onClick={() => edit(g.id)}
        >
          <strong>{g.text}</strong>
          <small>
            {[
              g.state === 'given' ? (g.year ?? 'Given') : states[g.state],
              g.occasion,
              g.minor !== undefined && g.currency && cash(g.minor, g.currency),
            ]
              .filter(Boolean)
              .join(' · ')}
          </small>
        </button>
        {g.url && webAddress(g.url) && (
          <a
            className="action ghost"
            href={webAddress(g.url)}
            target="_blank"
            rel="noopener noreferrer"
            referrerPolicy="no-referrer"
            aria-label={`Open the page of ${g.text}`}
          >
            <ExternalLink size={16} aria-hidden="true" />
          </a>
        )}
        {editable && g.state !== 'given' && (
          <Action
            tone="tonal"
            aria-label={`${g.text} was ${g.state === 'idea' ? 'bought' : 'given'}`}
            onClick={() =>
              store(
                gifts.map((x) =>
                  x.id !== g.id
                    ? x
                    : g.state === 'idea'
                      ? { ...x, state: 'bought' }
                      : { ...x, state: 'given', year: Number(model.today.slice(0, 4)) },
                ),
                `${g.text} · ${g.state === 'idea' ? 'bought' : 'given'}`,
              )
            }
          >
            {g.state === 'idea' ? 'Bought' : 'Given'}
          </Action>
        )}
      </div>
    );
  return (
    <section className="record-block" aria-label="Gifts">
      <Tip about="people.gifts" name="gifts">
        <h3 className="eyebrow">Gifts</h3>
      </Tip>
      {lately.length > 0 && <p className="gift-memory">Last year: {lately.join(', ')}.</p>}
      {open.length > 0 && <div className="entries">{open.map(row)}</div>}
      {(editable || elsewhere) && (
        <>
          <QuickAdd
            label="New gift idea"
            placeholder="A small thing they mentioned…"
            add={(t) => void add(t)}
          />
          {elsewhere ? (
            <label className="check-line quiet gift-privacy">
              <input
                type="checkbox"
                checked={mine || !editable}
                disabled={!editable}
                onChange={(e) => setMine(e.target.checked)}
              />
              <span>
                {model.space.circle ? 'People in this circle' : 'Others'} can read this list. Keep
                new ideas in Mine
              </span>
            </label>
          ) : (
            item.shared && (
              <p className="quiet gift-privacy">
                This page is shared, so others can read these ideas too.
              </p>
            )
          )}
        </>
      )}
      {given.length > 0 && (
        <details className="disclosure" onToggle={(e) => show(e.currentTarget.open)}>
          <summary>Given before ({given.length})</summary>
          {showing && <div className="entries">{given.map(row)}</div>}
        </details>
      )}
    </section>
  );
}
