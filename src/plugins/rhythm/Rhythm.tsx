import { turns, useRoomVerbs } from '@core/layout/instruments';
import type { HandoffDraft } from '@core/plugins/types';
import { ModuleMenu } from '@core/ui/ModuleMenu';
import { useOpenRecord } from '@core/ui/Record';
import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  formatLocalDate as format,
} from '@shared/dates/localDate';
import { useRef, useState } from 'react';
import { Action, Heading } from '../../design-system/Primitives';
import { Sheet, Tabs } from '../../design-system/Surface';
import { Agenda, plansOf, Quick, Sources, stretch } from './Agenda';
import { Countdowns, countdownsOf, Lead } from './Countdowns';
import { Event } from './Event';
import { type Happening, happening, kinds, nextOf } from './engine';
import { Filter, Found, type Lens, narrowed, noLens, useSourcesOff } from './Filter';
import { Form, type Start } from './Form';
import { saveFile } from './file';
import { Import } from './Import';
import { TotalsPage } from './Totals';
import { stepFocus, useKeys, useTime } from './useTime';

export { Widget } from './Widget';

export function Capture({ onComplete, draft }: { onComplete: () => void; draft?: HandoffDraft }) {
  return <Form model={useTime()} start={{ draft }} done={onComplete} />;
}

type Tab = 'Agenda' | 'Countdowns';

export default function Rhythm() {
  const model = useTime();
  const { today, now, zone, parts, flags, rows } = model;
  const tabs: Tab[] = ['Agenda', ...(parts.countdowns ? (['Countdowns'] as const) : [])];
  const [chosen, setTab] = useState<Tab>('Agenda');
  const tab = tabs.includes(chosen) ? chosen : 'Agenda';
  const [from, setFrom] = useState<Day>(today);
  const [times, setTimes] = useState(1);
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
    setTab('Agenda');
  };

  useRoomVerbs([
    create && ['New event', () => create()],
    ['Today', toToday],
    ...turns(tabs.slice(1), setTab),
  ]);
  useKeys({
    n: create && (() => create()),
    t: toToday,
    j: () => stepFocus(1),
    k: () => stepFocus(-1),
    e: () => {
      const row = document.activeElement;
      if (!(row instanceof HTMLElement) || !row.matches('[data-stop]')) return;
      editNext.current = true;
      row.click();
      editNext.current = false;
    },
    '/': () => document.querySelector<HTMLElement>('[data-find]')?.focus(),
  });
  if (model.scope === 'summary_only') return <TotalsPage model={model} />;

  const h =
    active &&
    (at?.id === active.id
      ? happening(active.id, active.payload, at.of, zone)
      : nextOf(active, today, zone, now));
  const seen = narrowed(rows, lens);
  const to = add(from, stretch * times - 1);
  const [soonest] = parts.countdowns ? countdownsOf(model, rows).ahead : [];
  const files = flags.ics && (model.canAdd || rows.length > 0);
  return (
    <div className="page broad showcase">
      <Heading title="Time" kicker={`${model.space.title} · ${format(today)}`}>
        <ModuleMenu pluginId="rhythm" />
        {create && (
          <Action tone="primary" onClick={() => create()}>
            New event
          </Action>
        )}
      </Heading>
      <div className="page-stock">
        <Quick
          model={model}
          added={(day) => {
            choose(day);
            setTab('Agenda');
          }}
        />
        {tabs.length > 1 && <Tabs values={tabs} value={tab} set={setTab} />}
        {tab === 'Countdowns' ? (
          <Countdowns
            model={model}
            rows={rows}
            open={open}
            create={create && (() => create({ kind: 'countdown' }))}
          />
        ) : (
          <Sources model={model} from={from} to={to}>
            {(days) => (
              <div className="spread">
                <div className="stack">
                  <Filter
                    model={model}
                    lens={lens}
                    look={look}
                    days={days}
                    off={off}
                    turn={turn}
                    count={seen.length}
                  />
                  {lens.find.trim() ? (
                    <Found model={model} rows={seen} find={lens.find} open={open} />
                  ) : (
                    <Agenda
                      model={model}
                      rows={seen}
                      days={days}
                      guests={lens.tag || lens.kind ? [] : plansOf(days, today, off)}
                      from={from}
                      to={to}
                      choose={choose}
                      more={() => setTimes(times + 1)}
                      open={open}
                      create={create}
                    />
                  )}
                </div>
                <aside className="stack">
                  {soonest && (
                    <Lead h={soonest} model={model} open={open} eyebrow="Next countdown" />
                  )}
                  {files && (
                    <section className="record-block" aria-label="Calendar files">
                      <h2 className="eyebrow">Calendar files</h2>
                      <p className="quiet">
                        Bring events in or take them out as an .ics file. Trifena has no live
                        connection to other calendars: their servers do not let a browser read them.
                      </p>
                      <div className="line">
                        {model.canAdd && (
                          <Action onClick={() => setImporting(true)}>Import .ics</Action>
                        )}
                        {rows.length > 0 && (
                          <Action onClick={() => void saveFile(model, rows, 'Trifena Time')}>
                            Export all
                          </Action>
                        )}
                        {seen.length > 0 && seen.length < rows.length && (
                          <Action
                            onClick={() =>
                              void saveFile(model, seen, lens.tag || lens.find || 'Selection')
                            }
                          >
                            Export these {seen.length}
                          </Action>
                        )}
                      </div>
                    </section>
                  )}
                </aside>
              </div>
            )}
          </Sources>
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
