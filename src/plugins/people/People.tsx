import { LoadMoreBar } from '@core/connections/Spaces';
import { type Item, makeItem, useItems } from '@core/data/items';
import { useRoomVerbs } from '@core/layout/instruments';
import type { Reference } from '@core/links/types';
import { featureEnabled } from '@core/plugins/live';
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
import { nextYearly } from '@shared/dates/yearly';
import { X } from 'lucide-react';
import { useRef, useState } from 'react';
import { QuickAdd } from '../../design-system/Fields';
import { Action, Heading } from '../../design-system/Primitives';
import { Empty, Sheet, Tabs } from '../../design-system/Surface';
import { useMedia } from '../../design-system/useMedia';

export interface Person {
  title: string;
  relationship: 'Family' | 'Close Friend' | 'Partner' | 'Mentor' | 'Community';
  birthday?: string;
  cadenceDays: number;
  lastConnected: LocalDateString;
  favorites: string;
  giftIdeas: string[];
  body: string;
  areaId?: string;
  tags: string[];
  links: Reference[];
  activity: Record<string, number>;
}

/** Tody-inspired warmth ratio (1 = just connected, 0 = due for a gentle check-in; never punitive). */
export function warmthRatio(person: Person, today: LocalDateString): number {
  const elapsed = Math.max(0, diff(person.lastConnected, today));
  return Math.max(0, Math.min(1, 1 - elapsed / Math.max(1, person.cadenceDays)));
}

type Row = Item<Person>;
const circles = ['Family', 'Close Friend', 'Partner', 'Mentor', 'Community'] as const;
const ago = (n: number) =>
  n === 0 ? 'Connected today' : n === 1 ? 'Spoke yesterday' : `Last spoke ${n} days ago`;

function usePeople() {
  const model = useItems<Person>('people');
  const today = getTodayLocalDate(model.profile.timezone);
  const rows = model.items.map((item) => {
    const elapsed = Math.max(0, diff(item.payload.lastConnected, today));
    const birthday = nextYearly(item.payload.birthday, today);
    return {
      item,
      elapsed,
      left: item.payload.cadenceDays - elapsed,
      warmth: warmthRatio(item.payload, today),
      birthday,
      soon: birthday !== undefined && diff(today, birthday) <= 21,
    };
  });
  const caughtUp = (item: Row) =>
    void model.update(item, {
      lastConnected: today,
      activity: { ...item.payload.activity, [today]: 1 },
    });
  return { ...model, today, rows, caughtUp };
}
type Model = ReturnType<typeof usePeople>;
type Friend = Model['rows'][number];

function PersonForm({ model, item, done }: { model: Model; item?: Row; done: () => void }) {
  const [opened] = useState(item);
  const old = opened?.payload;
  const [title, setTitle] = useState(old?.title ?? '');
  const [relationship, setRelationship] = useState<Person['relationship']>(
    old?.relationship ?? 'Close Friend',
  );
  const [birthday, setBirthday] = useState(old?.birthday ?? '');
  const [cadence, setCadence] = useState(String(old?.cadenceDays ?? 30));
  const [favorites, setFavorites] = useState(old?.favorites ?? '');
  const [body, setBody] = useState(old?.body ?? '');

  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim()) return;
        const person: Person = {
          title: title.trim(),
          relationship,
          ...(birthday ? { birthday } : {}),
          cadenceDays: Math.max(1, Math.min(365, Math.round(Number(cadence)) || 30)),
          lastConnected: old?.lastConnected ?? model.today,
          favorites: favorites.trim(),
          giftIdeas: old?.giftIdeas ?? [],
          body: body.trim(),
          ...(old?.areaId ? { areaId: old.areaId } : {}),
          tags: old?.tags ?? [],
          links: old?.links ?? [],
          activity: old?.activity ?? { [model.today]: 1 },
        };
        const saved = opened
          ? model.edit(opened, { ...opened, payload: person })
          : model.save(makeItem(model.uid, person, !model.mine));
        if (saved) done();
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
          Circle
          <select
            value={relationship}
            onChange={(e) => setRelationship(e.target.value as Person['relationship'])}
          >
            {circles.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </label>
        <label className="field">
          Gentle check-in every (days)
          <input
            type="number"
            min={3}
            max={365}
            value={cadence}
            onChange={(e) => setCadence(e.target.value)}
          />
        </label>
        <label className="field">
          Birthday (optional)
          <input type="date" value={birthday} onChange={(e) => setBirthday(e.target.value)} />
        </label>
      </div>
      <label className="field">
        Favorites (coffee, book taste, sizes…)
        <input maxLength={200} value={favorites} onChange={(e) => setFavorites(e.target.value)} />
      </label>
      <label className="field">
        Notes &amp; shared memories
        <textarea maxLength={3000} value={body} onChange={(e) => setBody(e.target.value)} />
      </label>
      <div className="sheet-actions">
        <Action type="submit" tone="primary" disabled={!title.trim()}>
          Save person
        </Action>
      </div>
    </form>
  );
}

export function Capture({ onComplete }: { onComplete: () => void }) {
  return <PersonForm model={usePeople()} done={onComplete} />;
}

export function Widget() {
  const model = usePeople();
  const nudges = [...model.rows].sort((a, b) => a.warmth - b.warmth).slice(0, 3);
  return (
    <div className="widget stack">
      <span className="eyebrow">People</span>
      <h2>Reach Out Gently</h2>
      {nudges.length ? (
        <div className="entries">
          {nudges.map(({ item, elapsed }) => (
            <div key={item.id} className="entry">
              <span className="entry-name">
                <strong>{item.payload.title}</strong>
                <small>{ago(elapsed)}</small>
              </span>
              {model.canEdit(item) && elapsed > 0 && (
                <Action
                  tone="tonal"
                  aria-label={`Caught up with ${item.payload.title}`}
                  onClick={() => model.caughtUp(item)}
                >
                  Caught up
                </Action>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="quiet">Keep the people you love close: birthdays, notes and gift ideas.</p>
      )}
      <Action onClick={() => model.navigate('/p/people')}>Open people</Action>
    </div>
  );
}

/** Two letters at most, from the first and last word of a name. */
function Portrait({ friend, large = false }: { friend: Friend; large?: boolean }) {
  const words = friend.item.payload.title.split(/\s+/).filter(Boolean);
  const letters = [words[0], words.length > 1 ? words.at(-1) : '']
    .map((w) => Array.from(w ?? '')[0] ?? '')
    .join('');
  return (
    <span
      className="portrait"
      data-large={large}
      data-warm={friend.warmth > 0.66 ? 'high' : friend.warmth > 0.2 ? 'mid' : 'low'}
      aria-hidden="true"
    >
      {letters.toLocaleUpperCase()}
    </span>
  );
}
function Detail({ model, friend, close }: { model: Model; friend: Friend; close: () => void }) {
  const [editing, edit] = useState(false);
  const { settings } = model.context('people');
  const { item } = friend;
  const p = item.payload;
  const editable = model.canEdit(item);
  if (editing) return <PersonForm model={model} item={item} done={() => edit(false)} />;
  return (
    <>
      <p className="quiet">
        {p.relationship} · {ago(friend.elapsed)}
        {featureEnabled(settings, 'warmth', true) &&
          ` · you like to talk every ${p.cadenceDays} days`}
      </p>
      {editable && (
        <Action
          tone={friend.elapsed ? 'primary' : 'tonal'}
          disabled={!friend.elapsed}
          onClick={() => model.caughtUp(item)}
        >
          {friend.elapsed ? 'Caught up today' : 'You spoke today'}
        </Action>
      )}
      {(friend.birthday || p.favorites) && (
        <dl className="facts">
          {friend.birthday && (
            <>
              <dt>Birthday</dt>
              <dd>
                {p.birthday &&
                  isValidLocalDate(p.birthday) &&
                  format(p.birthday, undefined, { dateStyle: 'long' })}
                {friend.soon && ` · in ${diff(model.today, friend.birthday)} days`}
              </dd>
            </>
          )}
          {p.favorites && (
            <>
              <dt>Loves</dt>
              <dd>{p.favorites}</dd>
            </>
          )}
        </dl>
      )}
      {p.body && <p className="record-text memory">{p.body}</p>}
      {featureEnabled(settings, 'gifts', true) && (editable || p.giftIdeas.length > 0) && (
        <section className="record-block" aria-label="Gift ideas">
          <h3 className="eyebrow">Gift ideas</h3>
          {p.giftIdeas.length > 0 && (
            <div className="entries">
              {p.giftIdeas.map((g) => (
                <div key={g} className="entry">
                  <span className="grow">{g}</span>
                  {editable && (
                    <Action
                      tone="ghost"
                      aria-label={`Remove gift idea ${g}`}
                      onClick={() =>
                        void model.update(item, { giftIdeas: p.giftIdeas.filter((x) => x !== g) })
                      }
                    >
                      <X size={16} aria-hidden="true" />
                    </Action>
                  )}
                </div>
              ))}
            </div>
          )}
          {editable && (
            <QuickAdd
              label="New gift idea"
              placeholder="Ceramic pour-over, vinyl…"
              add={(g) => void model.update(item, { giftIdeas: [...new Set([...p.giftIdeas, g])] })}
            />
          )}
        </section>
      )}
      {editable && (
        <TagInput value={p.tags} onChange={(tags) => void model.update(item, { tags })} />
      )}
      <RecordFoot model={model} item={item} plugin="people" edit={() => edit(true)} close={close} />
    </>
  );
}

export default function People() {
  const model = usePeople();
  const { settings } = model.context('people');
  const showWarmth = featureEnabled(settings, 'warmth', true);
  const wide = useMedia('(min-width: 1024px)');
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState('');
  const [chosen, setOrder] = useState<'By name' | 'Due a hello'>('By name');
  const order = showWarmth ? chosen : 'By name';
  const { active, open } = useOpenRecord(model, 'people');
  // The person beside the list stays put while the list is searched or sorts itself again.
  const beside = useRef<string>(undefined);

  const wanted = query.trim().toLocaleLowerCase();
  const rows = model.rows
    .filter(({ item }) => item.payload.title.toLocaleLowerCase().includes(wanted))
    .sort((a, b) =>
      order === 'By name'
        ? a.item.payload.title.localeCompare(b.item.payload.title)
        : a.left - b.left,
    );
  // Beside the list there is always someone to read about. On a phone a name opens a sheet.
  const find = (id?: string) => model.rows.find((r) => r.item.id === id);
  const friend = find(active?.id) ?? (wide ? (find(beside.current) ?? rows[0]) : undefined);
  beside.current = friend?.item.id;
  const birthdays = model.rows
    .filter((r) => r.soon)
    .sort((a, b) => (a.birthday ?? '').localeCompare(b.birthday ?? ''));

  useRoomVerbs([
    model.canAdd && ['Add person', () => setAdding(true)],
    showWarmth && [
      'Due a hello',
      () => {
        beside.current = undefined;
        setOrder('Due a hello');
      },
    ],
    [
      'By name',
      () => {
        beside.current = undefined;
        setOrder('By name');
      },
    ],
  ]);
  return (
    <div className="page broad showcase">
      <Heading title="People" kicker={`${model.space.title} · ${format(model.today)}`}>
        <ModuleMenu pluginId="people" />
        {model.canAdd && (
          <Action tone="primary" onClick={() => setAdding(true)}>
            Add person
          </Action>
        )}
      </Heading>
      <div className="page-stock">
        {model.rows.length ? (
          <div className="spread people">
            <div className="stack">
              {birthdays.length > 0 && (
                <p className="lead birthday-note">
                  {birthdays
                    .map(({ item, birthday }) => {
                      const gap = birthday ? diff(model.today, birthday) : 0;
                      return `${item.payload.title}’s birthday is ${gap === 0 ? 'today' : gap === 1 ? 'tomorrow' : `in ${gap} days`}.`;
                    })
                    .join(' ')}
                </p>
              )}
              {showWarmth && (
                <Tabs
                  values={['By name', 'Due a hello'] as const}
                  value={chosen}
                  set={(next) => {
                    beside.current = undefined;
                    setOrder(next);
                  }}
                />
              )}
              {model.rows.length > 3 && (
                <input
                  className="input"
                  type="search"
                  aria-label="Search people"
                  placeholder="Search by name…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              )}
              {rows.length ? (
                <div className="entries">
                  {rows.map((row) => (
                    <div
                      key={row.item.id}
                      className="entry"
                      data-current={wide && row.item.id === friend?.item.id}
                    >
                      <Portrait friend={row} />
                      <button
                        type="button"
                        className="entry-name"
                        aria-current={wide && row.item.id === friend?.item.id ? 'true' : undefined}
                        onClick={() => open(row.item.id)}
                      >
                        <strong>{row.item.payload.title}</strong>
                        <small>
                          {row.item.payload.relationship} · {ago(row.elapsed)}
                        </small>
                      </button>
                      {showWarmth && row.left <= 0 && (
                        <span className="pill accent">Say hello</span>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="quiet">Nobody here by that name.</p>
              )}
            </div>
            {wide && friend && (
              <section className="leaf plain person-folio" aria-label={friend.item.payload.title}>
                <div className="line">
                  <Portrait friend={friend} large />
                  <h2 className="grow person-name">{friend.item.payload.title}</h2>
                </div>
                <Detail
                  key={friend.item.id}
                  model={model}
                  friend={friend}
                  close={() => open(undefined)}
                />
              </section>
            )}
          </div>
        ) : (
          <Empty motif="sprig">
            <h2>Keep the people you love close.</h2>
            <p>Remember birthdays, small favourites, and gift ideas. No feeds, no scores.</p>
            {model.canAdd && (
              <Action tone="tonal" onClick={() => setAdding(true)}>
                Add someone close
              </Action>
            )}
          </Empty>
        )}
        <LoadMoreBar pluginId="people" />
      </div>

      {adding && (
        <Sheet stowable title="Add someone close" close={() => setAdding(false)}>
          <PersonForm model={model} done={() => setAdding(false)} />
        </Sheet>
      )}
      {!wide && friend && (
        <Sheet stowable title={friend.item.payload.title} close={() => open(undefined)}>
          <Detail model={model} friend={friend} close={() => open(undefined)} />
        </Sheet>
      )}
    </div>
  );
}
