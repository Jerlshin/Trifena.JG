import { useHandoff } from '@core/capture/handoff';
import { entryId } from '@core/data/documents';
import { Tip } from '@core/guide/Tip';
import { addDaysLocalDate as add } from '@shared/dates/localDate';
import { X } from 'lucide-react';
import { useId, useState } from 'react';
import { QuickAdd, SettledInput } from '../../design-system/Fields';
import { Meter } from '../../design-system/Figures';
import { Action } from '../../design-system/Primitives';
import { Sheet, Tabs } from '../../design-system/Surface';
import { TickRow } from '../../design-system/Tick';
import {
  addThings,
  asPack,
  broughtBy,
  count,
  everythingElse,
  groupsOf,
  monthWords,
  type Pack,
  packedBefore,
  packingOf,
  packingWords,
  type Row,
  readThings,
  starters,
  type Thing,
} from './engine';
import type { Travel } from './store';

type Known = Thing & { id: string };
const labelOf = ({ label, n }: Thing) => (n && n > 1 ? `${label} × ${n}` : label);

/** What one line of the list says when somebody sorts it. */
function ThingLine({
  thing,
  groups,
  people,
  change,
  remove,
}: {
  thing: Known;
  groups: string;
  people: { uid: string; label: string }[];
  change: (patch: Partial<Thing>) => void;
  remove: () => void;
}) {
  const { label } = thing;
  return (
    <div className="thing-line">
      <SettledInput
        className="input"
        aria-label={`Name of ${label}`}
        maxLength={80}
        value={label}
        commit={(next) => next.trim() && next.trim() !== label && change({ label: next.trim() })}
      />
      <SettledInput
        className="input"
        type="number"
        inputMode="numeric"
        min={1}
        max={999}
        aria-label={`How many of ${label}`}
        value={String(thing.n ?? 1)}
        commit={(next) => {
          const n = Math.min(999, Math.max(1, Math.round(Number(next)) || 1));
          if (n !== (thing.n ?? 1)) change({ n: n > 1 ? n : undefined });
        }}
      />
      <SettledInput
        className="input"
        list={groups}
        aria-label={`Group of ${label}`}
        placeholder="Group"
        maxLength={40}
        value={thing.group ?? ''}
        commit={(next) => {
          const group = next.trim() || undefined;
          if (group !== thing.group) change({ group });
        }}
      />
      {people.length > 0 && (
        <select
          className="input"
          aria-label={`Who brings ${label}`}
          value={thing.who ?? ''}
          onChange={(e) => change({ who: e.target.value || undefined })}
        >
          <option value="">For everyone</option>
          {people.map((p) => (
            <option key={p.uid} value={p.uid}>
              {p.label}
            </option>
          ))}
        </select>
      )}
      <label className="check-line">
        <input
          type="checkbox"
          checked={!!thing.there}
          onChange={(e) => change({ there: e.target.checked || undefined })}
        />
        <span>Bought there</span>
      </label>
      <Action tone="ghost" aria-label={`Remove ${label}`} onClick={remove}>
        <X size={16} aria-hidden="true" />
      </Action>
    </div>
  );
}

/** Own lists, what earlier trips had, and two lists to begin with. */
function Lists({
  model,
  row,
  who,
  close,
}: {
  model: Travel;
  row: Row;
  who?: string;
  close: () => void;
}) {
  const earlier = packedBefore(model.trips, row).slice(0, 5);
  const [name, setName] = useState(row.payload.title);
  function take(from: string, things: Pack['things']) {
    const more = things.map((t) => (who ? { ...t, who } : t));
    const old = packingOf(row.payload).length;
    const kept = model.change(
      row,
      (t) => ({ packing: addThings(t.packing as Known[], more, entryId) }),
      `Added from “${from}”`,
    );
    if (kept || !old) close();
  }
  const line = (key: string, title: string, things: Pack['things'], note?: string, own?: Pack) => (
    <div key={key} className="entry">
      <button type="button" className="entry-name" onClick={() => take(title, things)}>
        <strong>{title}</strong>
        <small>{count(things.length, 'thing')}</small>
        {note && <small>{note}</small>}
      </button>
      {own && (
        <Action
          tone="ghost"
          aria-label={`Remove the list ${title}`}
          onClick={() => model.dropPack(own)}
        >
          <X size={16} aria-hidden="true" />
        </Action>
      )}
    </div>
  );
  return (
    <Sheet title="Packing lists" close={close}>
      <p className="quiet">What is on your list already is not added twice.</p>
      {earlier.length > 0 && (
        <section className="stack tight" aria-label="Same as last time">
          <h3 className="eyebrow">Same as last time</h3>
          <div className="entries">
            {earlier.map(({ id, payload }) =>
              line(
                id,
                `${payload.title}, ${monthWords(payload.startDate)}`,
                asPack(payload.packing),
                payload.after,
              ),
            )}
          </div>
        </section>
      )}
      <section className="stack tight" aria-label="Your lists">
        <h3 className="eyebrow">Your lists</h3>
        {model.packs.length > 0 && (
          <div className="entries">
            {model.packs.map((p) => line(p.id, p.name, p.things, p.note, p))}
          </div>
        )}
        {row.payload.packing.length > 0 && (
          <form
            className="quick-add"
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim())
                model.keepPack({ name: name.trim(), things: asPack(row.payload.packing) });
            }}
          >
            <input
              className="input"
              aria-label="Name for this list"
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <Action type="submit" tone="tonal" disabled={!name.trim()}>
              Keep this list
            </Action>
          </form>
        )}
      </section>
      <section className="stack tight" aria-label="To begin with">
        <h3 className="eyebrow">To begin with</h3>
        <div className="entries">{starters.map((p) => line(p.id, p.name, p.things))}</div>
      </section>
    </Sheet>
  );
}

export function Packing({ model, row }: { model: Travel; row: Row }) {
  const { uid, space, people, change } = model;
  const t = row.payload;
  const all = packingOf(t);
  const editable = model.canEdit(row);
  const hand = useHandoff('travel');
  const groupList = useId();
  const [sorting, sort] = useState(false);
  const [lists, show] = useState(false);
  const [into, setInto] = useState('');

  // In a circle everybody starts with their own bag, once there is something in it.
  const others = space.circle ? people.filter((p) => p.uid !== uid) : [];
  const names = others.map((p, i) =>
    others.findIndex((o) => o.label === p.label) === i ? p.label : `${p.label} ${i + 1}`,
  );
  const bags = ['Mine', ...names, 'For everyone', 'All'];
  const keys = [uid, ...others.map((p) => p.uid), ''];
  const [chosen, choose] = useState<string>();
  const bag = chosen ?? (broughtBy(all, uid).length ? 'Mine' : 'All');
  const who = space.circle ? keys[bags.indexOf(bag)] : undefined;
  const things = who === undefined ? all : broughtBy(all, who);
  const groups = groupsOf(things);
  const names_ = [...new Set(all.flatMap((p) => (p.group ? [p.group] : [])))];

  const patch = (id: string, more: Partial<Thing>) =>
    change(row, (now) => ({
      packing: now.packing.map((p) => (p.id === id ? { ...p, ...more } : p)),
    }));
  const pack = hand(
    'tasks',
    { title: `Pack for ${t.title}`, day: add(t.startDate, -1), tags: [t.envelopeTag] },
    row,
  );
  function put(text: string) {
    const [, named, rest] = /^([^:,]{1,40}):\s*(.+)$/.exec(text) ?? [];
    const group = (named ?? into).trim() || undefined;
    if (named) setInto(named.trim());
    const more = readThings(rest ?? text).map((thing) => ({
      ...thing,
      ...(group ? { group } : {}),
      ...(who ? { who } : {}),
    }));
    change(row, (now) => ({ packing: addThings(now.packing as Known[], more, entryId) }));
  }
  return (
    <section aria-label="Packing" className="leaf plain packing-folio">
      <div className="chapter-line">
        <Tip about="travel.packing" name="packing">
          <h3 className="eyebrow">Packing</h3>
        </Tip>
        {editable && all.length > 0 && (
          <Action aria-pressed={sorting} onClick={() => sort(!sorting)}>
            {sorting ? 'Done sorting' : 'Sort'}
          </Action>
        )}
        {editable && <Action onClick={() => show(true)}>Lists</Action>}
      </div>
      {space.circle && all.length > 0 && <Tabs values={bags} value={bag} set={choose} />}
      <p>{packingWords(things)}</p>
      {groups.map((g) => (
        <section key={g.name} className="stack tight" aria-label={g.name}>
          {(groups.length > 1 || g.name !== everythingElse) && (
            <Meter
              label={g.name}
              ratio={g.of ? g.packed / g.of : 1}
              detail={g.of ? `${g.packed} of ${g.of}` : 'bought there'}
            />
          )}
          {sorting && editable
            ? g.things.map((thing) => (
                <ThingLine
                  key={thing.id}
                  thing={thing}
                  groups={groupList}
                  people={space.circle ? people : []}
                  change={(more) => patch(thing.id, more)}
                  remove={() =>
                    change(
                      row,
                      (now) => ({ packing: now.packing.filter((p) => p.id !== thing.id) }),
                      `${thing.label} removed`,
                    )
                  }
                />
              ))
            : g.things.map((thing) => (
                <TickRow
                  key={thing.id}
                  label={labelOf(thing)}
                  note={[
                    thing.there && 'bought there',
                    who === undefined && thing.who && model.nameOf(thing.who),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  on={thing.packed}
                  disabled={!editable}
                  set={(packed) => patch(thing.id, { packed })}
                />
              ))}
        </section>
      ))}
      <datalist id={groupList}>
        {names_.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      {editable && (
        <>
          {names_.length > 0 && (
            <label className="field">
              Add to
              <select value={into} onChange={(e) => setInto(e.target.value)}>
                <option value="">{everythingElse}</option>
                {[...new Set([...names_, into])].filter(Boolean).map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </label>
          )}
          <QuickAdd
            label={`Add packing item for ${t.title}`}
            placeholder="Clothes: 3 shirts, rain jacket"
            maxLength={300}
            add={put}
          />
        </>
      )}
      {editable && !all.length && (
        <p className="quiet">
          Or take a list you used before. It is under Lists, together with two to begin with.
        </p>
      )}
      {pack && model.stage(row).phase === 'Planning' && all.length > 0 && (
        <Action className="start" onClick={pack}>
          Plan an evening to pack
        </Action>
      )}
      {lists && <Lists model={model} row={row} who={who} close={() => show(false)} />}
    </section>
  );
}
