import { LoadMoreBar } from '@core/connections/Spaces';
import { type Item, makeItem, useItems } from '@core/data/items';
import { turns, useRoomVerbs } from '@core/layout/instruments';
import type { Reference } from '@core/links/types';
import { featureEnabled } from '@core/plugins/live';
import { useShellStore } from '@core/state/shellStore';
import { ModuleMenu } from '@core/ui/ModuleMenu';
import { RecordFoot, useOpenRecord } from '@core/ui/Record';
import { TagInput } from '@core/ui/TagInput';
import {
  diffDaysLocalDate as diff,
  formatLocalDate as format,
  getTodayLocalDate,
  isValidLocalDate,
  type LocalDateString,
} from '@shared/dates/localDate';
import { QRCodeSVG } from 'qrcode.react';
import { useState } from 'react';
import { Meter } from '../../design-system/Figures';
import { Ledger } from '../../design-system/Ledger';
import { Action, Heading } from '../../design-system/Primitives';
import { Empty, Sheet, Tabs } from '../../design-system/Surface';

export interface HomeEntry {
  kind: 'chore' | 'asset';
  title: string;
  room: string;
  cadenceDays?: number;
  lastDone?: LocalDateString;
  purchaseDate?: string;
  warrantyUntil?: string;
  serial?: string;
  body: string;
  areaId?: string;
  tags: string[];
  links: Reference[];
  activity: Record<string, number>;
}

/** Tody-style freshness score (0–100): 100 = freshly done, 0 = due/overdue. */
export function freshnessScore(
  lastDone: LocalDateString | undefined,
  cadenceDays: number,
  today: LocalDateString,
): { pct: number; elapsed: number; due: boolean } {
  if (!lastDone || !isValidLocalDate(lastDone)) return { pct: 0, elapsed: cadenceDays, due: true };
  const elapsed = Math.max(0, diff(lastDone, today));
  const pct = Math.max(
    0,
    Math.min(100, Math.round((1 - elapsed / Math.max(1, cadenceDays)) * 100)),
  );
  return { pct, elapsed, due: elapsed >= cadenceDays };
}

type Row = Item<HomeEntry>;
function useHome() {
  const model = useItems<HomeEntry>('home');
  const today = getTodayLocalDate(model.profile.timezone);
  const chores = model.items
    .filter((i) => i.payload.kind === 'chore')
    .map((item) => {
      const every = item.payload.cadenceDays ?? 14;
      const state = freshnessScore(item.payload.lastDone, every, today);
      return { item, every, state, left: every - state.elapsed };
    })
    .sort((a, b) => a.left - b.left);
  function markDone(item: Row) {
    const { activity } = item.payload;
    void model.update(item, {
      lastDone: today,
      activity: { ...activity, [today]: (activity[today] ?? 0) + 1 },
    });
    useShellStore.getState().pushToast({
      message: `Refreshed “${item.payload.title}”`,
      tone: 'positive',
    });
  }
  return { ...model, today, chores, markDone };
}
type Model = ReturnType<typeof useHome>;
type Chore = Model['chores'][number];
const days = (n: number) => (n === 1 ? '1 day' : `${n} days`);
function nextTime({ state, left }: Chore) {
  if (state.elapsed === 0) return `Done today · again in ${days(left)}`;
  if (left > 0) return `Next in ${days(left)}`;
  return left === 0 ? 'Ready today' : `Ready since ${days(-left)}`;
}

function Form({ model, item, done }: { model: Model; item?: Row; done: () => void }) {
  const { today } = model;
  const [opened] = useState(item);
  const old = opened?.payload;
  const [kind, setKind] = useState<HomeEntry['kind']>(old?.kind ?? 'chore');
  const [title, setTitle] = useState(old?.title ?? '');
  const [room, setRoom] = useState(old?.room ?? 'Kitchen');
  const [cadence, setCadence] = useState(String(old?.cadenceDays ?? 14));
  const [purchaseDate, setPurchaseDate] = useState<string>(old ? (old.purchaseDate ?? '') : today);
  const [warrantyUntil, setWarrantyUntil] = useState(old?.warrantyUntil ?? '');
  const [serial, setSerial] = useState(old?.serial ?? '');
  const [body, setBody] = useState(old?.body ?? '');
  const [tags, setTags] = useState<string[]>(old?.tags ?? []);
  const rooms = [...new Set(model.items.map((i) => i.payload.room))];
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim()) return;
        const entry: HomeEntry = {
          kind,
          title: title.trim(),
          room: room.trim() || 'Home',
          body: body.trim(),
          tags,
          links: old?.links ?? [],
          ...(old?.areaId ? { areaId: old.areaId } : {}),
          activity: old?.activity ?? { [today]: 1 },
          ...(kind === 'chore'
            ? {
                cadenceDays: Math.max(1, Math.min(1825, Math.round(Number(cadence)) || 14)),
                lastDone: old?.lastDone ?? today,
              }
            : {
                ...(purchaseDate ? { purchaseDate } : {}),
                ...(warrantyUntil ? { warrantyUntil } : {}),
                ...(serial.trim() ? { serial: serial.trim() } : {}),
              }),
        };
        const saved = opened
          ? model.edit(opened, { ...opened, payload: entry })
          : model.save(makeItem(model.uid, entry, !model.mine));
        if (saved) done();
      }}
    >
      {!item && (
        <Tabs
          values={['Chore', 'Asset'] as const}
          value={kind === 'chore' ? 'Chore' : 'Asset'}
          set={(v) => setKind(v === 'Chore' ? 'chore' : 'asset')}
        />
      )}
      <label className="field">
        {kind === 'chore' ? 'Upkeep or chore' : 'Asset / Document name'}
        <input
          required
          maxLength={120}
          placeholder={
            kind === 'chore'
              ? 'Replace water filter, Deep clean fridge…'
              : 'Espresso machine, Passport…'
          }
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <div className="controls">
        <label className="field">
          Room / Location
          <input
            maxLength={60}
            list="home-rooms"
            placeholder="Kitchen, Study, Attic…"
            value={room}
            onChange={(e) => setRoom(e.target.value)}
          />
          <datalist id="home-rooms">
            {rooms.map((r) => (
              <option key={r} value={r} />
            ))}
          </datalist>
        </label>
        {kind === 'chore' ? (
          <label className="field">
            Cadence (days)
            <input
              type="number"
              min={1}
              max={1825}
              value={cadence}
              onChange={(e) => setCadence(e.target.value)}
            />
          </label>
        ) : (
          <>
            <label className="field">
              Serial / ID (optional)
              <input
                maxLength={80}
                placeholder="SN-123456"
                value={serial}
                onChange={(e) => setSerial(e.target.value)}
              />
            </label>
            <label className="field">
              Purchased
              <input
                type="date"
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
              />
            </label>
            <label className="field">
              Warranty until
              <input
                type="date"
                value={warrantyUntil}
                onChange={(e) => setWarrantyUntil(e.target.value)}
              />
            </label>
          </>
        )}
      </div>
      <label className="field">
        Notes / Care instructions
        <textarea maxLength={1500} value={body} onChange={(e) => setBody(e.target.value)} />
      </label>
      <TagInput value={tags} onChange={setTags} />
      <div className="sheet-actions">
        <Action type="submit" tone="primary" disabled={!title.trim()}>
          Save {kind}
        </Action>
      </div>
    </form>
  );
}

export function Capture({ onComplete }: { onComplete: () => void }) {
  return <Form model={useHome()} done={onComplete} />;
}

export function Widget() {
  const model = useHome();
  return (
    <div className="widget stack">
      <span className="eyebrow">Upkeep</span>
      <h2>Next Around the House</h2>
      {model.chores.length ? (
        <div className="entries">
          {model.chores.slice(0, 3).map((chore) => (
            <div key={chore.item.id} className="entry">
              <span className="entry-name">
                <strong>{chore.item.payload.title}</strong>
                <small>
                  {chore.item.payload.room} · {nextTime(chore)}
                </small>
              </span>
              {model.canEdit(chore.item) && (
                <Action
                  tone="tonal"
                  aria-label={`Done today: ${chore.item.payload.title}`}
                  onClick={() => model.markDone(chore.item)}
                >
                  Done
                </Action>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="quiet">Track recurring home care and appliance warranties in one place.</p>
      )}
      <Action onClick={() => model.navigate('/p/home')}>Open upkeep</Action>
    </div>
  );
}

function Upkeep({
  model,
  open,
  add,
}: {
  model: Model;
  open: (id: string) => void;
  add: () => void;
}) {
  // Rooms follow the most pressing thing inside them.
  const rooms = new Map<string, Chore[]>();
  for (const chore of model.chores)
    rooms.set(chore.item.payload.room, [...(rooms.get(chore.item.payload.room) ?? []), chore]);
  if (!rooms.size)
    return (
      <Empty motif="hill">
        <h2>A calm rhythm for your home.</h2>
        <p>Add recurring chores or maintenance. Each one simply says when it is next ready.</p>
        {model.canAdd && (
          <Action tone="tonal" onClick={add}>
            Add first chore
          </Action>
        )}
      </Empty>
    );
  const nextUp = model.chores[0];
  return (
    <div className="stack">
      {nextUp && (
        <section className="leaf next-chore" aria-label="Next maintenance action">
          <div className="line">
            <div className="grow">
              <p className="eyebrow">Next up · {nextUp.item.payload.room}</p>
              <button type="button" className="lead" onClick={() => open(nextUp.item.id)}>
                {nextUp.item.payload.title}
              </button>
              <p className="quiet">
                {nextTime(nextUp)} · every {days(nextUp.every)}
              </p>
            </div>
            {model.canEdit(nextUp.item) && (
              <Action tone="primary" onClick={() => model.markDone(nextUp.item)}>
                Done today
              </Action>
            )}
          </div>
        </section>
      )}
      <div className="room-list">
        {[...rooms].map(([room, chores]) => (
          <section key={room} className="dated room">
            <h2>{room}</h2>
            <div className="dated-body">
              {chores.map((chore) => (
                <div key={chore.item.id} className="entry chore">
                  <button type="button" className="entry-name" onClick={() => open(chore.item.id)}>
                    <strong>{chore.item.payload.title}</strong>
                    <small>
                      {nextTime(chore)} · every {days(chore.every)}
                    </small>
                  </button>
                  <div className="freshness">
                    <Meter
                      bare
                      ratio={chore.state.pct / 100}
                      label={`${chore.item.payload.title} freshness`}
                    />
                  </div>
                  {model.canEdit(chore.item) && (
                    <Action
                      tone="tonal"
                      aria-label={`Done today: ${chore.item.payload.title}`}
                      onClick={() => model.markDone(chore.item)}
                    >
                      Done today
                    </Action>
                  )}
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
function warranty(p: HomeEntry, today: LocalDateString) {
  if (!p.warrantyUntil) return '–';
  if (!isValidLocalDate(p.warrantyUntil)) return p.warrantyUntil;
  const left = diff(today, p.warrantyUntil);
  const until = format(p.warrantyUntil, undefined, { dateStyle: 'medium' });
  if (left < 0) return `Ended ${until}`;
  return left <= 60 ? `${until} · ${days(left)} left` : until;
}

export default function Home() {
  const model = useHome();
  const { today } = model;
  const { settings } = model.context('home');
  const tabs = [
    ...(featureEnabled(settings, 'chores', true) ? (['Upkeep'] as const) : []),
    ...(featureEnabled(settings, 'assets', true) ? (['Assets'] as const) : []),
  ];
  const [chosen, setTab] = useState<'Upkeep' | 'Assets'>('Upkeep');
  const tab = tabs.find((t) => t === chosen) ?? tabs[0];
  const [adding, setAdding] = useState(false);
  const [editing, edit] = useState(false);
  const { active, open } = useOpenRecord(model, 'home');
  const show = (id: string) => {
    edit(false);
    open(id);
  };
  const assets = model.items
    .filter((i) => i.payload.kind === 'asset')
    .sort((a, b) => a.payload.title.localeCompare(b.payload.title));
  const chore = model.chores.find((c) => c.item.id === active?.id);
  const history = active
    ? Object.keys(active.payload.activity).filter(isValidLocalDate).sort().reverse().slice(0, 8)
    : [];

  useRoomVerbs([model.canAdd && ['New entry', () => setAdding(true)], ...turns(tabs, setTab)]);
  return (
    <div className="page broad showcase">
      <Heading title="Upkeep" kicker={`${model.space.title} · ${format(today)}`}>
        <ModuleMenu pluginId="home" />
        {model.canAdd && (
          <Action tone="primary" onClick={() => setAdding(true)}>
            Add entry
          </Action>
        )}
      </Heading>
      <div className="page-stock">
        {tabs.length > 1 && tab && <Tabs values={tabs} value={tab} set={setTab} />}

        {tab === 'Upkeep' && <Upkeep model={model} open={show} add={() => setAdding(true)} />}
        {tab === 'Assets' &&
          (assets.length ? (
            <Ledger
              caption="Household assets"
              rows={assets}
              rowKey={(i) => i.id}
              columns={[
                {
                  label: 'Item',
                  role: 'lead',
                  cell: (i) => (
                    <button type="button" onClick={() => show(i.id)}>
                      {i.payload.title}
                    </button>
                  ),
                },
                { label: 'Room', cell: (i) => i.payload.room },
                { label: 'Serial', cell: (i) => i.payload.serial ?? '–' },
                { label: 'Warranty', role: 'figure', cell: (i) => warranty(i.payload, today) },
              ]}
            />
          ) : (
            <Empty motif="hill">
              <h2>Keep serials and warranties close.</h2>
              <p>Record appliances, documents, serial numbers and warranties, with QR labels.</p>
              {model.canAdd && (
                <Action tone="tonal" onClick={() => setAdding(true)}>
                  Add first asset
                </Action>
              )}
            </Empty>
          ))}
        {!tab && (
          <Empty motif="hill">
            <p>Both parts of this module are hidden. Your records are safe.</p>
          </Empty>
        )}
        <LoadMoreBar pluginId="home" />
      </div>

      {adding && (
        <Sheet stowable title="Add home entry" close={() => setAdding(false)}>
          <Form model={model} done={() => setAdding(false)} />
        </Sheet>
      )}
      {active && (
        <Sheet stowable title={active.payload.title} close={() => open(undefined)}>
          {editing ? (
            <Form model={model} item={active} done={() => edit(false)} />
          ) : (
            <>
              {chore ? (
                <div className="line">
                  <div className="grow">
                    <p className="lead">{nextTime(chore)}</p>
                    <p className="quiet">
                      {active.payload.room} · every {days(chore.every)}
                    </p>
                  </div>
                  {model.canEdit(active) && (
                    <Action tone="primary" onClick={() => model.markDone(active)}>
                      Done today
                    </Action>
                  )}
                </div>
              ) : (
                <dl className="facts">
                  <dt>Kept in</dt>
                  <dd>{active.payload.room}</dd>
                  {active.payload.serial && (
                    <>
                      <dt>Serial</dt>
                      <dd>{active.payload.serial}</dd>
                    </>
                  )}
                  {active.payload.purchaseDate && isValidLocalDate(active.payload.purchaseDate) && (
                    <>
                      <dt>Purchased</dt>
                      <dd>
                        {format(active.payload.purchaseDate, undefined, { dateStyle: 'long' })}
                      </dd>
                    </>
                  )}
                  <dt>Warranty</dt>
                  <dd>{warranty(active.payload, today)}</dd>
                </dl>
              )}
              {active.payload.body && <p className="record-text">{active.payload.body}</p>}
              {chore && history.length > 0 && (
                <section className="record-block" aria-label="History">
                  <h3 className="eyebrow">Last done</h3>
                  <p>{history.map((d) => format(d)).join(' · ')}</p>
                </section>
              )}
              {active.payload.kind === 'asset' && (
                <section className="record-block print-label" aria-label="Item label">
                  <h3 className="eyebrow">Label</h3>
                  <div className="line">
                    <span className="qr">
                      <QRCodeSVG
                        value={`${location.origin}/p/home/item/${active.id}`}
                        size={132}
                        marginSize={2}
                      />
                    </span>
                    <p className="grow">
                      <strong>{active.payload.title}</strong>
                      <span className="quiet">Scan to open this record in Trifena.</span>
                    </p>
                  </div>
                  <Action className="no-print" onClick={() => window.print()}>
                    Print label
                  </Action>
                </section>
              )}
              <RecordFoot
                model={model}
                item={active}
                plugin="home"
                edit={() => edit(true)}
                close={() => open(undefined)}
              />
            </>
          )}
        </Sheet>
      )}
    </div>
  );
}
