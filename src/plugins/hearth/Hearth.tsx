import { Tip } from '@core/guide/Tip';
import { turns, useRoomVerbs } from '@core/layout/instruments';
import { ModuleMenu } from '@core/ui/ModuleMenu';
import { RecordFoot, useOpenRecord } from '@core/ui/Record';
import { type LocalDateString as Day, formatLocalDate as format } from '@shared/dates/localDate';
import { Fragment, useEffect, useState } from 'react';
import { Action, Heading, Skeleton } from '../../design-system/Primitives';
import { Empty, Sheet, Tabs } from '../../design-system/Surface';
import {
  amountText,
  type HearthEntry,
  type Planned,
  partsOf,
  type Row,
  recipientOf,
} from './engine';
import { Form } from './Form';
import { Groceries, Usuals } from './Groceries';
import {
  focusOn,
  type Meals,
  type Model,
  pressRow,
  stepRow,
  useHearth,
  useKeys,
  useMeals,
  useTimers,
} from './model';
import { Cook, Outside, RecipeView, TimerBar } from './Recipe';
import { DaySheet, type Seat, SeatSheet, Tonight, Week } from './Table';
import { useClaims, Wishes, WishView } from './Wishes';

const parts = { Groceries: 'groceries', Meals: 'meals', Wishlists: 'wishlists' } as const;
type Tab = keyof typeof parts;
const starts: Record<Tab, HearthEntry['kind']> = {
  Groceries: 'grocery',
  Meals: 'recipe',
  Wishlists: 'wishlist',
};
const tabOf: Record<HearthEntry['kind'], Tab> = {
  grocery: 'Groceries',
  recipe: 'Meals',
  wishlist: 'Wishlists',
};

export default function Hearth() {
  const model = useHearth();
  const tabs = (Object.keys(parts) as Tab[]).filter((t) => model.on(parts[t]));
  const [chosen, setTab] = useState<Tab>('Groceries');
  const tab = tabs.includes(chosen) ? chosen : tabs[0];
  const [adding, add] = useState<HearthEntry['kind']>();
  const room = { model, tabs, tab, setTab, add };
  if (!model.ready) return <Skeleton label="Setting the table…" />;
  return (
    <div className="page broad showcase">
      <Heading
        room="hearth"
        title="Hearth"
        kicker={`${model.space.title} · ${format(model.today)}`}
        tip={
          tab === 'Wishlists' ? (
            <Tip about="hearth.wishes" name="wishes" />
          ) : tab === 'Meals' ? (
            <Tip about="hearth.meals" name="meals" />
          ) : (
            <Tip about="hearth.room" name="Hearth" />
          )
        }
      >
        <ModuleMenu pluginId="hearth" />
        {model.canAdd && tab && (
          <Action tone="primary" onClick={() => add(starts[tab])}>
            {tab === 'Meals' ? 'Add recipe' : tab === 'Wishlists' ? 'Add wish' : 'Add groceries'}
          </Action>
        )}
      </Heading>
      {/* The log is read only where meals are used. */}
      {model.on('meals') ? <WithMeals {...room} /> : <Room {...room} />}
      {adding && (
        <Sheet stowable title="Add to Hearth" close={() => add(undefined)}>
          <Form model={model} start={adding} done={() => add(undefined)} />
        </Sheet>
      )}
    </div>
  );
}
interface RoomProps {
  model: Model;
  meals?: Meals;
  tabs: Tab[];
  tab?: Tab;
  setTab: (tab: Tab) => void;
  add: (kind: HearthEntry['kind']) => void;
}
function WithMeals(props: RoomProps) {
  return <Room {...props} meals={useMeals(props.model)} />;
}
function Room({ model, meals, tabs, tab, setTab, add }: RoomProps) {
  const { today, recipes } = model;
  const [editing, edit] = useState(false);
  const [shopping, shop] = useState(false);
  const [week, turn] = useState<Day>(today);
  const [seat, sit] = useState<Seat>();
  const [planning, plan] = useState<Row>();
  const [cooking, cook] = useState<{ item: Row; eat: number; meal?: Planned }>();
  const timers = useTimers();
  const claims = useClaims(model);
  const { active: found, open } = useOpenRecord(model, 'hearth');
  // A record of a part that is switched off is not opened by its address either.
  const active = found && model.on(parts[tabOf[found.payload.kind]]) ? found : undefined;
  const show = (id: string) => {
    edit(false);
    open(id);
  };
  const { ask } = claims;
  const wish = active?.payload.kind === 'wishlist' ? active : undefined;
  const wishes = tab === 'Wishlists' ? model.wishes : wish;
  useEffect(() => {
    // The person a wish is for asks only when they open it, and only once its day has come.
    if (Array.isArray(wishes)) ask(wishes.filter((w) => recipientOf(w) !== model.uid));
    if (wish) ask([wish]);
  }, [ask, wishes, wish, model.uid]);

  const canCook = model.on('cook');
  const cookIt = (item: Row, meal?: Planned, eat = meal?.eat ?? item.payload.servings ?? 1) =>
    cook({ item, meal, eat });
  const readable = (r: Row) =>
    !!r.payload.steps?.length || !!r.payload.body.trim() || partsOf(r.payload).length > 0;
  useRoomVerbs([
    model.canAdd && tabs.includes('Groceries') && ['Add groceries', () => add('grocery')],
    tabs.includes('Groceries') &&
      model.toBuy.length > 0 && [
        'Shop',
        () => {
          setTab('Groceries');
          shop(true);
        },
      ],
    meals?.may && ['Plan a meal', () => sit({ day: today, slot: 'dinner' })],
    ...turns(tabs, setTab),
  ]);
  useKeys({
    j: () => stepRow(1),
    k: () => stepRow(-1),
    x: () => pressRow('tick'),
    e: () => pressRow('open'),
    s:
      model.toBuy.length > 0 &&
      tabs.includes('Groceries') &&
      (() => {
        setTab('Groceries');
        shop(true);
      }),
    t: !!meals && (() => turn(today)),
    '/': () => focusOn('.page input[type="search"], .page .quick-add input'),
  });
  return (
    <>
      <div className="page-stock">
        {tabs.length > 1 && tab && <Tabs values={tabs} value={tab} set={setTab} />}
        {!cooking && <TimerBar timers={timers} />}
        {tab === 'Groceries' && (
          <>
            {meals && (
              <Tonight
                model={model}
                meals={meals}
                open={show}
                seat={sit}
                cook={canCook ? cookIt : undefined}
              />
            )}
            <div className="kitchen">
              <Groceries model={model} open={show} shopping={shopping} shop={shop} />
              {model.on('usuals') && <Usuals model={model} />}
            </div>
          </>
        )}
        {tab === 'Meals' && meals && (
          <Week
            model={model}
            meals={meals}
            day={week}
            turn={turn}
            open={show}
            seat={sit}
            plan={plan}
          />
        )}
        {tab === 'Wishlists' && <Wishes model={model} claims={claims} open={show} />}
        {!tab && (
          <Empty motif="wheat">
            <p>Every part of this module is hidden. Your records are safe.</p>
          </Empty>
        )}
      </div>

      {seat && meals && (
        <SeatSheet
          model={model}
          meals={meals}
          seat={seat}
          open={show}
          close={() => sit(undefined)}
        />
      )}
      {planning && meals && (
        <DaySheet
          model={model}
          meals={meals}
          recipe={planning}
          day={week}
          close={() => plan(undefined)}
        />
      )}
      {cooking && (
        <Cook
          item={cooking.item}
          eat={cooking.eat}
          timers={timers}
          done={
            meals?.may && cooking.meal?.state !== 'cooked'
              ? (eat) =>
                  meals.cooked({
                    ...(cooking.meal ?? {
                      day: today,
                      slot: 'dinner',
                      title: cooking.item.payload.title,
                      recipe: cooking.item.id,
                      state: 'planned',
                    }),
                    eat: eat === cooking.item.payload.servings ? undefined : eat,
                  })
              : undefined
          }
          close={() => cook(undefined)}
        />
      )}
      {active && !cooking && (
        <Sheet stowable title={active.payload.title} close={() => open(undefined)}>
          {editing ? (
            <Form model={model} item={active} done={() => edit(false)} />
          ) : (
            <Record
              model={model}
              meals={meals}
              claims={claims}
              item={active}
              edit={() => edit(true)}
              close={() => open(undefined)}
              cook={
                canCook && readable(active)
                  ? (eat) => {
                      const meal = meals
                        ?.on(today)
                        .find((m) => m.recipe === active.id && m.state === 'planned');
                      cookIt(active, meal, eat);
                      open(undefined);
                    }
                  : undefined
              }
              plan={
                meals?.may && recipes.includes(active)
                  ? () => {
                      open(undefined);
                      plan(active);
                    }
                  : undefined
              }
            />
          )}
        </Sheet>
      )}
    </>
  );
}
function Record({
  model,
  meals,
  claims,
  item,
  edit,
  close,
  cook,
  plan,
}: {
  model: Model;
  meals?: Meals;
  claims: ReturnType<typeof useClaims>;
  item: Row;
  edit: () => void;
  close: () => void;
  cook?: (eat: number) => void;
  plan?: () => void;
}) {
  const p = item.payload;
  const foot = <RecordFoot model={model} item={item} plugin="hearth" edit={edit} close={close} />;
  if (p.kind === 'recipe' && meals)
    return (
      <RecipeView model={model} meals={meals} item={item} cook={cook} plan={plan}>
        {foot}
      </RecipeView>
    );
  if (p.kind === 'wishlist')
    return (
      <WishView model={model} claims={claims} wish={item}>
        {foot}
      </WishView>
    );
  const facts = [
    ['How much', amountText(p)],
    ['Aisle', p.aisle],
    ['List', p.list],
    ['For', p.for],
    ['Bought', p.boughtOn && format(p.boughtOn as Day, undefined, { dateStyle: 'long' })],
  ].filter((f): f is [string, string] => !!f[1]);
  return (
    <>
      <dl className="facts">
        {facts.map(([name, value]) => (
          <Fragment key={name}>
            <dt>{name}</dt>
            <dd dir="auto">{value}</dd>
          </Fragment>
        ))}
      </dl>
      {p.body && (
        <p className="record-text" dir="auto">
          {p.body}
        </p>
      )}
      <Outside url={p.url} />
      {foot}
    </>
  );
}
