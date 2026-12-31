import { change } from '@core/data/documents';
import { type Item, makeItem, useItems } from '@core/data/items';
import { turns, useRoomVerbs } from '@core/layout/instruments';
import { featureEnabled } from '@core/plugins/live';
import { useShellStore } from '@core/state/shellStore';
import { ModuleMenu } from '@core/ui/ModuleMenu';
import { RecordFoot, useOpenRecord } from '@core/ui/Record';
import { TagInput } from '@core/ui/TagInput';
import {
  type LocalDateString as Day,
  formatLocalDate as format,
  getTodayLocalDate,
  isValidLocalDate,
} from '@shared/dates/localDate';
import { type ChangeEvent, useState } from 'react';
import { Dated } from '../../design-system/Dated';
import { Action, Heading } from '../../design-system/Primitives';
import { Empty, Sheet, Tabs } from '../../design-system/Surface';
import { distance, inWords, type Kind, kinds, nextOf, type RhythmEntry } from './engine';

type Row = Item<RhythmEntry>;
function useRhythm() {
  const model = useItems<RhythmEntry>('rhythm');
  const today = getTodayLocalDate(model.profile.timezone);
  const dated = model.items
    .map((item) => ({ item, day: nextOf(item, today, model.profile.timezone).day }))
    .sort(
      (a, b) =>
        a.day.localeCompare(b.day) ||
        (a.item.payload.time ?? '').localeCompare(b.item.payload.time ?? ''),
    );
  return { ...model, today, dated };
}
type Model = ReturnType<typeof useRhythm>;

function Form({ model, item, done }: { model: Model; item?: Row; done: () => void }) {
  const [opened] = useState(item);
  const old = opened?.payload;
  const [kind, setKind] = useState<Kind>(old?.kind ?? 'event');
  const [title, setTitle] = useState(old?.title ?? '');
  const [date, setDate] = useState<string>(old?.date ?? model.today);
  const [time, setTime] = useState(old?.time ?? '');
  const [duration, setDuration] = useState(old?.durationMins ? String(old.durationMins) : '');
  const [repeatYearly, setRepeatYearly] = useState(!!old?.repeatYearly);
  const [body, setBody] = useState(old?.body ?? '');
  const [tags, setTags] = useState<string[]>(old?.tags ?? []);
  const names = Object.values(kinds);

  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim() || !isValidLocalDate(date)) return;
        const entry: RhythmEntry = {
          kind,
          title: title.trim(),
          date,
          ...(time && kind !== 'countdown' ? { time } : {}),
          ...(Number(duration) > 0 && kind !== 'countdown'
            ? { durationMins: Math.round(Number(duration)) }
            : {}),
          repeatYearly,
          body: body.trim(),
          tags,
          links: old?.links ?? [],
          ...(old?.areaId ? { areaId: old.areaId } : {}),
          activity: old?.date === date ? old.activity : { [date]: 1 },
        };
        const saved = opened
          ? model.edit(opened, { ...opened, payload: entry })
          : model.save(makeItem(model.uid, entry, !model.mine));
        if (saved) done();
      }}
    >
      <Tabs
        values={names}
        value={kinds[kind]}
        set={(name) =>
          setKind((Object.keys(kinds) as Kind[]).find((k) => kinds[k] === name) ?? 'event')
        }
      />
      <label className="field">
        Title
        <input
          required
          maxLength={120}
          placeholder={kind === 'countdown' ? 'Kyoto trip, Anniversary…' : 'Dentist, Deep work…'}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <div className="controls">
        <label className="field">
          Date
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        {kind !== 'countdown' && (
          <>
            <label className="field">
              Time (optional)
              <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
            </label>
            <label className="field">
              Minutes
              <input
                type="number"
                min={5}
                max={1440}
                placeholder="45"
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
              />
            </label>
          </>
        )}
      </div>
      <label className="check-line">
        <input
          type="checkbox"
          checked={repeatYearly}
          onChange={(e) => setRepeatYearly(e.target.checked)}
        />
        Repeat yearly (anniversary / birthday)
      </label>
      <label className="field">
        Notes
        <textarea maxLength={1500} value={body} onChange={(e) => setBody(e.target.value)} />
      </label>
      <TagInput value={tags} onChange={setTags} />
      <div className="sheet-actions">
        <Action type="submit" tone="primary" disabled={!title.trim() || !isValidLocalDate(date)}>
          Save {kinds[kind].toLowerCase()}
        </Action>
      </div>
    </form>
  );
}

export function Capture({ onComplete }: { onComplete: () => void }) {
  return <Form model={useRhythm()} done={onComplete} />;
}

export function Widget() {
  const model = useRhythm();
  const ahead = model.dated.filter((d) => d.day >= model.today).slice(0, 4);
  return (
    <div className="widget stack">
      <span className="eyebrow">Time</span>
      <h2>Coming Up</h2>
      {ahead.length ? (
        <div className="entries">
          {ahead.map(({ item, day }) => (
            <div key={item.id} className="entry">
              <span className="entry-name">
                <strong>{item.payload.title}</strong>
                <small>
                  {format(day)}
                  {item.payload.time && ` · ${item.payload.time}`}
                </small>
              </span>
              <span className="pill accent">{inWords(day, model.today)}</span>
            </div>
          ))}
        </div>
      ) : (
        <p className="quiet">Add a countdown or a gentle time block to anchor what’s ahead.</p>
      )}
      <Action onClick={() => model.navigate('/p/rhythm')}>Open time</Action>
    </div>
  );
}

function Slot({ item, open }: { item: Row; open: (i: Row) => void }) {
  const { kind, title, time, durationMins, body } = item.payload;
  return (
    <button
      type="button"
      className="slot"
      data-kind={kind}
      // The length of a block follows its minutes, within what a list can hold.
      style={{ minHeight: `${Math.min(9, 3.25 + (durationMins ?? 0) / 30)}rem` }}
      onClick={() => open(item)}
    >
      <span className="slot-time">
        {time || 'All day'}
        {durationMins && <small>{durationMins} min</small>}
      </span>
      <span className="slot-name">
        <strong>{title}</strong>
        <small>{body || kinds[kind]}</small>
      </span>
    </button>
  );
}
function Remaining({ day, today }: { day: Day; today: Day }) {
  const { figure, rest } = distance(day, today);
  return (
    <p className="interval">
      <strong data-word={!rest}>{figure}</strong>
      {rest && ` ${rest}`}
    </p>
  );
}

export default function Rhythm() {
  const model = useRhythm();
  const { today } = model;
  const { settings } = model.context('rhythm');
  const showCountdowns = featureEnabled(settings, 'countdowns', true);
  const showIcs = featureEnabled(settings, 'ics', true);
  const [chosen, setTab] = useState<'Agenda' | 'Countdowns'>('Agenda');
  const tab = showCountdowns ? chosen : 'Agenda';
  const [adding, setAdding] = useState(false);
  const [editing, edit] = useState(false);
  const { active, open: show } = useOpenRecord(model, 'rhythm');
  const open = (item: Row) => {
    edit(false);
    show(item.id);
  };

  const countdowns = model.dated.filter((d) => d.item.payload.kind === 'countdown');
  const waiting = countdowns.filter((d) => d.day >= today);
  const passed = countdowns.filter((d) => d.day < today).reverse();
  const agenda = model.dated.filter((d) => d.item.payload.kind !== 'countdown');
  const earlier = agenda.filter((d) => d.day < today).reverse();
  const days = new Map<Day, Row[]>();
  for (const { item, day } of agenda)
    if (day >= today) days.set(day, [...(days.get(day) ?? []), item]);
  const next = waiting[0];

  async function importIcs(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const { readFile, toRows } = await import('./calendar');
    const { incoming } = readFile(await file.text(), [...model.items, ...model.deleted], {
      home: model.profile.timezone,
      circle: !model.mine,
      root: model.space.root,
    });
    const items = toRows(incoming, model.uid, !model.mine);
    for (let i = 0; i < items.length; i += 100)
      model.repo.post(items.slice(i, i + 100).map((item) => change(model.path, item)));
    useShellStore
      .getState()
      .pushToast({ message: `Imported ${items.length} calendar events`, tone: 'positive' });
  }
  async function download() {
    const { exportEvents } = await import('./calendar');
    const text = exportEvents(model.items, 'Trifena');
    const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `trifena-time-${today}.ics`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  useRoomVerbs([
    model.canAdd && ['New event', () => setAdding(true)],
    ...turns(['Agenda', 'Countdowns'] as const, setTab),
  ]);
  return (
    <div className="page broad showcase">
      <Heading title="Time" kicker={`${model.space.title} · ${format(today)}`}>
        <ModuleMenu pluginId="rhythm" />
        {model.canAdd && (
          <Action tone="primary" onClick={() => setAdding(true)}>
            Add event
          </Action>
        )}
      </Heading>
      <div className="page-stock">
        {showCountdowns && (
          <Tabs values={['Agenda', 'Countdowns'] as const} value={tab} set={setTab} />
        )}

        {tab === 'Countdowns' ? (
          countdowns.length ? (
            <>
              {next && (
                <button
                  type="button"
                  className="leaf countdown-lead"
                  onClick={() => open(next.item)}
                >
                  <span className="eyebrow">Next · {format(next.day)}</span>
                  <Remaining day={next.day} today={today} />
                  <span className="lead">{next.item.payload.title}</span>
                  {next.item.payload.body && (
                    <span className="quiet">{next.item.payload.body}</span>
                  )}
                </button>
              )}
              <div className="countdowns">
                {[...waiting.slice(1), ...passed].map(({ item, day }) => (
                  <button
                    key={item.id}
                    type="button"
                    className="countdown"
                    onClick={() => open(item)}
                  >
                    <Remaining day={day} today={today} />
                    <strong>{item.payload.title}</strong>
                    <small>
                      {format(day)}
                      {item.payload.repeatYearly && ' · every year'}
                    </small>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <Empty motif="boat">
              <h2>A day worth looking forward to.</h2>
              <p>Name a trip, anniversary, or milestone to count down toward calmly.</p>
              {model.canAdd && (
                <Action tone="tonal" onClick={() => setAdding(true)}>
                  Add a countdown
                </Action>
              )}
            </Empty>
          )
        ) : (
          <div className="spread">
            <div className="rhythm-days">
              {days.size ? (
                [...days].map(([day, rows]) => (
                  <Dated key={day} day={day} today={today}>
                    {rows.map((item) => (
                      <Slot key={item.id} item={item} open={open} />
                    ))}
                  </Dated>
                ))
              ) : (
                <Empty motif="boat">
                  <h2>An unhurried calendar.</h2>
                  <p>Nothing ahead yet. The day is yours.</p>
                  {model.canAdd && (
                    <Action tone="tonal" onClick={() => setAdding(true)}>
                      Plan an event
                    </Action>
                  )}
                </Empty>
              )}
              {earlier.length > 0 && (
                <details className="disclosure">
                  <summary>Earlier · {earlier.length}</summary>
                  <div className="entries">
                    {earlier.map(({ item, day }) => (
                      <div key={item.id} className="entry">
                        <button type="button" className="entry-name" onClick={() => open(item)}>
                          <strong>{item.payload.title}</strong>
                          <small>{format(day)}</small>
                        </button>
                        <span className="quiet">{inWords(day, today)}</span>
                      </div>
                    ))}
                  </div>
                </details>
              )}
            </div>
            <aside className="stack">
              {showCountdowns && next && (
                <button
                  type="button"
                  className="leaf countdown-lead"
                  onClick={() => open(next.item)}
                >
                  <span className="eyebrow">Next countdown</span>
                  <Remaining day={next.day} today={today} />
                  <span className="lead">{next.item.payload.title}</span>
                </button>
              )}
              {showIcs && (
                <section className="record-block" aria-label="Calendar files">
                  <h2 className="eyebrow">Calendar files</h2>
                  <p className="quiet">
                    Move events in or out as a standard .ics file. It stays on this device.
                  </p>
                  <div className="line">
                    {model.canAdd && (
                      <label className="action file">
                        Import .ics
                        <input
                          type="file"
                          accept=".ics,text/calendar"
                          className="sr-only"
                          onChange={(e) => void importIcs(e)}
                        />
                      </label>
                    )}
                    {model.items.length > 0 && (
                      <Action onClick={() => void download()}>Export .ics</Action>
                    )}
                  </div>
                </section>
              )}
            </aside>
          </div>
        )}
      </div>

      {adding && (
        <Sheet stowable title="New event or countdown" close={() => setAdding(false)}>
          <Form model={model} done={() => setAdding(false)} />
        </Sheet>
      )}
      {active && (
        <Sheet stowable title={active.payload.title} close={() => show(undefined)}>
          {editing ? (
            <Form model={model} item={active} done={() => edit(false)} />
          ) : (
            <>
              <div>
                <Remaining day={nextOf(active, today, model.profile.timezone).day} today={today} />
                <p>
                  {format(nextOf(active, today, model.profile.timezone).day, undefined, {
                    dateStyle: 'full',
                  })}
                  {active.payload.time && ` · ${active.payload.time}`}
                  {active.payload.durationMins && ` · ${active.payload.durationMins} minutes`}
                </p>
                {active.payload.repeatYearly && (
                  <p className="quiet">
                    Every year since {format(active.payload.date, undefined, { dateStyle: 'long' })}
                  </p>
                )}
              </div>
              {active.payload.body && <p className="record-text">{active.payload.body}</p>}
              <RecordFoot
                model={model}
                item={active}
                plugin="rhythm"
                edit={() => edit(true)}
                close={() => show(undefined)}
              />
            </>
          )}
        </Sheet>
      )}
    </div>
  );
}
