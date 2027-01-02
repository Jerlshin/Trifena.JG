import type { Item } from '@core/data/items';
import { Tip } from '@core/guide/Tip';
import { useRoomVerbs } from '@core/layout/instruments';
import { ModuleMenu } from '@core/ui/ModuleMenu';
import { useOpenRecord } from '@core/ui/Record';
import { ISO_4217_CURRENCIES } from '@shared/money/minorUnits';
import { Eye, EyeOff } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Action, Heading, Skeleton } from '../../design-system/Primitives';
import { Sheet, Tabs } from '../../design-system/Surface';
import { Categories } from './CategoryList';
import { Compose, CurrencySelect, NewWallet } from './Compose';
import { Activity, Detail } from './Entries';
import type { Bill, Budget, Payday, Posted, Record_, Wallet } from './engine';
import { hideAmounts, useCovered } from './figures';
import { Overview } from './Overview';
import { BillSheet, Bills, BudgetSheet, Budgets, DueRow } from './Plans';
import { Splits } from './Splits';
import { type Money as Model, useMoney } from './useMoney';
import { WalletForm, Wallets } from './Wallets';

type MoneyTab = 'Splits' | 'Overview' | 'Activity' | 'Wallets' | 'Budgets' | 'Bills';

/** What a circle counts in. Its owner says so once, and everybody sees the same totals. */
function CircleCurrency({ model }: { model: Model }) {
  const [currency, set] = useState(model.home);
  const [later, wait] = useState(false);
  if (model.agreed || model.space.role !== 'owner' || later) return null;
  const { name } = ISO_4217_CURRENCIES[currency] ?? { name: currency };
  return (
    <section className="scope stack tight">
      <p>
        Which currency does this circle count in? You decide this once, and everybody sees the same
        totals.
      </p>
      <CurrencySelect value={currency} set={set} />
      <div className="line">
        <Action
          tone="primary"
          onClick={() => model.agree({ kind: 'base', title: `Counts in ${name}`, currency })}
        >
          Count in {currency}
        </Action>
        <Action tone="ghost" onClick={() => wait(true)}>
          Not now
        </Action>
      </div>
    </section>
  );
}
/** A record that was opened by its address, by a search or from a list on this page. */
function Opened({ model, item, close }: { model: Model; item: Item<Record_>; close: () => void }) {
  const { kind, title } = item.payload;
  if (kind === 'budget' || kind === 'plan')
    return <BudgetSheet model={model} item={item as Item<Budget>} close={close} />;
  if (kind === 'bill' || kind === 'payday')
    return <BillSheet model={model} item={item as Item<Bill | Payday>} close={close} />;
  if (kind === 'wallet')
    return (
      <Sheet title={title} close={close}>
        {model.canEdit(item) ? (
          <WalletForm model={model} item={item as Item<Wallet>} done={close} />
        ) : (
          <p>{title} is one of the wallets here.</p>
        )}
      </Sheet>
    );
  return null;
}
export default function Money() {
  const model = useMoney('page');
  const { canAdd, open: wallets, bills, paydays, space, focus, visit } = model;
  const circle = !!space.circle;
  const budgets = model.feature('budgets');
  const due = model.feature('bills');
  const tabs: readonly MoneyTab[] = [
    ...(circle ? (['Splits'] as const) : []),
    'Overview',
    'Activity',
    'Wallets',
    ...(budgets ? (['Budgets'] as const) : []),
    ...(due ? (['Bills'] as const) : []),
  ];
  const [wish, view] = useState<MoneyTab>(circle ? 'Splits' : 'Overview');
  // A part that was just turned off, or a circle that was left, must not leave an empty page.
  const tab = tabs.includes(wish) ? wish : 'Overview';
  const [filter, search] = useState({ text: '', wallet: '' });
  const [entry, openEntry] = useState<Posted>();
  const [adding, add] = useState(false);
  const [paying, pay] = useState(false);
  const [sorting, sort] = useState(false);
  const hidden = useCovered();
  const { active, open, missing } = useOpenRecord<Record_>(model, 'money');
  // An address may name an entry of the ledger instead of a record.
  const seen = useRef('');
  const wanted = focus?.pluginId === 'money' ? focus.id : undefined;
  const named = wanted ? model.entries.find((e) => e.id === wanted) : undefined;
  useEffect(() => {
    if (!wanted || !named || seen.current === `${visit} ${wanted}`) return;
    seen.current = `${visit} ${wanted}`;
    open(undefined);
    openEntry(named);
  }, [wanted, named, visit]);

  const ready = model.ready && model.loaded;
  const empty = ready && !model.wallets.length && !model.entries.length;
  const start = empty && !circle;
  const payable = due ? [...bills, ...paydays].filter((b) => b.payload.active) : [];
  const writable = canAdd && (circle || wallets.length > 0);
  useRoomVerbs(
    start
      ? [
          canAdd && [
            'First wallet',
            () => document.querySelector<HTMLInputElement>('#workspace .accounts input')?.focus(),
          ],
        ]
      : [
          writable && ['New expense', () => add(true)],
          canAdd && wallets.length > 0 && payable.length > 0 && ['Pay a bill', () => pay(true)],
          circle && ['Settle up', () => view('Splits')],
          ['Find an entry', () => view('Activity')],
          !circle && ['Check a balance', () => view('Wallets')],
          ['The month', () => view('Overview')],
          [hidden ? 'Show amounts' : 'Hide amounts', () => hideAmounts(!hidden)],
        ],
  );
  const find = (text: string) => {
    search({ text, wallet: '' });
    view('Activity');
  };
  return (
    <div className="page money showcase">
      <Heading
        room="money"
        title="Money"
        kicker={`${space.title} · ${model.home}`}
        tip={
          !start && tab === 'Budgets' ? (
            <Tip about="money.budgets" name="budgets" />
          ) : !start && tab === 'Bills' ? (
            <Tip about="money.repeats" name="what repeats" />
          ) : (
            <Tip about="money.room" name="Money" />
          )
        }
      >
        <Action
          tone="ghost"
          aria-label="Hide amounts"
          aria-pressed={hidden}
          title={hidden ? 'Show amounts' : 'Hide amounts'}
          onClick={() => hideAmounts(!hidden)}
        >
          {hidden ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
        </Action>
        <ModuleMenu pluginId="money">
          {model.mine && (
            <div className="option">
              <div className="grow">
                <strong>Categories</strong>
                <p className="quiet">Your own names, groups and drawings.</p>
              </div>
              <Action onClick={() => sort(true)}>Edit</Action>
            </div>
          )}
        </ModuleMenu>
        {writable && !start && (
          <Action tone="primary" onClick={() => add(true)}>
            New entry
          </Action>
        )}
      </Heading>
      <div className="page-stock">
        {!ready ? (
          <Skeleton shape="ledger" label="Opening the ledger…" />
        ) : start ? (
          <section className="wallet-start">
            <div className="stack">
              <div className="passbook" aria-hidden="true" />
              <h2>Where is your money today?</h2>
              <p className="quiet">
                Start with one wallet: a bank account, the cash in your pocket, a travel card. Each
                keeps its own currency. Only you can see this space, and it can never be shared.
              </p>
            </div>
            <NewWallet model={model} />
          </section>
        ) : (
          <>
            <Tabs values={tabs} value={tab} set={view} />
            <div className="statement-body stack" key={tab} data-view={tab}>
              {tab === 'Overview' && (
                <Overview model={model} open={open} openEntry={openEntry} go={view} find={find}>
                  {circle && <CircleCurrency model={model} />}
                </Overview>
              )}
              {tab === 'Splits' && <Splits model={model} />}
              {tab === 'Activity' && (
                <Activity model={model} open={openEntry} filter={filter} search={search} />
              )}
              {tab === 'Wallets' && <Wallets model={model} />}
              {tab === 'Budgets' && <Budgets model={model} open={open} />}
              {tab === 'Bills' && <Bills model={model} open={open} />}
            </div>
          </>
        )}
      </div>
      {adding && (
        <Sheet stowable title="New entry" close={() => add(false)}>
          <Compose model={model} done={() => add(false)} />
        </Sheet>
      )}
      {paying && (
        <Sheet title="Pay a bill" close={() => pay(false)}>
          <ul className="entries">
            {payable.map((b) => (
              <DueRow
                key={b.id}
                model={model}
                item={b}
                open={(id) => {
                  pay(false);
                  open(id);
                }}
              />
            ))}
          </ul>
        </Sheet>
      )}
      {sorting && <Categories model={model} close={() => sort(false)} />}
      {entry && (
        <Detail
          key={entry.id}
          model={model}
          entry={model.entries.find((e) => e.id === entry.id) ?? entry}
          close={() => openEntry(undefined)}
        />
      )}
      {active && (
        <Opened key={active.id} model={model} item={active} close={() => open(undefined)} />
      )}
      {missing && model.full && !named && (
        <Sheet title="Not here any more" close={() => open(undefined)}>
          <p>This record was moved to Trash or removed. Nothing else is shown in its place.</p>
        </Sheet>
      )}
    </div>
  );
}
