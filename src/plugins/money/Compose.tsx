import { Tip } from '@core/guide/Tip';
import type { HandoffDraft } from '@core/plugins/types';
import { cash } from '@core/ui/cash';
import { TagInput } from '@core/ui/TagInput';
import { formatLocalDate as format, isValidLocalDate } from '@shared/dates/localDate';
import {
  applyFx,
  describeRate,
  type FxSnapshot,
  impliedRate,
  manualRate,
  sameCurrency,
  snapshotRate,
} from '@shared/money/fx';
import {
  createMoney,
  formatMinorToPlainDecimal,
  ISO_4217_CURRENCIES,
  type MoneyAmount,
  parseAmountInput,
} from '@shared/money/minorUnits';
import { ChevronDown, Wallet as Purse } from 'lucide-react';
import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { Skeleton } from '../../design-system/Primitives';
import { Sheet, Tabs } from '../../design-system/Surface';
import { groups } from './categories';
import {
  type Entry,
  incomeCategories,
  type Method,
  type Posted,
  shareOut,
  type Wallet,
  walletTypes,
} from './engine';
import { cash as shown } from './figures';
import { filedAs, guess } from './guess';
import { CategoryIcon } from './icons';
import { noteOf, withSource } from './post';
import { type Money, nameOf, useMoney } from './useMoney';

export function readAmount(text: string, currency: string): MoneyAmount | null {
  try {
    return text.trim() ? parseAmountInput(text, currency) : null;
  } catch {
    return null;
  }
}
export const plainAmount = (minorUnits: number, currency: string) =>
  formatMinorToPlainDecimal(createMoney(Math.abs(minorUnits), currency));

export function CurrencySelect({
  value,
  set,
  label = 'Currency',
  disabled,
}: {
  value: string;
  set: (v: string) => void;
  label?: string;
  disabled?: boolean;
}) {
  return (
    <label className="field">
      {label}
      <select value={value} disabled={disabled} onChange={(e) => set(e.target.value)}>
        {Object.values(ISO_4217_CURRENCIES).map((c) => (
          <option key={c.code} value={c.code}>
            {c.code} · {c.name}
          </option>
        ))}
      </select>
    </label>
  );
}
export const typeLabel = (type: Wallet['type']) => (type === 'Liability' ? 'Loan or debt' : type);
export function TypeSelect({
  value,
  set,
  loans = true,
}: {
  value: Wallet['type'];
  set: (v: Wallet['type']) => void;
  loans?: boolean;
}) {
  return (
    <label className="field">
      Type
      <select value={value} onChange={(e) => set(e.target.value as Wallet['type'])}>
        {walletTypes
          .filter((t) => loans || t !== 'Liability')
          .map((t) => (
            <option key={t} value={t}>
              {typeLabel(t)}
            </option>
          ))}
      </select>
    </label>
  );
}
export function NewWallet({ model, done }: { model: Money; done?: () => void }) {
  const [title, name] = useState('');
  const [currency, code] = useState(model.home);
  const [type, kind] = useState<Wallet['type']>('Bank');
  const [text, set] = useState('');
  const [error, fail] = useState('');
  const loan = type === 'Liability';
  const read = text.trim() ? readAmount(text, currency) : createMoney(0, currency);
  // Money owed is kept below zero, so paying it back brings it up to nothing.
  const opening =
    read && createMoney(loan ? -Math.abs(read.minorUnits) : read.minorUnits, currency);
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!opening) return;
    const problem = model.openWallet(
      {
        kind: 'wallet',
        title: title.trim(),
        type,
        currency,
        archived: false,
        ...(loan ? { signed: true as const } : {}),
      },
      opening,
    );
    if (problem) fail(problem);
    else done?.();
  }
  return (
    <form className="stack accounts" onSubmit={submit}>
      <label className="field">
        Wallet name
        <input
          required
          maxLength={60}
          placeholder={loan ? 'Car loan' : 'Everyday account'}
          value={title}
          onChange={(e) => name(e.target.value)}
        />
      </label>
      <div className="split">
        <TypeSelect value={type} set={kind} />
        <CurrencySelect value={currency} set={code} />
      </div>
      <label className="field">
        {loan ? 'How much do you owe?' : 'Balance today'}
        <input
          inputMode="decimal"
          placeholder="0"
          value={text}
          onChange={(e) => set(e.target.value)}
        />
      </label>
      {opening && opening.minorUnits !== 0 && (
        <p className="quiet">
          {loan
            ? `Starts with ${cash(-opening.minorUnits, currency)} to pay back`
            : `Starts at ${cash(opening.minorUnits, currency)}`}
        </p>
      )}
      {error && (
        <p className="problem" role="alert">
          {error}
        </p>
      )}
      <div className="form-end">
        <button type="submit" className="action primary" disabled={!title.trim() || !opening}>
          Add wallet
        </button>
      </div>
    </form>
  );
}

const kinds = ['Expense', 'Income', 'Transfer', 'Refund'] as const;
type Kind = (typeof kinds)[number];
const personally = 'personal';
const kindOf = (e?: Pick<Entry, 'kind' | 'amount'>): Kind => {
  if (e?.kind === 'income') return 'Income';
  if (e?.kind === 'transfer') return 'Transfer';
  return e?.kind === 'expense' && e.amount > 0 ? 'Refund' : 'Expense';
};
export interface Start {
  title: string;
  category: string;
  wallet: string;
  amount: number;
  currency: string;
  /** The amount changes each time, so the field is selected and ready to be typed over. */
  about?: boolean;
  income?: boolean;
}
/** One form for new entries, corrections and bills. What it shows is exactly what gets posted. */
export function Compose({
  model,
  done,
  prior,
  start,
  draft,
  into,
  post,
}: {
  model: Money;
  done: (id?: string) => void;
  prior?: Posted;
  start?: Start;
  /** Handed over by another room. */
  draft?: HandoffDraft;
  /** Opens as a transfer to this wallet, such as a loan. */
  into?: string;
  post?: (entry: Entry) => string | undefined;
}) {
  const { people, open: wallets, uid, table, today, live, book } = model;
  // A correction stays in the currency its totals were recorded in, or its rate would be lost.
  const home = prior?.home ?? model.home;
  const circle = !!model.space.circle;
  const from = prior ?? start;
  const given = draft?.minorUnits;
  const [kind, choose] = useState<Kind>(
    into ? 'Transfer' : start?.income ? 'Income' : given && given < 0 ? 'Refund' : kindOf(prior),
  );
  const paper = prior?.foreign ?? from;
  const [code, setCode] = useState(paper?.currency ?? draft?.currency);
  const [text, setText] = useState(
    paper
      ? plainAmount(paper.amount, paper.currency)
      : given
        ? plainAmount(given, draft?.currency ?? home)
        : '',
  );
  const memo = noteOf(prior?.note);
  const source =
    memo.from ?? (draft?.from?.uri ? { label: draft.from.label, uri: draft.from.uri } : undefined);
  const [title, name] = useState(from?.title ?? draft?.title ?? '');
  const [note, write] = useState(
    prior ? memo.text : [draft?.body, draft?.url].filter(Boolean).join('\n'),
  );
  const [tags, setTags] = useState<string[]>(prior?.tags ?? draft?.tags ?? []);
  const [day, date] = useState<string>(prior?.day ?? draft?.day ?? today);
  const [filed, file] = useState(from?.category);
  const [picked, pickWallet] = useState(
    from ? from.wallet || (prior?.split ? personally : undefined) : undefined,
  );
  const [toId, pickTarget] = useState(prior?.toWallet ?? into ?? '');
  const [choosing, look] = useState<'wallet' | 'category'>();
  const [charged, override] = useState(
    prior?.foreign
      ? plainAmount(prior.amount, prior.currency)
      : prior?.toWallet && prior.toCurrency !== prior.currency
        ? plainAmount(prior.toAmount ?? 0, prior.toCurrency ?? home)
        : '',
  );
  const [manual, typeRate] = useState('');
  const [payer, pay] = useState(prior?.split?.paidBy ?? uid);
  const [method, by] = useState<Method>(prior?.split ? 'Exact' : 'Equal');
  const [members, include] = useState<string[]>(
    prior?.split ? Object.keys(prior.split.shares) : people.map((p) => p.uid),
  );
  const [weights, weigh] = useState<Record<string, string>>(
    Object.fromEntries(
      Object.entries(prior?.split?.shares ?? {}).map(([id, v]) => [
        id,
        plainAmount(v, prior?.currency ?? home),
      ]),
    ),
  );
  const [error, fail] = useState('');
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => {
    first.current?.focus();
    if (start?.about || start?.amount) first.current?.select();
  }, []);

  const income = kind === 'Income';
  const moving = kind === 'Transfer';
  const [opened] = useState(() => new Date().toISOString());
  const known = useMemo(
    () =>
      guess(
        live,
        wallets.map((w) => w.id),
        {
          title,
          kind: income ? 'income' : moving ? 'transfer' : 'expense',
          at: opened,
          tz: model.profile.timezone,
        },
      ),
    [live, wallets, title, income, moving, opened, model.profile.timezone],
  );
  const lastCost = live.find((e) => e.kind === 'expense');
  // In a circle the last cost says whether people pay themselves or from a shared wallet.
  const asLast = circle && !income && !moving && (!wallets.length || !lastCost?.wallet);
  const walletId = picked ?? (asLast ? personally : (known.wallet ?? wallets[0]?.id ?? ''));
  const wallet = wallets.find((w) => w.id === walletId);
  const personal = circle && !wallet && !income && !moving;
  const target =
    wallets.find((w) => w.id === toId && w !== wallet) ?? wallets.find((w) => w !== wallet);
  const native = personal ? (code ?? home) : (wallet?.payload.currency ?? home);
  const currency = moving ? native : (code ?? native);
  const category =
    filed ?? (known.by === 'last' ? filedAs(title, income ? 'income' : 'expense') : known.category);
  // Nothing is known yet, so the first entry shows what there is to choose from.
  const [folded, fold] = useState(false);
  const fresh = !live.some((e) => e.kind === (income ? 'income' : 'expense'));
  const categories = choosing === 'category' || (!category && !folded && !choosing && fresh);

  const typed = readAmount(text, currency);
  function rate(a: string, b: string): FxSnapshot | null {
    if (a === b) return sameCurrency(isValidLocalDate(day) ? day : today);
    // The rate of that day stays, unless the day itself is what is being corrected.
    if (prior && prior.day === day) {
      if (prior.foreign && a === prior.foreign.currency && b === prior.currency)
        return prior.foreign.fx;
      if (a === prior.currency && b === prior.home) return prior.fx;
    }
    return (table && snapshotRate(table, a, b)) ?? manualRate(manual, false, day);
  }
  const abroad = !moving && currency !== native;
  const abroadRate = abroad ? rate(currency, native) : null;
  const other = moving ? (target?.payload.currency ?? native) : native;
  const stated = other === currency ? null : readAmount(charged, other);
  const amount: MoneyAmount | null = !typed
    ? null
    : abroad
      ? (stated ?? (abroadRate ? applyFx(typed, native, abroadRate) : null))
      : typed;
  const homeRate = rate(native, home);
  const acrossRate = moving ? rate(native, other) : null;
  const arriving =
    moving && target && typed
      ? (stated ?? (acrossRate ? applyFx(typed, other, acrossRate) : null))
      : null;
  const missing =
    abroad && !amount && typed && !abroadRate
      ? ([currency, native] as const)
      : moving && typed && !arriving
        ? ([native, other] as const)
        : !homeRate
          ? ([native, home] as const)
          : null;
  const inputs = Object.fromEntries(
    members.map((id) => [
      id,
      method === 'Exact'
        ? (readAmount(weights[id] ?? '', native)?.minorUnits ?? 0)
        : Number(weights[id] || 0),
    ]),
  );
  const shares =
    personal && amount ? shareOut(amount.minorUnits, native, members, method, inputs) : null;
  const future = isValidLocalDate(day) && day > today;
  const ready =
    !!amount &&
    amount.minorUnits > 0 &&
    !!homeRate &&
    isValidLocalDate(day) &&
    (personal ? !!shares : !!wallet) &&
    (!moving || (!!arriving && arriving.minorUnits > 0));

  /** Another amount was not charged what the last one was. */
  function retype(next: string) {
    setText(next);
    if (charged) override('');
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready || !amount || !homeRate || !typed || !isValidLocalDate(day)) return;
    const sign = income || kind === 'Refund' ? 1 : -1;
    const signed = createMoney(sign * amount.minorUnits, native);
    const filing = moving ? '' : category || 'Other';
    // What was not corrected keeps the exact figures it had, not ones worked out again.
    const same =
      prior?.amount === signed.minorUnits && prior.currency === native && prior.day === day;
    const memoText = withSource(note, source);
    const entry: Entry = {
      ...model.stamp(),
      kind: income ? 'income' : moving ? 'transfer' : 'expense',
      day,
      title: (title.trim() || (moving ? 'Transfer' : filing)).slice(0, 140),
      category: filing,
      wallet: personal ? '' : (wallet?.id ?? ''),
      currency: native,
      amount: signed.minorUnits,
      home,
      homeAmount: same ? prior.homeAmount : applyFx(signed, home, homeRate).minorUnits,
      fx: homeRate,
      ...(abroad
        ? {
            foreign: {
              currency,
              amount: sign * typed.minorUnits,
              fx:
                (stated && !(same && prior.foreign?.amount === sign * typed.minorUnits)
                  ? impliedRate(typed, amount, day)
                  : abroadRate) ?? homeRate,
            },
          }
        : {}),
      ...(moving && target && arriving
        ? { toWallet: target.id, toAmount: arriving.minorUnits, toCurrency: other }
        : {}),
      ...(personal && shares ? { split: { paidBy: payer, shares } } : {}),
      ...(memoText ? { note: memoText } : {}),
      ...(tags.length ? { tags: tags.slice(0, 10) } : {}),
    };
    if (post) {
      const id = post(entry);
      if (id) done(id);
      else fail('This could not be saved. The bill may have changed meanwhile.');
      return;
    }
    const id = prior ? model.correct(prior, entry) : model.commit(crypto.randomUUID(), entry);
    if (!prior) model.tell(id, entry);
    done(id);
  }
  const offered = income
    ? [
        ...new Set([
          ...incomeCategories,
          ...live.filter((e) => e.kind === 'income').map((e) => e.category),
        ]),
      ]
        .filter(Boolean)
        .map((n) => ({ name: n, icon: 'dots', group: 'Income' as const }))
    : book.list;
  const icon = income ? undefined : book.of(category ?? 'Other').icon;
  const chosen = category ? (income ? category : book.of(category).name) : 'Other';
  const recent = useMemo(
    () => [
      ...new Map(
        live.filter((e) => e.kind === 'expense' && e.title).map((e) => [e.title, e]),
      ).keys(),
    ],
    [live],
  );
  const offerKinds = kinds.filter(
    (k) => (k !== 'Transfer' || wallets.length > 1) && (k !== 'Income' || wallets.length > 0),
  );
  return (
    <form className="stack accounts" onSubmit={submit}>
      {!post && (
        <Tabs
          values={offerKinds}
          value={kind}
          set={(k) => {
            choose(k);
            file(undefined);
            look(undefined);
            if (k !== 'Expense' && k !== 'Refund' && picked === personally) pickWallet(undefined);
          }}
        />
      )}
      <div className="amount-line">
        <label className="field">
          Amount
          <input
            ref={first}
            className="amount"
            inputMode="decimal"
            autoComplete="off"
            enterKeyHint="done"
            placeholder="0"
            value={text}
            onChange={(e) => retype(e.target.value)}
          />
        </label>
        <CurrencySelect
          value={currency}
          set={(next) => {
            setCode(next);
            override('');
          }}
          disabled={moving}
        />
      </div>
      <p className="quiet" aria-live="polite">
        {typed
          ? `Reads as ${cash(typed.minorUnits, currency)}`
          : text.trim()
            ? 'Use digits with one decimal mark, or a sum like 12.50 + 4'
            : 'You can type a sum, like 12.50 + 4'}
        {amount && native !== home && homeRate
          ? ` · about ${cash(applyFx(amount, home, homeRate).minorUnits, home)}`
          : ''}
        {kind === 'Refund' ? ' · lowers what its category cost' : ''}
      </p>
      <div className="chips">
        <button
          type="button"
          className="action chip"
          aria-expanded={choosing === 'wallet'}
          onClick={() => look(choosing === 'wallet' ? undefined : 'wallet')}
        >
          <Purse size={16} aria-hidden="true" />
          <span className="sr-only">
            {personal ? 'Paid by' : income || kind === 'Refund' ? 'Into' : 'From'}{' '}
          </span>
          {personal
            ? `${nameOf(model, payer)} paid, split`
            : (wallet?.payload.title ?? 'No wallet yet')}
          <ChevronDown size={14} aria-hidden="true" />
        </button>
        {!moving && (
          <button
            type="button"
            className="action chip"
            aria-expanded={categories}
            onClick={() => {
              fold(true);
              look(categories ? undefined : 'category');
            }}
          >
            {icon && <CategoryIcon name={icon} size={16} />}
            <span className="sr-only">Category </span>
            {chosen}
            <ChevronDown size={14} aria-hidden="true" />
          </button>
        )}
      </div>
      {choosing === 'wallet' && (
        <fieldset className="stack tight">
          <legend className="quiet">{income || kind === 'Refund' ? 'Into' : 'From'}</legend>
          <div className="chips">
            {wallets.map((w) => (
              <button
                key={w.id}
                type="button"
                className="action"
                aria-pressed={w === wallet}
                onClick={() => {
                  pickWallet(w.id);
                  if (code && code === wallet?.payload.currency) setCode(undefined);
                  override('');
                  look(undefined);
                }}
              >
                {w.payload.title} · {shown(model.balances[w.id] ?? 0, w.payload.currency)}
              </button>
            ))}
            {circle && !income && !moving && (
              <button
                type="button"
                className="action"
                aria-pressed={personal}
                onClick={() => {
                  pickWallet(personally);
                  look(undefined);
                }}
              >
                Someone paid, split between us
              </button>
            )}
          </div>
        </fieldset>
      )}
      {categories && !moving && (
        <fieldset className="stack tight">
          <legend className="quiet">Category</legend>
          {(income ? (['Income'] as const) : groups).map((group) => (
            <div className="stack tight" key={group}>
              {!income && <span className="eyebrow">{group}</span>}
              <div className="chips">
                {offered
                  .filter((c) => c.group === group)
                  .map((c) => (
                    <button
                      type="button"
                      className="action"
                      key={c.name}
                      aria-pressed={!!category && chosen === c.name}
                      onClick={() => {
                        file(c.name);
                        fold(true);
                        look(undefined);
                      }}
                    >
                      {!income && <CategoryIcon name={c.icon} size={16} />}
                      {c.name}
                    </button>
                  ))}
              </div>
            </div>
          ))}
        </fieldset>
      )}
      {moving && (
        <label className="field">
          To
          <select value={target?.id ?? ''} onChange={(e) => pickTarget(e.target.value)}>
            {wallets
              .filter((w) => w !== wallet)
              .map((w) => (
                <option key={w.id} value={w.id}>
                  {w.payload.title} · {w.payload.currency}
                </option>
              ))}
          </select>
        </label>
      )}
      {other !== currency && (
        <Tip about="money.rates" name="the rate of the day">
          <label className="field">
            {moving ? `Arrives in ${other}` : `Charged in ${native}`}
            <input
              inputMode="decimal"
              value={charged}
              placeholder={
                moving
                  ? arriving
                    ? cash(arriving.minorUnits, other)
                    : ''
                  : amount
                    ? cash(amount.minorUnits, native)
                    : ''
              }
              onChange={(e) => override(e.target.value)}
            />
            <span className="quiet">
              {abroadRate
                ? `${describeRate(abroadRate, currency, native)} on ${abroadRate.fxDate}. `
                : ''}
              Enter the amount on your statement if it differs.
            </span>
          </label>
        </Tip>
      )}
      {missing && model.asked && (
        <label className="field">
          No saved rate yet. How many {missing[1]} is 1 {missing[0]}?
          <input inputMode="decimal" value={manual} onChange={(e) => typeRate(e.target.value)} />
        </label>
      )}
      <div className="split">
        {!moving && (
          <label className="field">
            {income ? 'From whom' : 'What for'}
            <input
              maxLength={120}
              placeholder={income ? 'July salary' : 'Market on Saturday'}
              value={title}
              onChange={(e) => name(e.target.value)}
            />
          </label>
        )}
        <label className="field">
          Date
          <input type="date" value={day} onChange={(e) => date(e.target.value)} />
        </label>
      </div>
      {future && isValidLocalDate(day) && (
        <p className="quiet">
          {format(day)} is still to come. It counts from now on. For something that repeats, a bill
          may suit better.
        </p>
      )}
      {!moving && !prior && !post && !title && recent.length > 0 && (
        <fieldset className="chips" aria-label="Lately">
          {recent.slice(0, 4).map((label) => (
            <button key={label} type="button" className="action ghost" onClick={() => name(label)}>
              {label}
            </button>
          ))}
        </fieldset>
      )}
      <details open={!!(prior?.note || prior?.tags?.length || draft?.body || draft?.tags?.length)}>
        <summary className="quiet">Memo and tags</summary>
        <div className="stack tight">
          <label className="field">
            Memo
            <input
              maxLength={300}
              placeholder="Something to remember about it"
              value={note}
              onChange={(e) => write(e.target.value)}
            />
          </label>
          <TagInput
            label="Tags"
            placeholder="lisbon, reimbursable…"
            value={tags}
            onChange={setTags}
          />
          <p className="quiet">Entries with the same tag add up, for a trip or a project.</p>
        </div>
      </details>
      {source && <p className="quiet">From {source.label}</p>}
      {personal && (
        <fieldset className="stack">
          <legend className="quiet">Split</legend>
          <div className="split">
            <label className="field">
              Paid by
              <select value={payer} onChange={(e) => pay(e.target.value)}>
                {people.map((p) => (
                  <option key={p.uid} value={p.uid}>
                    {nameOf(model, p.uid)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Method
              <select
                value={method}
                onChange={(e) => {
                  by(e.target.value as Method);
                  weigh({});
                }}
              >
                {['Equal', 'Shares', 'Percent', 'Exact'].map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </label>
          </div>
          {people.map((p) => {
            const on = members.includes(p.uid);
            return (
              <div className="line" key={p.uid}>
                <label className="line grow">
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() =>
                      include(on ? members.filter((m) => m !== p.uid) : [...members, p.uid])
                    }
                  />
                  {nameOf(model, p.uid)}
                </label>
                {on && method !== 'Equal' && (
                  <input
                    className="input narrow"
                    inputMode="decimal"
                    aria-label={`${method} for ${p.label}`}
                    value={weights[p.uid] ?? ''}
                    onChange={(e) => weigh({ ...weights, [p.uid]: e.target.value })}
                  />
                )}
                <strong>{on && shares ? cash(shares[p.uid] ?? 0, native) : '–'}</strong>
              </div>
            );
          })}
          {amount && !shares && (
            <p className="quiet">
              {method === 'Percent'
                ? 'Whole percentages need to add up to 100.'
                : method === 'Exact'
                  ? `The parts need to add up to ${cash(amount.minorUnits, native)}.`
                  : 'Choose at least one person.'}
            </p>
          )}
        </fieldset>
      )}
      {error && (
        <p className="problem" role="alert">
          {error}
        </p>
      )}
      <div className="form-end">
        <button type="submit" className="action primary" disabled={!ready}>
          {prior
            ? 'Post correction'
            : start?.income
              ? 'Save income'
              : post
                ? 'Post payment'
                : `Save ${kind.toLowerCase()}`}
        </button>
      </div>
    </form>
  );
}
export function Capture({ onComplete, draft }: { onComplete: () => void; draft?: HandoffDraft }) {
  const model = useMoney(['wallet']);
  // A guess needs the ledger, and a form that changes its mind while someone types is worse than
  // one that opens a moment later.
  if (!model.ready || !model.loaded)
    return <Skeleton shape="widget" label="Opening your wallets…" />;
  if (!model.space.circle && !model.open.length)
    return (
      <>
        <p>
          Where is your money today? Add one place, and you can write down spending right after.
        </p>
        <NewWallet model={model} />
      </>
    );
  return <Compose model={model} draft={draft} done={() => onComplete()} />;
}
export function ComposeSheet({
  title,
  ...props
}: Parameters<typeof Compose>[0] & { title: string }) {
  return (
    <Sheet stowable title={title} close={() => props.done()}>
      <Compose {...props} />
    </Sheet>
  );
}
