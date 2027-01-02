import { Tip } from '@core/guide/Tip';
import { turns, useRoomVerbs } from '@core/layout/instruments';
import type { HandoffDraft } from '@core/plugins/types';
import { ModuleMenu } from '@core/ui/ModuleMenu';
import { useOpenRecord } from '@core/ui/Record';
import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  formatLocalDate as format,
  getWeekStartLocalDate,
} from '@shared/dates/localDate';
import { useRef, useState } from 'react';
import { Action, Heading } from '../../design-system/Primitives';
import { Sheet, Tabs } from '../../design-system/Surface';
import { useMedia } from '../../design-system/useMedia';
import { Agenda, plansOf, Quick, Sources, stretch } from './Agenda';
import { Countdowns, countdownsOf, Lead } from './Countdowns';
import { Event } from './Event';
import { type Happening, happening, kinds, nextOf, type ToPlan } from './engine';
import { Filter, Found, type Lens, narrowed, noLens, useSourcesOff } from './Filter';
import { Form, type Start } from './Form';
import { saveFile } from './file';
import { Import } from './Import';
import { aroundMonth, MonthView, SmallMonth } from './MonthView';
import { Quarter } from './Quarter';
import { TotalsPage } from './Totals';
import { type Model, type Row, stepFocus, useKeys, useTime } from './useTime';
import { aroundWeek, Plan, Week } from './Week';

export { Widget } from './Widget';

function Files({
  model,
  rows,
  seen,
  name,
  bringIn,
}: {
  model: Model;
  rows: Row[];
  /** What the filter leaves over. */
  seen: Row[];
  name: string;
  bringIn: () => void;
}) {
  return (
    <section className="record-block" aria-label="Calendar files">
      <Tip about="rhythm.files" name="calendar files">
        <h2 className="eyebrow">Calendar files</h2>
      </Tip>
      <p className="quiet">
        Bring events in or take them out as an .ics file. Trifena has no live connection to other
        calendars: their servers do not let a browser read them.
      </p>
      <div className="line">
        {model.canAdd && <Action onClick={bringIn}>Import .ics</Action>}
        {rows.length > 0 && (
          <Action onClick={() => void saveFile(model, rows, 'Trifena Time')}>Export all</Action>
        )}
        {seen.length > 0 && seen.length < rows.length && (
          <Action onClick={() => void saveFile(model, seen, name || 'Selection')}>
            Export these {seen.length}
          </Action>
        )}
      </div>
    </section>
  );
}

export function Capture({ onComplete, draft }: { onComplete: () => void; draft?: HandoffDraft }) {
  return <Form model={useTime()} start={{ draft }} done={onComplete} />;
}

type Tab = 'Agenda' | 'Week' | 'Month' | 'Quarter' | 'Countdowns';

export default function Rhythm() {
  const model = useTime();
  const { today, now, zone, parts, flags, rows, weekStart } = model;
  const wide = useMedia('(min-width: 1100px)');
  const tabs: Tab[] = [
    'Agenda',
    ...(flags.week ? (['Week', 'Month', 'Quarter'] as const) : []),
    ...(parts.countdowns ? (['Countdowns'] as const) : []),
  ];
  const [chosen, setTab] = useState<Tab>();
  // A desk has room to plan a week. In the hand it is what comes next that counts.
  const start: Tab = wide && flags.week ? 'Week' : 'Agenda';
  const tab = chosen && tabs.includes(chosen) ? chosen : start;
  const [from, setFrom] = useState<Day>(today);
  const [times, setTimes] = useState(1);
  const [held, hold] = useState<ToPlan>();
  const [adding, setAdding] = useState<Start>();
  const [importing, setImporting] = useState(false);
  const [editing, edit] = useState(false);
  const [at, setAt] = useState<{ id: string; of: Day }>();
  const [lens, look] = useState<Lens>(noLens);
  const [off, turn] = useSourcesOff(model);
  const editNext = useRef(false);
  const { active, open: show } = useOpenRecord(model, 'rhythm');

  const open = ({ id, of }: Happening) => {
    edit(editNext.current);
    editNext.current = false;
    setAt({ id, of });
    show(id);
  };
  const close = () => {
    edit(false);
    show(undefined);
  };
  const choose = (day: Day) => {
    setTimes(1);
    setFrom(day);
  };
  const create = model.canAdd ? (start: Start = {}) => setAdding(start) : undefined;
  const toToday = () => {
    choose(today);
    if (tab === 'Countdowns' || tab === 'Quarter') setTab(start);
  };

  useRoomVerbs([
    create && ['New event', () => create()],
    ['Today', toToday],
    ...turns(
      tabs.filter((t) => t !== tab),
      setTab,
    ),
  ]);
  useKeys({
    n: create && (() => create()),
    t: toToday,
    j: () => stepFocus(1),
    k: () => stepFocus(-1),
    e: () => {
      const row = document.activeElement;
      if (!(row instanceof HTMLElement) || !row.matches('[data-row]')) return;
      editNext.current = true;
      row.click();
      editNext.current = false;
    },
    '/': () => {
      const field = document.querySelector<HTMLElement>('[data-find]');
      const fold = field?.closest('details');
      if (fold) fold.open = true;
      field?.focus();
    },
  });
  if (model.scope === 'summary_only') return <TotalsPage model={model} />;

  const h =
    active &&
    (at?.id === active.id
      ? happening(active.id, active.payload, at.of, zone)
      : nextOf(active, today, zone, now));
  const seen = narrowed(rows, lens);
  const range = {
    Agenda: { from, to: add(from, stretch * times - 1) },
    Week: aroundWeek(getWeekStartLocalDate(from, weekStart), today),
    Month: aroundMonth(from),
  };
  const [soonest] = parts.countdowns ? countdownsOf(model, rows).ahead : [];
  const files = flags.ics && (model.canAdd || rows.length > 0) && (
    <Files
      model={model}
      rows={rows}
      seen={seen}
      name={lens.tag || lens.find}
      bringIn={() => setImporting(true)}
    />
  );
  const calendar = (view: keyof typeof range) => (
    <Sources model={model} {...range[view]}>
      {(days) => {
        const guests = lens.tag || lens.kind ? [] : plansOf(days, today, off);
        const filter = (
          <Filter
            model={model}
            lens={lens}
            look={look}
            days={days}
            off={off}
            turn={turn}
            count={seen.length}
          />
        );
        const found = lens.find.trim() ? (
          <Found model={model} rows={seen} find={lens.find} open={open} />
        ) : undefined;
        const missing = !!days?.missing.length && (
          <p className="quiet">
            Not shown, because they did not answer: {days.missing.join(', ')}.
          </p>
        );
        const shared = { model, rows: seen, guests, from, choose, open, create };
        const plan = create && parts.blocks && flags.sources && (
          <Plan model={model} days={days} from={from} hold={hold} create={create} />
        );
        if (view === 'Week')
          return wide ? (
            <div className="time-desk">
              <aside className="stack">
                <SmallMonth model={model} rows={seen} from={from} choose={choose} />
                {plan}
                {filter}
                {files}
              </aside>
              <div className="stack">
                {found ?? <Week {...shared} held={held} />}
                {missing}
              </div>
            </div>
          ) : (
            <>
              {filter}
              {found ?? <Week {...shared} held={held} />}
              {missing}
              {plan}
              {files}
            </>
          );
        if (view === 'Month')
          return (
            <>
              {filter}
              {found ?? <MonthView {...shared} />}
              {missing}
            </>
          );
        return (
          <div className="spread">
            <div className="stack">
              {filter}
              {found ?? (
                <Agenda
                  {...shared}
                  to={range.Agenda.to}
                  more={() => setTimes(times + 1)}
                  bringIn={flags.ics && model.canAdd ? () => setImporting(true) : undefined}
                />
              )}
              {missing}
            </div>
            <aside className="stack">
              {soonest && <Lead h={soonest} model={model} open={open} eyebrow="Next countdown" />}
              {files}
            </aside>
          </div>
        );
      }}
    </Sources>
  );
  return (
    <div className="page broad showcase">
      <Heading
        room="rhythm"
        title="Time"
        kicker={`${model.space.title} · ${format(today)}`}
        tip={<Tip about="rhythm.room" name="Time" />}
      >
        <ModuleMenu pluginId="rhythm" />
        {create && (
          <Action tone="primary" onClick={() => create()}>
            New event
          </Action>
        )}
      </Heading>
      <div className="page-stock">
        <div className="time-head">
          <Quick
            model={model}
            added={(day) => {
              choose(day);
              if (tab === 'Countdowns' || tab === 'Quarter') setTab(start);
            }}
          />
          {tabs.length > 1 && <Tabs values={tabs} value={tab} set={setTab} />}
        </div>
        {tab === 'Countdowns' ? (
          <Countdowns
            model={model}
            rows={rows}
            open={open}
            create={create && (() => create({ kind: 'countdown' }))}
          />
        ) : tab === 'Quarter' ? (
          <Quarter
            model={model}
            rows={rows}
            from={from}
            choose={choose}
            openWeek={(day) => {
              choose(day);
              setTab('Week');
            }}
            openTag={(tag) => {
              look({ ...noLens, tag });
              setTab('Agenda');
            }}
          />
        ) : (
          calendar(tab)
        )}
      </div>

      {adding && (
        <Sheet stowable title="New event" close={() => setAdding(undefined)}>
          <Form model={model} start={adding} done={() => setAdding(undefined)} />
        </Sheet>
      )}
      {importing && (
        <Sheet title="Import a calendar file" close={() => setImporting(false)}>
          <Import model={model} close={() => setImporting(false)} />
        </Sheet>
      )}
      {active && h && (
        <Sheet
          stowable
          title={
            editing ? `Edit ${kinds[active.payload.kind].toLowerCase()}` : active.payload.title
          }
          close={close}
        >
          {editing ? (
            <Form
              model={model}
              item={active}
              of={h.of}
              done={(id) => {
                edit(false);
                setAt(undefined);
                show(id);
              }}
            />
          ) : (
            <Event
              model={model}
              item={active}
              h={h}
              open={open}
              edit={() => edit(true)}
              close={close}
            />
          )}
        </Sheet>
      )}
    </div>
  );
}
