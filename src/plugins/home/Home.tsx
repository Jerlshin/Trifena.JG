import { LoadMoreBar } from '@core/connections/Spaces';
import { type Item, makeItem, useItems } from '@core/data/items';
import { Related } from '@core/links/Related';
import type { Reference } from '@core/links/types';
import { featureEnabled } from '@core/plugins/live';
import { useShellStore } from '@core/state/shellStore';
import { ModuleMenu } from '@core/ui/ModuleMenu';
import { Comments, Sharing } from '@core/ui/Sharing';
import { Empty, Meter, Sheet, Tabs } from '@core/ui/Surface';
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

function Form({
  model,
  done,
}: {
  model: ReturnType<typeof useItems<HomeEntry>>;
  done: () => void;
}) {
  const today = getTodayLocalDate(model.profile.timezone);
  const [kind, setKind] = useState<'chore' | 'asset'>('chore');
  const [title, setTitle] = useState('');
  const [room, setRoom] = useState('Kitchen');
  const [cadenceDays, setCadenceDays] = useState(14);
  const [purchaseDate, setPurchaseDate] = useState<string>(today);
  const [warrantyUntil, setWarrantyUntil] = useState('');
  const [serial, setSerial] = useState('');
  const [body, setBody] = useState('');
  const [tags, setTags] = useState<string[]>([]);

  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim()) return;
        const entry: HomeEntry =
          kind === 'chore'
            ? {
                kind: 'chore',
                title: title.trim(),
                room: room.trim() || 'Home',
                cadenceDays: Math.max(1, cadenceDays),
                lastDone: today,
                body: body.trim(),
                tags,
                links: [],
                activity: { [today]: 1 },
              }
            : {
                kind: 'asset',
                title: title.trim(),
                room: room.trim() || 'Home',
                purchaseDate,
                ...(warrantyUntil ? { warrantyUntil } : {}),
                ...(serial.trim() ? { serial: serial.trim() } : {}),
                body: body.trim(),
                tags,
                links: [],
                activity: { [today]: 1 },
              };
        void model.save(makeItem(model.uid, entry, !model.mine));
        done();
      }}
    >
      <Tabs values={['chore', 'asset'] as const} value={kind} set={setKind} />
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
      <div className="split">
        <label className="field">
          Room / Location
          <input
            maxLength={60}
            placeholder="Kitchen, Study, Attic…"
            value={room}
            onChange={(e) => setRoom(e.target.value)}
          />
        </label>
        {kind === 'chore' ? (
          <label className="field">
            Cadence (days)
            <input
              type="number"
              min={1}
              max={1825}
              value={cadenceDays}
              onChange={(e) => setCadenceDays(Number(e.target.value) || 14)}
            />
          </label>
        ) : (
          <label className="field">
            Serial / ID (optional)
            <input
              maxLength={80}
              placeholder="SN-123456"
              value={serial}
              onChange={(e) => setSerial(e.target.value)}
            />
          </label>
        )}
      </div>
      {kind === 'asset' && (
        <div className="split">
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
        </div>
      )}
      <label className="field">
        Notes / Care instructions
        <textarea maxLength={1500} value={body} onChange={(e) => setBody(e.target.value)} />
      </label>
      <TagInput value={tags} onChange={setTags} />
      <button type="submit" className="action primary" disabled={!title.trim()}>
        Save {kind === 'chore' ? 'chore' : 'asset'}
      </button>
    </form>
  );
}

export function Capture({ onComplete }: { onComplete: () => void }) {
  return <Form model={useItems<HomeEntry>('home')} done={onComplete} />;
}

export function Widget() {
  const model = useItems<HomeEntry>('home');
  const today = getTodayLocalDate(model.profile.timezone);
  const chores = model.items
    .filter((i) => i.payload.kind === 'chore')
    .map((item) => ({
      item,
      state: freshnessScore(item.payload.lastDone, item.payload.cadenceDays ?? 14, today),
    }))
    .sort((a, b) => a.state.pct - b.state.pct)
    .slice(0, 3);

  function markDone(item: Item<HomeEntry>) {
    void model.save({
      ...item,
      payload: {
        ...item.payload,
        lastDone: today,
        activity: { ...item.payload.activity, [today]: (item.payload.activity[today] ?? 0) + 1 },
      },
    });
  }

  return (
    <div className="widget stack">
      <span className="eyebrow">Home &amp; Assets</span>
      <h2>Freshness Rhythm</h2>
      {chores.length ? (
        chores.map(({ item, state }) => (
          <div key={item.id} className="stack tight rule">
            <div className="line">
              <span className="grow">
                <strong>{item.payload.title}</strong>
                <span className="block quiet">
                  {item.payload.room} · {state.elapsed}d ago
                </span>
              </span>
              {model.canEdit(item) && (
                <button type="button" className="action tonal" onClick={() => markDone(item)}>
                  Done
                </button>
              )}
            </div>
            <Meter value={state.pct} max={100} label={`${item.payload.title} freshness`} />
          </div>
        ))
      ) : (
        <p className="quiet">
          Track recurring home care and appliance warranties in one calm vault.
        </p>
      )}
      <button type="button" className="action" onClick={() => model.navigate('/p/home')}>
        Open home
      </button>
    </div>
  );
}

export default function Home() {
  const model = useItems<HomeEntry>('home');
  const ctx = model.context('home');
  const showChores = featureEnabled(ctx.settings, 'chores', true);
  const showAssets = featureEnabled(ctx.settings, 'assets', true);
  const today = getTodayLocalDate(model.profile.timezone);
  const [tab, setTab] = useState<'Upkeep' | 'Assets'>('Upkeep');
  const [adding, setAdding] = useState(false);
  const [active, setActive] = useState<Item<HomeEntry>>();

  const chores = model.items
    .filter((i) => i.payload.kind === 'chore')
    .map((item) => ({
      item,
      state: freshnessScore(item.payload.lastDone, item.payload.cadenceDays ?? 14, today),
    }))
    .sort((a, b) => a.state.pct - b.state.pct);

  const assets = model.items
    .filter((i) => i.payload.kind === 'asset')
    .sort((a, b) => a.payload.title.localeCompare(b.payload.title));

  function markDone(item: Item<HomeEntry>) {
    void model.save({
      ...item,
      payload: {
        ...item.payload,
        lastDone: today,
        activity: { ...item.payload.activity, [today]: (item.payload.activity[today] ?? 0) + 1 },
      },
    });
    useShellStore
      .getState()
      .pushToast({ message: `Refreshed "${item.payload.title}"`, tone: 'positive' });
  }

  return (
    <div className="page">
      <span className="eyebrow">{model.space.title} · Care &amp; Inventory</span>
      <div className="line">
        <h1 className="grow">Home, Chores &amp; Assets</h1>
        <ModuleMenu pluginId="home" />
        {model.canAdd && (
          <button type="button" className="action primary" onClick={() => setAdding(true)}>
            Add entry
          </button>
        )}
      </div>

      {showChores && showAssets && (
        <Tabs values={['Upkeep', 'Assets'] as const} value={tab} set={setTab} />
      )}

      {tab === 'Upkeep' && showChores ? (
        chores.length ? (
          <div className="panel">
            {chores.map(({ item, state }) => (
              <div key={item.id} className="stack tight rule">
                <div className="line">
                  <button
                    type="button"
                    className="list-button grow"
                    onClick={() => setActive(item)}
                  >
                    <span>
                      <strong>{item.payload.title}</strong>
                      <span className="block quiet">
                        {item.payload.room} · Every {item.payload.cadenceDays ?? 14}d ·{' '}
                        {state.elapsed === 0 ? 'Done today' : `${state.elapsed}d ago`}
                      </span>
                    </span>
                  </button>
                  <span className={`pill tabular-nums ${state.due ? 'warning' : 'positive'}`}>
                    {state.pct}%
                  </span>
                  {model.canEdit(item) && (
                    <button type="button" className="action tonal" onClick={() => markDone(item)}>
                      Done today
                    </button>
                  )}
                </div>
                <Meter value={state.pct} max={100} label={`${item.payload.title} freshness`} />
              </div>
            ))}
          </div>
        ) : (
          <Empty>
            Add recurring chores or maintenance tasks — freshness meters guide without guilt.
          </Empty>
        )
      ) : assets.length ? (
        <div className="split">
          {assets.map((item) => {
            const expiringSoon =
              item.payload.warrantyUntil &&
              isValidLocalDate(item.payload.warrantyUntil) &&
              diff(today, item.payload.warrantyUntil) <= 60 &&
              diff(today, item.payload.warrantyUntil) >= 0;
            return (
              <section key={item.id} className="panel stack tight">
                <div className="line">
                  <h2 className="grow">{item.payload.title}</h2>
                  <span className="pill">{item.payload.room}</span>
                </div>
                {item.payload.serial && (
                  <p className="quiet tabular-nums">Serial · {item.payload.serial}</p>
                )}
                {item.payload.warrantyUntil && (
                  <p className={`quiet tabular-nums ${expiringSoon ? 'font-semibold' : ''}`}>
                    Warranty until{' '}
                    {isValidLocalDate(item.payload.warrantyUntil)
                      ? format(item.payload.warrantyUntil)
                      : item.payload.warrantyUntil}
                  </p>
                )}
                <div className="line">
                  <button type="button" className="action tonal" onClick={() => setActive(item)}>
                    Details &amp; QR label
                  </button>
                  {model.canEdit(item) && (
                    <button
                      type="button"
                      className="action ghost"
                      onClick={() => model.trash(item)}
                    >
                      Remove
                    </button>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <Empty>
          Record appliances, documents, serial numbers, and warranties with printable QR labels.
        </Empty>
      )}

      <LoadMoreBar pluginId="home" />

      {adding && (
        <Sheet title="Add home entry" close={() => setAdding(false)}>
          <Form model={model} done={() => setAdding(false)} />
        </Sheet>
      )}

      {active && (
        <Sheet title={active.payload.title} close={() => setActive(undefined)}>
          <p className="quiet">
            {active.payload.room}
            {active.payload.serial ? ` · Serial ${active.payload.serial}` : ''}
          </p>
          {active.payload.warrantyUntil && (
            <p className="quiet tabular-nums">Warranty until: {active.payload.warrantyUntil}</p>
          )}
          {active.payload.body && <p className="whitespace-pre-wrap">{active.payload.body}</p>}
          {active.payload.kind === 'asset' && (
            <div className="panel stack tight items-center text-center">
              <span className="eyebrow">Printable item QR label</span>
              <QRCodeSVG
                value={`${location.origin}/p/home/item/${active.id}`}
                size={132}
                marginSize={2}
              />
              <button type="button" className="action" onClick={() => window.print()}>
                Print label
              </button>
            </div>
          )}
          <Related id={active.id} pluginId="home" />
          {model.canEdit(active) && (
            <>
              <Sharing
                item={active}
                edit={(next) => {
                  setActive(next);
                  void model.save(next);
                }}
              />
              <button
                type="button"
                className="action ghost"
                onClick={() => {
                  model.trash(active);
                  setActive(undefined);
                }}
              >
                Move to Trash
              </button>
            </>
          )}
          {(model.space.circle || active.shared) && <Comments item={active} plugin="home" />}
        </Sheet>
      )}
    </div>
  );
}
