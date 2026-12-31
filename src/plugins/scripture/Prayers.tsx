import { entryId } from '@core/data/documents';
import type { Item } from '@core/data/item';
import { makeItem } from '@core/data/items';
import { reference } from '@core/links/graph';
import { parseEntityUri } from '@core/links/types';
import { RecordFoot } from '@core/ui/Record';
import {
  type LocalDateString as Day,
  formatLocalDate as format,
  getTodayLocalDate,
} from '@shared/dates/localDate';
import { describe, firstOf, type Repeat } from '@shared/repeat';
import { useState } from 'react';
import { Dated } from '../../design-system/Dated';
import { QuickAdd } from '../../design-system/Fields';
import { Action } from '../../design-system/Primitives';
import { Empty, Sheet } from '../../design-system/Surface';
import type { Entry, Prayer } from './engine';
import type { Desk, Model } from './store';
import { prayerDay } from './timing';

const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const rhythmOf = (every?: Repeat) => {
  if (!every) return '';
  if (every.unit === 'day' && every.n === 1) return 'daily';
  if (every.unit === 'week' && every.n === 1 && every.days?.length === 1)
    return String(every.days[0]);
  return 'own';
};
const repeatOf = (value: string): Repeat | undefined =>
  value === ''
    ? undefined
    : value === 'daily'
      ? { n: 1, unit: 'day' }
      : { n: 1, unit: 'week', days: [Number(value)] };

function PrayerForm({ model, item, done }: { model: Desk; item?: Item<Prayer>; done: () => void }) {
  const p = item?.payload;
  const [title, name] = useState(p?.title ?? '');
  const [body, write] = useState(p?.body ?? '');
  const [rhythm, set] = useState(rhythmOf(p?.every));
  const [person, about] = useState(p?.person?.targetId ?? '');
  const people = model.index.filter((i) => i.pluginId === 'people');
  function submit() {
    if (!title.trim()) return;
    const every = rhythm === 'own' ? p?.every : repeatOf(rhythm);
    const kept = rhythm === rhythmOf(p?.every) && p?.since;
    const chosen = people.find((i) => i.id === person);
    const payload: Prayer = {
      kind: 'prayer',
      status: 'Active',
      tags: [],
      links: [],
      activity: { [model.today]: 1 },
      ...p,
      title: title.trim(),
      body: body.trim(),
      every,
      since: every && (kept || firstOf(every, model.today)),
      person: chosen
        ? reference(chosen, chosen.title, model.space.root, 'about_person')
        : person
          ? p?.person
          : undefined,
    };
    const saved = item
      ? model.edit(item as Item<Entry>, { ...item, payload })
      : model.save(makeItem<Entry>(model.uid, payload, !model.mine));
    if (saved) done();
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
        Prayer intention
        <input
          placeholder="For peace and wisdom this week…"
          maxLength={140}
          value={title}
          onChange={(e) => name(e.target.value)}
        />
      </label>
      <label className="field">
        Prayer details
        <textarea
          rows={3}
          placeholder="Optional note"
          maxLength={2000}
          value={body}
          onChange={(e) => write(e.target.value)}
        />
      </label>
      <div className="controls">
        <label className="field">
          Rhythm
          <select value={rhythm} onChange={(e) => set(e.target.value)}>
            <option value="">Whenever it comes to mind</option>
            <option value="daily">Every day</option>
            {weekdays.map((d, i) => (
              <option key={d} value={i}>
                Every {d}
              </option>
            ))}
            {rhythm === 'own' && p?.every && <option value="own">{describe(p.every)}</option>}
          </select>
        </label>
        {(people.length > 0 || p?.person) && (
          <label className="field">
            For a person
            <select value={person} onChange={(e) => about(e.target.value)}>
              <option value="">Nobody in particular</option>
              {p?.person && !people.some((i) => i.id === p.person?.targetId) && (
                <option value={p.person.targetId}>{p.person.label}</option>
              )}
              {people.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.title}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <Action type="submit" tone="primary" className="start" disabled={!title.trim()}>
        {item ? 'Save intention' : 'Add intention'}
      </Action>
    </form>
  );
}

/** What happened with a prayer, oldest first: when it began, what changed, how it was answered. */
export function storyOf(item: Item<Prayer>, made: Day) {
  const p = item.payload;
  return [
    { id: 'first', day: made, text: p.body || 'Began here' },
    ...(p.updates ?? []),
    ...(p.status === 'Answered' && p.answeredOn
      ? [{ id: 'answer', day: p.answeredOn, text: p.answer || 'Answered' }]
      : []),
  ].sort((a, b) => a.day.localeCompare(b.day));
}
/** The first day a prayer was kept, on the calendar of whoever wrote it down. */
export const begunOn = ({ payload, createdAt }: Item<Prayer>, timezone?: string) =>
  (Object.keys(payload.activity).sort()[0] ??
    getTodayLocalDate(timezone, new Date(createdAt))) as Day;

function PrayerPage({
  item,
  model,
  close,
}: {
  item: Item<Prayer>;
  model: Model;
  close: () => void;
}) {
  const p = item.payload;
  const [editing, edit] = useState(false);
  const [answering, answer] = useState(false);
  const [words, write] = useState('');
  const editable = model.canEdit(item as Item<Entry>);
  const { today } = model;
  const zone = model.profile.timezone;
  const change = (patch: Partial<Prayer>, say?: string) =>
    model.update(item as Item<Entry>, patch as Partial<Entry>, say);
  if (editing) return <PrayerForm model={model} item={item} done={() => edit(false)} />;
  const next = prayerDay(p, today);
  const target = p.person?.uri ? parseEntityUri(p.person.uri) : undefined;
  return (
    <div className="stack">
      <p className="quiet">
        {[
          p.status === 'Answered' && p.answeredOn
            ? `Answered ${format(p.answeredOn)}`
            : p.every && next
              ? `${describe(p.every)}, next ${next === today ? 'today' : format(next)}`
              : `Since ${format(begunOn(item, zone))}`,
          p.prayed && `last prayed ${format(p.prayed)}`,
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      {p.person && (
        <Action className="start" onClick={() => target && model.jump(target)} disabled={!target}>
          About {p.person.label}
        </Action>
      )}
      <div>
        {storyOf(item, begunOn(item, zone)).map((s) => (
          <Dated key={s.id} day={s.day} today={today}>
            <div className="entry">
              <p className="record-text" dir="auto">
                {s.text}
              </p>
              {editable && p.updates?.some((u) => u.id === s.id) && (
                <Action
                  tone="ghost"
                  aria-label={`Remove the update of ${format(s.day)}`}
                  onClick={() =>
                    change({ updates: p.updates?.filter((u) => u.id !== s.id) }, 'Update removed')
                  }
                >
                  Remove
                </Action>
              )}
            </div>
          </Dated>
        ))}
      </div>
      {editable && p.status === 'Active' && (
        <>
          <QuickAdd
            label="Add an update"
            placeholder="What changed?"
            maxLength={600}
            add={(text) =>
              change({ updates: [...(p.updates ?? []), { id: entryId(), day: today, text }] })
            }
          />
          {answering ? (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                const patch = {
                  status: 'Answered' as const,
                  answeredOn: today,
                  answer: words.trim() || undefined,
                };
                if (change(patch, `${p.title} is among the answered prayers`)) answer(false);
              }}
            >
              <label className="field">
                How was it answered?
                <textarea
                  rows={3}
                  maxLength={2000}
                  placeholder="Optional"
                  value={words}
                  onChange={(e) => write(e.target.value)}
                />
              </label>
              <Action type="submit" tone="primary" className="start">
                Keep as answered
              </Action>
            </form>
          ) : (
            <Action tone="tonal" className="start" onClick={() => answer(true)}>
              This was answered
            </Action>
          )}
        </>
      )}
      {editable && p.status === 'Answered' && (
        <Action
          className="start"
          onClick={() =>
            change({ status: 'Active', answeredOn: undefined }, `${p.title} is active again`)
          }
        >
          Move back to active
        </Action>
      )}
      <RecordFoot
        model={model}
        item={item as Item<Entry>}
        plugin="scripture"
        edit={() => edit(true)}
        close={close}
      />
    </div>
  );
}

export function Prayers({
  model,
  active,
  open,
}: {
  model: Model;
  active: Item<Prayer> | undefined;
  open: (id?: string) => void;
}) {
  const { prayers, today } = model;
  const [status, show] = useState<Prayer['status']>('Active');
  const [turn, renew] = useState(0);
  const [shown, more] = useState(60);
  const wanted = (p: Item<Prayer>) => prayerDay(p.payload, today) ?? '9999';
  const visible = prayers
    .filter((p) => p.payload.status === status)
    .sort((a, b) =>
      status === 'Active'
        ? wanted(a).localeCompare(wanted(b)) || b.createdAt.localeCompare(a.createdAt)
        : (b.payload.answeredOn ?? '').localeCompare(a.payload.answeredOn ?? ''),
    );
  const mark = (p: Item<Prayer>, prayed: boolean) =>
    model.update(p as Item<Entry>, { prayed: prayed ? today : undefined } as Partial<Entry>);
  return (
    <div className="spread">
      <div className="stack">
        <div className="filters">
          {(['Active', 'Answered'] as const).map((s) => (
            <Action key={s} aria-pressed={status === s} onClick={() => show(s)}>
              {s} ({prayers.filter((p) => p.payload.status === s).length})
            </Action>
          ))}
        </div>
        {visible.length ? (
          <div className="entries prayer-list">
            {visible.slice(0, shown).map((p) => {
              const { title, body, answer, answeredOn, updates, every, prayed } = p.payload;
              const next = prayerDay(p.payload, today);
              const small =
                status === 'Answered'
                  ? answeredOn && `Answered ${format(answeredOn)}`
                  : every && next
                    ? next === today
                      ? 'For today'
                      : `${describe(every)}, next ${format(next)}`
                    : updates?.length &&
                      `${updates.length} ${updates.length === 1 ? 'update' : 'updates'}`;
              return (
                <div key={p.id} className="entry" data-prayed={prayed === today}>
                  <button type="button" className="entry-name" onClick={() => open(p.id)}>
                    <strong dir="auto">{title}</strong>
                    {(answer || body) && (
                      <span className="record-text" dir="auto">
                        {(answer || body).slice(0, 160)}
                      </span>
                    )}
                    {small && <small>{small}</small>}
                  </button>
                  {status === 'Active' && model.canEdit(p as Item<Entry>) && (
                    <Action
                      tone={next === today ? 'tonal' : 'ghost'}
                      aria-pressed={prayed === today}
                      aria-label={`Prayed today: ${title}`}
                      onClick={() => mark(p, prayed !== today)}
                    >
                      Prayed today
                    </Action>
                  )}
                </div>
              );
            })}
            {visible.length > shown && (
              <Action className="start" onClick={() => more(shown + 60)}>
                Show more
              </Action>
            )}
          </div>
        ) : (
          <Empty motif="quill">
            <h2>
              {status === 'Answered' ? 'No answered prayers recorded yet.' : 'A quiet prayer list.'}
            </h2>
            <p>
              {status === 'Answered'
                ? 'Answered prayers stay here to look back on.'
                : 'Keep the intentions and people you are carrying quietly here.'}
            </p>
          </Empty>
        )}
      </div>
      {model.canAdd && (
        <section className="leaf plain" aria-label="Keep an intention">
          <h2>Keep an intention</h2>
          <PrayerForm key={turn} model={model} done={() => renew(turn + 1)} />
        </section>
      )}
      {active && (
        <Sheet title={active.payload.title} close={() => open(undefined)}>
          <PrayerPage key={active.id} item={active} model={model} close={() => open(undefined)} />
        </Sheet>
      )}
    </div>
  );
}
