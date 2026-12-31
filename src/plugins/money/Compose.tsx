import { cash } from '@core/ui/cash';
import { TagInput } from '@core/ui/TagInput';
import { isValidLocalDate } from '@shared/dates/localDate';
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
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Skeleton } from '../../design-system/Primitives';
import { Sheet, Tabs } from '../../design-system/Surface';
import {
  type Entry,
  expenseCategories,
  incomeCategories,
  type Method,
  type Posted,
  shareOut,
  type Wallet,
  walletTypes,
} from './engine';
import { explain, type Money, useMoney } from './useMoney';

export function readAmount(text: string, currency: string): MoneyAmount | null {
  try {
    return text.trim() ? parseAmountInput(text, currency) : null;
  } catch {
    return null;
  }
}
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
export function NewWallet({ model, done }: { model: Money; done?: () => void }) {
  const [title, name] = useState('');
  const [currency, code] = useState(model.home);
  const [type, kind] = useState<Wallet['type']>('Bank');
  const [text, set] = useState('');
  const [error, fail] = useState('');
  const opening = text.trim() ? readAmount(text, currency) : createMoney(0, currency);
  const rate = model.table && snapshotRate(model.table, currency, model.home);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!opening) return;
    if (opening.minorUnits && !rate && currency !== model.home) {
      fail('Exchange rates are not available yet. Start at zero and adjust the balance later.');
      return;
    }
    const { item, saved } = model.add({
      kind: 'wallet',
      title: title.trim(),
      type,
      currency,
      archived: false,
    });
    try {
      await saved;
      if (opening.minorUnits) {
        const fx = rate ?? sameCurrency(model.today);
        await model.commit(crypto.randomUUID(), {
          ...model.stamp(),
          kind: 'opening',
          day: model.today,
          title: 'Opening balance',
          category: '',
          wallet: item.id,
          currency,
          amount: opening.minorUnits,
          home: model.home,
          homeAmount: applyFx(opening, model.home, fx).minorUnits,
          fx,
        });
      }
      done?.();
    } catch (reason) {
      fail(explain(reason));
    }
  }
  return (
    <form className="stack accounts" onSubmit={(e) => void submit(e)}>
      <label className="field">
        Wallet name
        <input
          required
          maxLength={60}
          placeholder="Everyday account"
          value={title}
          onChange={(e) => name(e.target.value)}
        />
      </label>
      <div className="split">
        <label className="field">
          Type
          <select value={type} onChange={(e) => kind(e.target.value as Wallet['type'])}>
            {walletTypes.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <CurrencySelect value={currency} set={code} />
      </div>
      <label className="field">
        Balance today
        <input
          inputMode="decimal"
          placeholder="0"
          value={text}
          onChange={(e) => set(e.target.value)}
        />
      </label>
      {opening && opening.minorUnits !== 0 && (
        <p className="quiet">Starts at {cash(opening.minorUnits, currency)}</p>
      )}
      {error && (
        <p className="problem" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="action primary" disabled={!title.trim() || !opening}>
        Add wallet
      </button>
    </form>
  );
}
function RateField({
  from,
  to,
  text,
  set,
}: {
  from: string;
  to: string;
  text: string;
  set: (v: string) => void;
}) {
  return (
    <label className="field">
      No saved rate yet. How many {to} is 1 {from}?
      <input inputMode="decimal" value={text} onChange={(e) => set(e.target.value)} />
    </label>
  );
}

const kinds = ['Expense', 'Income', 'Transfer'] as const;
const personally = 'personal';
/** One form for new entries, corrections and bill payments. It previews exactly what gets posted. */
export function Compose({
  model,
  done,
  prior,
  start,
  post,
}: {
  model: Money;
  done: () => void;
  prior?: Posted;
  start?: { title: string; category: string; wallet: string; amount: number; currency: string };
  post?: (entry: Entry) => Promise<void>;
}) {
  const { people, open: wallets, uid, home, table, today } = model;
  const circle = !!model.space.circle;
  const from = prior ?? start;
  const [kind, choose] = useState<(typeof kinds)[number]>(
    prior?.kind === 'income' ? 'Income' : prior?.kind === 'transfer' ? 'Transfer' : 'Expense',
  );
  const [walletId, pickWallet] = useState(
    from?.wallet || (prior?.split || !wallets.length ? personally : (wallets[0]?.id ?? '')),
  );
  const wallet = wallets.find((w) => w.id === walletId);
  const personal = circle && !wallet && kind === 'Expense';
  const [currency, code] = useState(
    prior?.foreign?.currency ?? from?.currency ?? wallet?.payload.currency ?? home,
  );
  const shown = prior?.foreign ?? from;
  const [text, setText] = useState(
    shown ? formatMinorToPlainDecimal(createMoney(Math.abs(shown.amount), shown.currency)) : '',
  );
  const [title, name] = useState(prior?.title ?? start?.title ?? '');
  const [noteText, setNoteText] = useState(prior?.note ?? '');
  const [tags, setTags] = useState<string[]>(prior?.tags ?? []);
  const [category, file] = useState(from?.category ?? '');
  const [day, date] = useState<string>(prior?.day ?? today);
  const [toId, pickTarget] = useState(prior?.toWallet ?? '');
  const target = wallets.find((w) => w.id === toId) ?? wallets.find((w) => w.id !== wallet?.id);
  const [charged, override] = useState('');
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
        formatMinorToPlainDecimal(createMoney(v, prior?.currency ?? home)),
      ]),
    ),
  );
  const [error, fail] = useState('');
  const [busy, wait] = useState(false);
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => first.current?.focus(), []);

  const native = personal ? currency : (wallet?.payload.currency ?? home);
  const typed = readAmount(text, currency);
  function rate(a: string, b: string): FxSnapshot | null {
    if (a === b) return sameCurrency(day);
    return (table && snapshotRate(table, a, b)) ?? manualRate(manual, false, day);
  }
  const abroad = !personal && kind !== 'Transfer' && currency !== native;
  const abroadRate = abroad ? rate(currency, native) : null;
  const amount: MoneyAmount | null = !typed
    ? null
    : abroad
      ? (readAmount(charged, native) ?? (abroadRate ? applyFx(typed, native, abroadRate) : null))
      : typed;
  const homeRate = rate(native, home);
  const arriving =
    kind === 'Transfer' && target && typed
      ? (readAmount(charged, target.payload.currency) ??
        ((r) => (r ? applyFx(typed, target.payload.currency, r) : null))(
          rate(native, target.payload.currency),
        ))
      : null;
  const missing =
    abroad && !amount && typed && !abroadRate
      ? ([currency, native] as const)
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
  const categories = [
    ...new Set([
      ...(kind === 'Income' ? incomeCategories : expenseCategories),
      ...model.live
        .filter((e) => e.kind === kind.toLowerCase() && e.category)
        .map((e) => e.category),
    ]),
  ];
  const ready =
    !!amount &&
    amount.minorUnits > 0 &&
    !!homeRate &&
    isValidLocalDate(day) &&
    (personal ? !!shares : !!wallet) &&
    (kind !== 'Transfer' || (!!arriving && arriving.minorUnits > 0 && target?.id !== wallet?.id));

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready || !amount || !homeRate || !typed || !isValidLocalDate(day)) return;
    const sign = kind === 'Income' ? 1 : -1;
    const signed = createMoney(sign * amount.minorUnits, native);
    const filed = kind === 'Transfer' ? '' : category || 'Other';
    const entry: Entry = {
      ...model.stamp(),
      kind: kind.toLowerCase() as Entry['kind'],
      day,
      title: (title.trim() || (kind === 'Transfer' ? 'Transfer' : filed)).slice(0, 140),
      category: filed,
      wallet: personal ? '' : (wallet?.id ?? ''),
      currency: native,
      amount: signed.minorUnits,
      home,
      homeAmount: applyFx(signed, home, homeRate).minorUnits,
      fx: homeRate,
      ...(abroad
        ? {
            foreign: {
              currency,
              amount: sign * typed.minorUnits,
              fx:
                (readAmount(charged, native) ? impliedRate(typed, amount, day) : abroadRate) ??
                homeRate,
            },
          }
        : {}),
      ...(kind === 'Transfer' && target && arriving
        ? {
            toWallet: target.id,
            toAmount: arriving.minorUnits,
            toCurrency: target.payload.currency,
          }
        : {}),
      ...(personal && shares ? { split: { paidBy: payer, shares } } : {}),
      ...(noteText.trim() ? { note: noteText.trim().slice(0, 400) } : {}),
      ...(tags.length ? { tags } : {}),
    };
    wait(true);
    fail('');
    try {
      if (post) await post(entry);
      else if (prior) await model.correct(prior, entry);
      else await model.commit(crypto.randomUUID(), entry);
      done();
    } catch (reason) {
      fail(explain(reason));
    } finally {
      wait(false);
    }
  }
  return (
    <form className="stack accounts" onSubmit={(e) => void submit(e)}>
      {!post && (
        <Tabs
          values={wallets.length > 1 ? kinds : kinds.slice(0, wallets.length ? 2 : 1)}
          value={kind}
          set={(k) => {
            choose(k);
            file('');
            if (k !== 'Expense' && !wallet) pickWallet(wallets[0]?.id ?? '');
            if (k === 'Transfer') code(wallet?.payload.currency ?? home);
          }}
        />
      )}
      <div className="split">
        <label className="field">
          Amount
          <input
            ref={first}
            className="amount"
            inputMode="decimal"
            placeholder="0"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <CurrencySelect value={currency} set={code} disabled={kind === 'Transfer'} />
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
      </p>
      <div className="split">
        <label className="field">
          {kind === 'Income' ? 'Into' : 'From'}
          <select
            value={personal ? personally : (wallet?.id ?? '')}
            onChange={(e) => {
              pickWallet(e.target.value);
              const next = wallets.find((w) => w.id === e.target.value);
              if (next) code(next.payload.currency);
            }}
          >
            {!wallets.length && !circle && <option value="">Add a wallet first</option>}
            {wallets.map((w) => (
              <option key={w.id} value={w.id}>
                {w.payload.title} · {w.payload.currency}
              </option>
            ))}
            {circle && kind === 'Expense' && (
              <option value={personally}>Paid by someone, split between us</option>
            )}
          </select>
        </label>
        {kind === 'Transfer' && (
          <label className="field">
            To
            <select value={target?.id ?? ''} onChange={(e) => pickTarget(e.target.value)}>
              {wallets
                .filter((w) => w.id !== wallet?.id)
                .map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.payload.title} · {w.payload.currency}
                  </option>
                ))}
            </select>
          </label>
        )}
        <label className="field">
          Date
          <input type="date" value={day} onChange={(e) => date(e.target.value)} />
        </label>
      </div>
      {(abroad || (kind === 'Transfer' && target?.payload.currency !== native)) && (
        <label className="field">
          {abroad ? `Charged in ${native}` : `Arrives in ${target?.payload.currency}`}
          <input
            inputMode="decimal"
            value={charged}
            placeholder={
              abroad
                ? amount
                  ? cash(amount.minorUnits, native)
                  : ''
                : arriving
                  ? cash(arriving.minorUnits, arriving.currency)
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
      )}
      {missing && model.asked && (
        <RateField from={missing[0]} to={missing[1]} text={manual} set={typeRate} />
      )}
      {kind !== 'Transfer' && (
        <>
          <label className="field">
            {kind === 'Income' ? 'From whom' : 'What for'}
            <input
              maxLength={120}
              placeholder={kind === 'Income' ? 'July salary' : 'Market on Saturday'}
              value={title}
              onChange={(e) => name(e.target.value)}
            />
          </label>
          {/* Recent merchant quick-fill learned locally from your last entries */}
          {!prior && kind === 'Expense' && model.live.length > 0 && (
            <div className="chips">
              {[
                ...new Map(
                  model.live
                    .filter((e) => e.kind === 'expense' && e.title)
                    .map((e) => [e.title, e] as const),
                ).values(),
              ]
                .slice(0, 4)
                .map((recent) => (
                  <button
                    key={recent.id}
                    type="button"
                    className="action ghost"
                    onClick={() => {
                      name(recent.title);
                      file(recent.category);
                      if (recent.wallet && wallets.some((w) => w.id === recent.wallet)) {
                        pickWallet(recent.wallet);
                      }
                    }}
                  >
                    {recent.title}
                  </button>
                ))}
            </div>
          )}
          <fieldset className="stack tight">
            <legend className="quiet">Category</legend>
            <div className="chips">
              {categories.map((c) => (
                <button
                  type="button"
                  className="action"
                  key={c}
                  aria-pressed={category === c}
                  onClick={() => file(category === c ? '' : c)}
                >
                  {c}
                </button>
              ))}
            </div>
          </fieldset>
          <details>
            <summary className="quiet">Memo &amp; trip/envelope tags (optional)</summary>
            <div className="stack tight">
              <label className="field">
                Memo
                <input
                  maxLength={400}
                  placeholder="Receipt note or context…"
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                />
              </label>
              <TagInput
                label="Envelope tags"
                placeholder="lisbon-2026, reimbursable…"
                value={tags}
                onChange={setTags}
              />
            </div>
          </details>
        </>
      )}
      {personal && (
        <fieldset className="stack">
          <legend className="quiet">Split</legend>
          <div className="split">
            <label className="field">
              Paid by
              <select value={payer} onChange={(e) => pay(e.target.value)}>
                {people.map((p) => (
                  <option key={p.uid} value={p.uid}>
                    {p.uid === uid ? 'You' : p.label}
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
                  {p.uid === uid ? 'You' : p.label}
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
      <button type="submit" className="action primary" disabled={!ready || busy}>
        {prior
          ? 'Post correction'
          : post
            ? 'Post payment'
            : `Save ${kind === 'Transfer' ? 'transfer' : kind.toLowerCase()}`}
      </button>
    </form>
  );
}
export function Capture({ onComplete }: { onComplete: () => void }) {
  const model = useMoney(1);
  if (!model.space.circle && !model.open.length) {
    if (!model.ready) return <Skeleton shape="widget" label="Opening your wallets…" />;
    return (
      <>
        <p>Add the first place your money lives. You can log spending right after.</p>
        <NewWallet model={model} />
      </>
    );
  }
  return <Compose model={model} done={onComplete} />;
}
export function ComposeSheet({
  title,
  ...props
}: Parameters<typeof Compose>[0] & { title: string }) {
  return (
    <Sheet stowable title={title} close={props.done}>
      <Compose {...props} />
    </Sheet>
  );
}
