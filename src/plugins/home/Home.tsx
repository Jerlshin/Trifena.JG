import { useHandoff } from '@core/capture/handoff';
import { Tip } from '@core/guide/Tip';
import { turns, useRoomVerbs } from '@core/layout/instruments';
import { ModuleMenu } from '@core/ui/ModuleMenu';
import { RecordFoot, useOpenRecord } from '@core/ui/Record';
import { formatLocalDate as format } from '@shared/dates/localDate';
import { useState } from 'react';
import { Action, Heading, Skeleton } from '../../design-system/Primitives';
import { Empty, Sheet, Tabs } from '../../design-system/Surface';
import { SwitchRow } from '../../design-system/Switch';
import { useMedia } from '../../design-system/useMedia';
import { Assets, AssetView, LabelSheet } from './Assets';
import { ChoreView } from './Chore';
import { careOf, type HomeEntry, type Row } from './engine';
import { Form } from './Form';
import { House, LaterSheet, nextOf, PlanSheet, RoomSheet, StarterSheet } from './House';
import { focusOn, pressRow, stepRow, useKeys } from './keys';
import { type Model, useHome, useWork } from './model';

export { freshnessScore } from './engine';

const parts = { Upkeep: 'chores', Assets: 'assets' } as const;
type Tab = keyof typeof parts;
const tabOf = { chore: 'Upkeep', asset: 'Assets' } as const;
interface Adding {
  kind: HomeEntry['kind'];
  about?: Row;
}

export default function Home() {
  const model = useHome();
  const { space, canAdd, today } = model;
  const tabs = (Object.keys(parts) as Tab[]).filter((t) => model.on(parts[t]));
  const [chosen, setTab] = useState<Tab>('Upkeep');
  const tab = tabs.includes(chosen) ? chosen : tabs[0];
  const [adding, add] = useState<Adding>();
  if (!model.ready) return <Skeleton label="Walking through the rooms…" />;
  return (
    <div className="page broad showcase">
      <Heading
        room="home"
        title="Upkeep"
        kicker={`${space.title} · ${format(today)}`}
        tip={
          tab === 'Assets' ? (
            <Tip about="home.assets" name="assets" />
          ) : (
            <Tip about="home.room" name="Upkeep" />
          )
        }
      >
        <ModuleMenu pluginId="home">
          {space.circle && model.on('chores') && <ShareSwitch model={model} />}
        </ModuleMenu>
        {canAdd && tab && (
          <Action
            tone="primary"
            onClick={() => add({ kind: tab === 'Assets' ? 'asset' : 'chore' })}
          >
            {tab === 'Assets' ? 'Add asset' : 'Add chore'}
          </Action>
        )}
      </Heading>
      {tab ? (
        <Room model={model} tabs={tabs} tab={tab} setTab={setTab} add={add} />
      ) : (
        <Empty motif="lantern">
          <p>Every part of this module is hidden. Your records are safe.</p>
        </Empty>
      )}
      {adding && (
        <Sheet stowable title="Add to Upkeep" close={() => add(undefined)}>
          <Form
            model={model}
            start={adding.kind}
            about={adding.about}
            done={() => add(undefined)}
          />
        </Sheet>
      )}
    </div>
  );
}
/** Only the owner of a circle is asked, and it is off until they say so. */
function ShareSwitch({ model }: { model: Model }) {
  const work = useWork(model);
  return (
    <SwitchRow
      title="Show how work is shared"
      tip={<Tip about="home.work" name="sharing the work" />}
      note="Everyone here can then see how many jobs each person did in the last 90 days."
      label="Show how work is shared"
      checked={work.shared}
      set={(on) => void work.share(on)}
    />
  );
}

const sheets = ['Rooms', 'Suggestions', 'Plan', 'Labels'] as const;
function Room({
  model,
  tabs,
  tab,
  setTab,
  add,
}: {
  model: Model;
  tabs: Tab[];
  tab: Tab;
  setTab: (tab: Tab) => void;
  add: (what: Adding) => void;
}) {
  const work = useWork(model);
  const { canAdd, chores, assets } = model;
  const wide = useMedia('(min-width: 768px)');
  const [editing, edit] = useState(false);
  const [sheet, show] = useState<(typeof sheets)[number]>();
  const [labels, print] = useState<string[]>([]);
  const [waiting, later] = useState<Row>();
  const [find, search] = useState('');
  const hand = useHandoff('home');
  const plans = !!(hand('tasks', { title: '' }) ?? hand('rhythm', { title: '' }));
  const { active: found, open: turnTo } = useOpenRecord(model, 'home');
  // A record of a part that is switched off is not opened by its address either.
  const active = found && tabs.includes(tabOf[found.payload.kind]) ? found : undefined;
  const open = (id?: string) => {
    edit(false);
    turnTo(id);
  };
  const close = () => open(undefined);
  const care = active?.payload.kind === 'chore' && careOf(active, model.today);
  const foot = active && (
    <RecordFoot model={model} item={active} plugin="home" edit={() => edit(true)} close={close} />
  );
  const next = nextOf(model);
  const canPrint = model.on('labels') && assets.length > 0;
  useRoomVerbs([
    canAdd && tabs.includes('Upkeep') && ['Add chore', () => add({ kind: 'chore' })],
    canAdd && tabs.includes('Assets') && ['Add asset', () => add({ kind: 'asset' })],
    !!next?.ready &&
      model.may(next.item) !== 'look' && ['Mark the next chore done', () => work.done(next.item)],
    ...turns(tabs, setTab),
  ]);
  useKeys({
    j: () => stepRow(1),
    k: () => stepRow(-1),
    x: () => pressRow('[data-done]'),
    e: () => pressRow('.entry-name'),
    '/': () => focusOn('.page input[type="search"]'),
  });
  const tools = (tab === 'Upkeep' ? chores.length > 0 : canPrint) && (
    <div className="line">
      {tab === 'Upkeep' && plans && <Action onClick={() => show('Plan')}>Plan a few jobs</Action>}
      {tab === 'Upkeep' && canAdd && (
        <Action tone="ghost" onClick={() => show('Suggestions')}>
          Suggestions
        </Action>
      )}
      {tab === 'Upkeep' && canAdd && (
        <Action tone="ghost" onClick={() => show('Rooms')}>
          Rooms
        </Action>
      )}
      {tab === 'Assets' && canPrint && (
        <Action
          onClick={() => {
            print([]);
            show('Labels');
          }}
        >
          Print labels
        </Action>
      )}
    </div>
  );
  return (
    <>
      <div className="page-stock">
        {tabs.length > 1 && <Tabs values={tabs} value={tab} set={setTab} />}
        {tab === 'Upkeep' ? (
          <House
            model={model}
            work={work}
            open={open}
            later={later}
            add={() => add({ kind: 'chore' })}
            find={find}
            search={search}
            tools={tools}
            wide={wide}
          />
        ) : (
          <Assets
            model={model}
            work={work}
            open={open}
            add={() => add({ kind: 'asset' })}
            find={find}
            search={search}
            tools={tools}
          />
        )}
      </div>

      {active && (
        <Sheet stowable title={active.payload.title} close={close}>
          {editing ? (
            <Form model={model} item={active} done={() => edit(false)} />
          ) : care ? (
            <ChoreView
              key={active.id}
              model={model}
              work={work}
              care={care}
              later={later}
              open={open}
            >
              {foot}
            </ChoreView>
          ) : (
            <AssetView
              key={active.id}
              model={model}
              work={work}
              item={active}
              open={open}
              add={() => add({ kind: 'chore', about: active })}
              print={() => {
                print([active.id]);
                show('Labels');
              }}
            >
              {foot}
            </AssetView>
          )}
        </Sheet>
      )}
      {waiting && (
        <LaterSheet model={model} work={work} item={waiting} close={() => later(undefined)} />
      )}
      {sheet === 'Plan' && <PlanSheet model={model} close={() => show(undefined)} />}
      {sheet === 'Rooms' && <RoomSheet model={model} close={() => show(undefined)} />}
      {sheet === 'Suggestions' && <StarterSheet model={model} close={() => show(undefined)} />}
      {sheet === 'Labels' && (
        <LabelSheet model={model} start={labels} close={() => show(undefined)} />
      )}
    </>
  );
}
