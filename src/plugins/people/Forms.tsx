import { linksOf } from '@core/capture/handoff';
import { entryId } from '@core/data/documents';
import { makeItem } from '@core/data/items';
import { references } from '@core/links/graph';
import type { HandoffDraft } from '@core/plugins/types';
import { TagInput } from '@core/ui/TagInput';
import {
  type LocalDateString as Day,
  formatLocalDate as format,
  isValidLocalDate,
} from '@shared/dates/localDate';
import { X } from 'lucide-react';
import { useState } from 'react';
import { Action } from '../../design-system/Primitives';
import {
  bornOf,
  type How,
  inLeapYear,
  longestLine,
  newPerson,
  type OwnDate,
  type Person,
  type Reach,
  type Row,
  relationships,
  rhythmWords,
  type Talk,
  wayNames,
  ways,
  webAddress,
  withBirthday,
  type YearDay,
} from './engine';
import { type Friend, type Friends, type Saying, useFriends } from './store';

const months = Array.from({ length: 12 }, (_, i) =>
  format(`2000-${String(i + 1).padStart(2, '0')}-01` as Day, undefined, { month: 'long' }),
);
interface Parts {
  m: string;
  d: string;
  y: string;
}
const partsOf = (day?: YearDay): Parts => ({
  m: day ? String(day.m) : '',
  d: day ? String(day.d) : '',
  y: day?.y ? String(day.y) : '',
});
/** A whole day, nothing, or words about what does not fit. */
function read({ m, d, y }: Parts): YearDay | string | undefined {
  if (!m && !d && !y) return undefined;
  const day: YearDay = { m: Number(m), d: Number(d), ...(y ? { y: Number(y) } : {}) };
  if (!m || !d || !isValidLocalDate(inLeapYear(day))) return 'Please give a month and a day.';
  if (y && !isValidLocalDate(`${y.padStart(4, '0')}${inLeapYear(day).slice(4)}`))
    return `${y} had no such day.`;
  return day;
}
/** A day of the year. The year may stay open, because people rarely know it. */
function YearlyDay({
  label,
  value,
  set,
  children,
}: {
  label: string;
  value: Parts;
  set: (next: Parts) => void;
  children?: React.ReactNode;
}) {
  const wrong = read(value);
  return (
    <fieldset className="stack tight">
      <legend className="sr-only">{label}</legend>
      {children}
      <div className="year-day">
        <label className="field">
          Day
          <input
            type="number"
            inputMode="numeric"
            aria-label={`${label}: day`}
            min={1}
            max={31}
            value={value.d}
            onChange={(e) => set({ ...value, d: e.target.value })}
          />
        </label>
        <label className="field">
          Month
          <select
            aria-label={`${label}: month`}
            value={value.m}
            onChange={(e) => set({ ...value, m: e.target.value })}
          >
            <option value="">–</option>
            {months.map((name, i) => (
              <option key={name} value={i + 1}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Year, if known
          <input
            type="number"
            inputMode="numeric"
            aria-label={`${label}: year, if known`}
            min={1}
            max={9999}
            value={value.y}
            onChange={(e) => set({ ...value, y: e.target.value })}
          />
        </label>
      </div>
      {typeof wrong === 'string' && <p className="quiet">{wrong}</p>}
    </fieldset>
  );
}

const usual = [7, 14, 30, 60, 90, 180, 365];
const capital = (text: string) => text.charAt(0).toLocaleUpperCase() + text.slice(1);
type OwnDraft = Omit<OwnDate, 'm' | 'd' | 'y'> & { on: Parts };
const reachNames: Record<Reach['kind'], string> = {
  phone: 'Phone',
  mail: 'Mail',
  link: 'Messenger or web link',
  address: 'Address',
};

/** Everything about someone that changes rarely. Gifts and questions are kept on their page. */
export function PersonForm({
  model,
  item,
  draft,
  done,
}: {
  model: Friends;
  item?: Row;
  draft?: HandoffDraft;
  done: (saved?: Row) => void;
}) {
  const [opened] = useState(item);
  const old = opened?.payload;
  const [title, setTitle] = useState(old?.title ?? draft?.title ?? '');
  const [relationship, relate] = useState(old?.relationship ?? 'Close Friend');
  const [rhythm, setRhythm] = useState(old?.noRhythm ? 'none' : String(old?.cadenceDays ?? 30));
  const [own, setOwn] = useState(String(old?.cadenceDays ?? 21));
  const [born, setBorn] = useState(partsOf(old && bornOf(old)));
  const [dates, setDates] = useState<OwnDraft[]>(
    (old?.dates ?? []).map(({ m, d, y, ...rest }) => ({ ...rest, on: partsOf({ m, d, y }) })),
  );
  const [reach, setReach] = useState<Reach[]>(old?.reach ?? []);
  const [favorites, setFavorites] = useState(old?.favorites ?? '');
  const [body, setBody] = useState(old?.body ?? draft?.body ?? '');
  const [tags, setTags] = useState(old?.tags ?? draft?.tags ?? []);
  const [enough, setEnough] = useState(!!old?.oneIsEnough);
  const { on } = model;
  const shown = on('remembrance') ? dates : dates.filter((d) => !d.quiet);
  const steps = [...new Set([...usual, ...(old?.noRhythm ? [] : [old?.cadenceDays ?? 30])])].sort(
    (a, b) => a - b,
  );
  const birthday = read(born);
  const wrong =
    typeof birthday === 'string' ||
    dates.some((d) => d.label.trim() && typeof read(d.on) !== 'object') ||
    reach.some((r) => r.kind === 'link' && r.value.trim() && !webAddress(r.value.trim()));
  const patch = <T extends { id: string }>(list: T[], id: string, next: Partial<T>) =>
    list.map((e) => (e.id === id ? { ...e, ...next } : e));

  function submit() {
    if (!title.trim() || wrong) return;
    const from = old ?? newPerson('', model.today);
    const {
      birthday: _,
      born: __,
      dates: ___,
      reach: ____,
      noRhythm: _____,
      oneIsEnough: ______,
      ...rest
    } = from;
    const kept = dates.flatMap(({ on: day, ...d }) => {
      const at = read(day);
      return d.label.trim() && typeof at === 'object'
        ? [{ ...d, label: d.label.trim(), ...at }]
        : [];
    });
    const ways = reach.flatMap((r) => (r.value.trim() ? [{ ...r, value: r.value.trim() }] : []));
    const none = rhythm === 'none';
    const days = Number(rhythm === 'own' ? own : rhythm);
    const text = body.trim();
    const links = [...from.links, ...linksOf(draft)];
    // An address someone handed over stays, also when the text does not mention it.
    const written = references(text, model.index, links, model.space.root);
    const others = links.filter(
      (l) => !written.some((w) => w.targetId === l.targetId && w.targetPlugin === l.targetPlugin),
    );
    const person: Person = {
      ...rest,
      title: title.trim(),
      relationship,
      cadenceDays: none ? 365 : Math.max(1, Math.min(365, Math.round(days) || 30)),
      ...(none ? { noRhythm: true } : {}),
      ...(enough ? { oneIsEnough: true } : {}),
      ...withBirthday(typeof birthday === 'object' ? birthday : undefined),
      ...(kept.length ? { dates: kept } : {}),
      ...(ways.length ? { reach: ways } : {}),
      favorites: favorites.trim(),
      body: text,
      tags,
      links: [...written, ...others],
    };
    const next = opened ? { ...opened, payload: person } : makeItem(model.uid, person, !model.mine);
    const saved = opened ? model.edit(opened, next) : model.save(next);
    if (saved) done(next);
  }
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <label className="field">
        Name
        <input
          required
          maxLength={80}
          placeholder="Maya"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <div className="controls">
        <label className="field">
          How you know each other
          <select
            value={relationship}
            onChange={(e) => relate(e.target.value as Person['relationship'])}
          >
            {relationships.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </label>
        {on('warmth') && (
          <label className="field">
            You like to talk
            <select value={rhythm} onChange={(e) => setRhythm(e.target.value)}>
              {steps.map((n) => (
                <option key={n} value={n}>
                  {capital(rhythmWords(n))}
                </option>
              ))}
              <option value="own">Another number of days</option>
              <option value="none">No rhythm</option>
            </select>
          </label>
        )}
        {on('warmth') && rhythm === 'own' && (
          <label className="field">
            Every how many days
            <input
              type="number"
              inputMode="numeric"
              required
              min={1}
              max={365}
              value={own}
              onChange={(e) => setOwn(e.target.value)}
            />
          </label>
        )}
      </div>
      {!!model.space.circle && on('warmth') && (
        <label className="check-line">
          <input type="checkbox" checked={enough} onChange={(e) => setEnough(e.target.checked)} />
          <span>One of us is enough: a hello from anyone counts for everyone</span>
        </label>
      )}
      <YearlyDay label="Birthday" value={born} set={setBorn}>
        <span className="field">Birthday</span>
      </YearlyDay>
      <details className="disclosure" open={!!(reach.length && on('reach'))}>
        <summary>More about them</summary>
        {on('reach') && (
          <section className="stack tight" aria-label="Ways to reach them">
            {reach.map((r) => (
              <div className="reach-line" key={r.id}>
                <select
                  className="input"
                  aria-label="Kind"
                  value={r.kind}
                  onChange={(e) =>
                    setReach(patch(reach, r.id, { kind: e.target.value as Reach['kind'] }))
                  }
                >
                  {Object.entries(reachNames).map(([kind, name]) => (
                    <option key={kind} value={kind}>
                      {name}
                    </option>
                  ))}
                </select>
                <input
                  className="input"
                  aria-label={reachNames[r.kind]}
                  type={r.kind === 'phone' ? 'tel' : r.kind === 'mail' ? 'email' : 'text'}
                  maxLength={300}
                  value={r.value}
                  onChange={(e) => setReach(patch(reach, r.id, { value: e.target.value }))}
                />
                <Action
                  tone="ghost"
                  aria-label={`Remove ${reachNames[r.kind].toLowerCase()} ${r.value}`}
                  onClick={() => setReach(reach.filter((x) => x.id !== r.id))}
                >
                  <X size={16} aria-hidden="true" />
                </Action>
                {r.kind === 'link' && r.value.trim() && !webAddress(r.value.trim()) && (
                  <p className="quiet">This does not look like a web address.</p>
                )}
              </div>
            ))}
            <Action
              className="start"
              onClick={() => setReach([...reach, { id: entryId(), kind: 'phone', value: '' }])}
            >
              Add phone, mail or address
            </Action>
          </section>
        )}
        <section className="stack tight" aria-label="More dates">
          {shown.map((d) => (
            <YearlyDay
              key={d.id}
              label={d.label || 'New date'}
              value={d.on}
              set={(next) => setDates(patch(dates, d.id, { on: next }))}
            >
              <span className="line one-row">
                <input
                  className="input grow"
                  aria-label="What this day is"
                  placeholder="Name day, anniversary…"
                  maxLength={80}
                  value={d.label}
                  onChange={(e) => setDates(patch(dates, d.id, { label: e.target.value }))}
                />
                <Action
                  tone="ghost"
                  aria-label={`Remove date ${d.label}`}
                  onClick={() => setDates(dates.filter((x) => x.id !== d.id))}
                >
                  <X size={16} aria-hidden="true" />
                </Action>
              </span>
              {on('remembrance') && (
                <label className="check-line">
                  <input
                    type="checkbox"
                    checked={!!d.quiet}
                    onChange={(e) =>
                      setDates(patch(dates, d.id, { quiet: e.target.checked || undefined }))
                    }
                  />
                  <span>A day of remembrance</span>
                </label>
              )}
            </YearlyDay>
          ))}
          <Action
            className="start"
            onClick={() =>
              setDates([...dates, { id: entryId(), label: '', on: partsOf(undefined) }])
            }
          >
            Add another date
          </Action>
        </section>
        <label className="field">
          What they love
          <input
            maxLength={200}
            placeholder="Coffee, books, sizes…"
            value={favorites}
            onChange={(e) => setFavorites(e.target.value)}
          />
        </label>
        <label className="field">
          Notes and memories
          <textarea maxLength={8000} value={body} onChange={(e) => setBody(e.target.value)} />
        </label>
        <TagInput label="Groups" value={tags} onChange={setTags} />
      </details>
      <div className="sheet-actions">
        <Action type="submit" tone="primary" disabled={!title.trim() || wrong}>
          Save person
        </Action>
      </div>
    </form>
  );
}
export function Capture({ onComplete, draft }: { onComplete: () => void; draft?: HandoffDraft }) {
  return <PersonForm model={useFriends()} draft={draft} done={() => onComplete()} />;
}

/** How and when you spoke, and what about. Also changes an entry that is there already. */
export function SayForm({
  model,
  friend,
  talk,
  save,
}: {
  model: Friends;
  /** Asks who it was when this is missing. */
  friend?: Friend;
  talk?: Talk;
  save: (friend: Friend, saying: Saying) => void;
}) {
  const [who, setWho] = useState(friend?.item.id ?? '');
  const [how, setHow] = useState<How | undefined>(talk?.how);
  const [day, setDay] = useState<string>(talk?.day ?? model.today);
  const [line, setLine] = useState(talk?.line ?? '');
  const [asked, ask] = useState<string[]>([]);
  const chosen = friend ?? model.friends.find((f) => f.item.id === who);
  const open =
    !talk && chosen && model.on('asks') && model.canEdit(chosen.item)
      ? (chosen.item.payload.asks ?? []).filter((a) => !a.done)
      : [];
  const fits = isValidLocalDate(day) && day <= model.today;
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (chosen && fits) save(chosen, { day: day as Day, how, line, asked });
      }}
    >
      {!friend && (
        <label className="field">
          Who
          <select required value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="">Choose someone</option>
            {[...model.friends]
              .filter(model.canNote)
              .sort((a, b) => a.item.payload.title.localeCompare(b.item.payload.title))
              .map((f) => (
                <option key={f.item.id} value={f.item.id}>
                  {f.item.payload.title}
                </option>
              ))}
          </select>
        </label>
      )}
      <fieldset className="filters">
        <legend className="sr-only">How</legend>
        {ways.map((way) => (
          <Action
            key={way}
            aria-pressed={how === way}
            onClick={() => setHow(how === way ? undefined : way)}
          >
            {wayNames[way]}
          </Action>
        ))}
      </fieldset>
      <label className="field">
        Day
        <input
          type="date"
          required
          max={model.today}
          // Another person's entry keeps its day, because it stands under their name.
          disabled={!!talk?.key && talk.by !== model.uid}
          value={day}
          onChange={(e) => setDay(e.target.value)}
        />
      </label>
      <label className="field">
        What about
        <input
          maxLength={longestLine}
          placeholder="The garden, the new job…"
          value={line}
          onChange={(e) => setLine(e.target.value)}
        />
      </label>
      {open.length > 0 && (
        <fieldset className="stack tight">
          <legend className="quiet">Did these come up?</legend>
          {open.map((a) => (
            <label className="check-line" key={a.id}>
              <input
                type="checkbox"
                checked={asked.includes(a.id)}
                onChange={(e) =>
                  ask(e.target.checked ? [...asked, a.id] : asked.filter((id) => id !== a.id))
                }
              />
              <span>{a.text}</span>
            </label>
          ))}
        </fieldset>
      )}
      <div className="sheet-actions">
        <Action type="submit" tone="primary" disabled={!chosen || !fits}>
          {talk ? 'Save' : 'Note it'}
        </Action>
      </div>
    </form>
  );
}
