import { entryId } from '@core/data/documents';
import { makeItem } from '@core/data/items';
import { useShellStore } from '@core/state/shellStore';
import type { Contact } from '@shared/contacts';
import { useState } from 'react';
import { Action } from '../../design-system/Primitives';
import {
  filledIn,
  newPerson,
  type Person,
  plainName,
  type Row,
  relationships,
  twin,
} from './engine';
import type { Friends } from './store';

const most = 200;
interface Found {
  id: string;
  card: Contact;
  /** The page of the same person. */
  known?: Row;
  /** The same name stands further up in this file. */
  again: boolean;
}
const about = ({ card, known, again }: Found) =>
  [
    known ? `Here already as ${known.payload.title}` : again ? 'Twice in this file' : '',
    card.born && 'birthday',
    card.anniversary && 'anniversary',
    card.phones.length && 'phone',
    card.emails.length && 'mail',
    card.addresses.length && 'address',
  ]
    .filter(Boolean)
    .join(' · ');

/** Contacts from a file. It is read here on the device, and only who is chosen is kept. */
export function Bring({ model, done }: { model: Friends; done: () => void }) {
  const [found, setFound] = useState<Found[]>();
  const [chosen, choose] = useState<ReadonlySet<string>>(new Set());
  const [query, setQuery] = useState('');
  const [relationship, relate] = useState<Person['relationship']>('Community');
  const [trouble, tell] = useState('');
  const rows = model.friends.map((f) => f.item);
  async function read(file: File) {
    tell('');
    try {
      const { parseContacts } = await import('@shared/contacts');
      const seen = new Set<string>();
      const list = parseContacts(await file.text())
        .filter((card) => card.name.trim())
        .map((card) => {
          const name = plainName(card.name);
          const again = seen.has(name);
          seen.add(name);
          return { id: entryId(), card, known: twin(card, rows), again };
        });
      if (!list.length) return tell('No contacts were found in this file.');
      setFound(list);
    } catch {
      tell('This file could not be read. A contact file ends in .vcf.');
    }
  }
  function keep() {
    const picked = (found ?? []).filter((f) => chosen.has(f.id));
    const added: Row[] = [];
    let filled = 0;
    for (const { card, known } of picked) {
      if (known) {
        const next = filledIn(known.payload, card, entryId);
        if (model.update(known, next)) filled++;
        continue;
      }
      const person: Person = {
        ...newPerson(card.name.trim().slice(0, 80), model.today),
        relationship,
        // Two hundred people with a rhythm would all ask for a hello on the same day.
        noRhythm: true,
        cadenceDays: 365,
      };
      const item = makeItem(model.uid, filledIn(person, card, entryId), !model.mine);
      if (model.save(item, true)) added.push(item);
    }
    const parts = [added.length && `${added.length} added`, filled && `${filled} completed`].filter(
      Boolean,
    );
    useShellStore.getState().pushToast({
      message: parts.join(', ') || 'Nothing was added',
      ...(added.length ? { undoLabel: 'Undo', onUndo: () => model.trash(...added) } : {}),
    });
    done();
  }
  if (!found)
    return (
      <>
        <p>
          Choose a contact file (.vcf) from your phone or mail program. It stays on this device. You
          pick who comes in, and nothing else is kept.
        </p>
        <label className="field">
          Contact file
          <input
            type="file"
            accept=".vcf,text/vcard"
            onChange={(e) => {
              const [file] = e.target.files ?? [];
              if (file) void read(file);
            }}
          />
        </label>
        {trouble && <p role="alert">{trouble}</p>}
      </>
    );
  const wanted = plainName(query);
  const shown = found.filter((f) => plainName(f.card.name).includes(wanted));
  const fresh = found.filter((f) => !f.known && !f.again);
  const full = chosen.size >= most;
  const set = (id: string, on: boolean) => {
    const next = new Set(chosen);
    if (on) next.add(id);
    else next.delete(id);
    choose(next);
  };
  return (
    <>
      <p>
        {found.length} in this file.{' '}
        {found.length > fresh.length &&
          `${found.length - fresh.length} seem to be here already or appear twice. Choosing one of those only adds what is missing.`}
      </p>
      <div className="controls">
        <label className="field">
          Find
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <label className="field">
          Add them as
          <select
            value={relationship}
            onChange={(e) => relate(e.target.value as Person['relationship'])}
          >
            {relationships.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="line">
        <Action onClick={() => choose(new Set(fresh.slice(0, most).map((f) => f.id)))}>
          Choose all new
        </Action>
        <Action onClick={() => choose(new Set())}>Choose none</Action>
      </div>
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a long list scrolls inside its own box */}
      <section className="bring-list" aria-label="Contacts in this file" tabIndex={0}>
        {shown.map((f) => (
          <label className="check-line" key={f.id}>
            <input
              type="checkbox"
              checked={chosen.has(f.id)}
              disabled={full && !chosen.has(f.id)}
              onChange={(e) => set(f.id, e.target.checked)}
            />
            <span className="entry-name">
              <strong>{f.card.name}</strong>
              <small>{about(f) || 'only a name'}</small>
            </span>
          </label>
        ))}
        {!shown.length && <p className="quiet">Nobody by that name in this file.</p>}
      </section>
      {full && <p className="quiet">{most} at a time. Bring in the rest afterwards.</p>}
      <div className="sheet-actions">
        <Action tone="primary" disabled={!chosen.size} onClick={keep}>
          {chosen.size ? `Bring in ${chosen.size}` : 'Bring in'}
        </Action>
      </div>
    </>
  );
}
