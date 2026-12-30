import { LoadMoreBar } from '@core/connections/Spaces';
import { type Item, makeItem, useItems } from '@core/data/items';
import { Related } from '@core/links/Related';
import type { Reference } from '@core/links/types';
import { featureEnabled } from '@core/plugins/live';
import { Meter } from '@core/ui/Figures';
import { ModuleMenu } from '@core/ui/ModuleMenu';
import { Comments, Sharing } from '@core/ui/Sharing';
import { Empty, Sheet } from '@core/ui/Surface';
import { TagInput } from '@core/ui/TagInput';
import {
  diffDaysLocalDate as diff,
  formatLocalDate as format,
  getTodayLocalDate,
  type LocalDateString,
} from '@shared/dates/localDate';
import { useState } from 'react';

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

function PersonForm({
  model,
  done,
}: {
  model: ReturnType<typeof useItems<Person>>;
  done: () => void;
}) {
  const today = getTodayLocalDate(model.profile.timezone);
  const [title, setTitle] = useState('');
  const [relationship, setRelationship] = useState<Person['relationship']>('Close Friend');
  const [birthday, setBirthday] = useState('');
  const [cadence, setCadence] = useState(30);
  const [favorites, setFavorites] = useState('');
  const [body, setBody] = useState('');

  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim()) return;
        void model.save(
          makeItem(
            model.uid,
            {
              title: title.trim(),
              relationship,
              ...(birthday ? { birthday } : {}),
              cadenceDays: Math.max(1, cadence),
              lastConnected: today,
              favorites: favorites.trim(),
              giftIdeas: [],
              body: body.trim(),
              tags: [],
              links: [],
              activity: { [today]: 1 },
            },
            !model.mine,
          ),
        );
        done();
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
      <div className="split">
        <label className="field">
          Circle
          <select
            value={relationship}
            onChange={(e) => setRelationship(e.target.value as Person['relationship'])}
          >
            {(['Family', 'Close Friend', 'Partner', 'Mentor', 'Community'] as const).map((r) => (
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
            onChange={(e) => setCadence(Number(e.target.value) || 30)}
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
      <button type="submit" className="action primary" disabled={!title.trim()}>
        Save person
      </button>
    </form>
  );
}

export function Capture({ onComplete }: { onComplete: () => void }) {
  return <PersonForm model={useItems<Person>('people')} done={onComplete} />;
}

export function Widget() {
  const model = useItems<Person>('people');
  const today = getTodayLocalDate(model.profile.timezone);
  const nudges = [...model.items]
    .sort((a, b) => warmthRatio(a.payload, today) - warmthRatio(b.payload, today))
    .slice(0, 3);
  return (
    <div className="widget stack">
      <span className="eyebrow">People &amp; Memory</span>
      <h2>Reach Out Gently</h2>
      {nudges.length ? (
        nudges.map((item) => {
          const daysAgo = Math.max(0, diff(item.payload.lastConnected, today));
          return (
            <div key={item.id} className="line rule">
              <span className="grow">
                <strong>{item.payload.title}</strong>
                <span className="block quiet">
                  {daysAgo === 0 ? 'Connected today' : `${daysAgo}d since last catch-up`}
                </span>
              </span>
              {model.canEdit(item) && (
                <button
                  type="button"
                  className="action tonal"
                  onClick={() =>
                    void model.update(item, {
                      lastConnected: today,
                      activity: { ...item.payload.activity, [today]: 1 },
                    })
                  }
                >
                  Caught up
                </button>
              )}
            </div>
          );
        })
      ) : (
        <p className="quiet">Keep the people you love close — birthdays, notes, and gift ideas.</p>
      )}
      <button type="button" className="action" onClick={() => model.navigate('/p/people')}>
        Open people
      </button>
    </div>
  );
}

export default function People() {
  const model = useItems<Person>('people');
  const ctx = model.context('people');
  const showWarmth = featureEnabled(ctx.settings, 'warmth', true);
  const showGifts = featureEnabled(ctx.settings, 'gifts', true);
  const today = getTodayLocalDate(model.profile.timezone);
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState<Item<Person>>();
  const [giftDraft, setGiftDraft] = useState('');

  const visible = [...model.items]
    .filter(
      (i) => !query.trim() || i.payload.title.toLowerCase().includes(query.trim().toLowerCase()),
    )
    .sort((a, b) => warmthRatio(a.payload, today) - warmthRatio(b.payload, today));

  return (
    <div className="page">
      <span className="eyebrow">{model.space.title} · Personal Relationship Memory</span>
      <div className="line">
        <h1 className="grow">People</h1>
        <ModuleMenu pluginId="people" />
        {model.canAdd && (
          <button type="button" className="action primary" onClick={() => setAdding(true)}>
            Add person
          </button>
        )}
      </div>

      {model.items.length > 3 && (
        <input
          className="input"
          type="search"
          aria-label="Search people"
          placeholder="Search by name…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}

      {visible.length ? (
        <div className="split">
          {visible.map((item) => {
            const p = item.payload;
            const daysAgo = Math.max(0, diff(p.lastConnected, today));
            const ratio = warmthRatio(p, today);
            return (
              <section key={item.id} className="panel stack tight">
                <div className="line">
                  <h2 className="grow">{p.title}</h2>
                  <span className="pill">{p.relationship}</span>
                </div>
                {showWarmth && (
                  <Meter
                    label={
                      daysAgo === 0 ? 'Connected today' : `${daysAgo} days since last catch-up`
                    }
                    ratio={ratio}
                    tone={ratio < 0.2 ? 'warning' : 'accent'}
                    detail={`every ${p.cadenceDays}d`}
                  />
                )}
                {p.birthday && <span className="quiet">Birthday: {p.birthday}</span>}
                {p.favorites && <p className="quiet">Loves: {p.favorites}</p>}
                {showGifts && p.giftIdeas.length > 0 && (
                  <span className="quiet">Gift ideas: {p.giftIdeas.join(' · ')}</span>
                )}
                <div className="line">
                  {model.canEdit(item) && (
                    <button
                      type="button"
                      className="action tonal"
                      onClick={() =>
                        void model.update(item, {
                          lastConnected: today,
                          activity: { ...p.activity, [today]: 1 },
                        })
                      }
                    >
                      Caught up today
                    </button>
                  )}
                  <button type="button" className="action ghost" onClick={() => setActive(item)}>
                    Open
                  </button>
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <Empty>
          Remember the small details that show you care — no feeds, no corporate CRM noise.
        </Empty>
      )}
      <LoadMoreBar pluginId="people" />

      {adding && (
        <Sheet title="Add someone close" close={() => setAdding(false)}>
          <PersonForm model={model} done={() => setAdding(false)} />
        </Sheet>
      )}

      {active && (
        <Sheet title={active.payload.title} close={() => setActive(undefined)}>
          <span className="quiet">
            {active.payload.relationship} · Last connected {format(active.payload.lastConnected)}
          </span>
          {active.payload.favorites && <p>Favorites: {active.payload.favorites}</p>}
          {active.payload.body && <p className="whitespace-pre-wrap">{active.payload.body}</p>}
          {showGifts && (
            <div className="stack tight">
              <strong>Gift ideas</strong>
              {active.payload.giftIdeas.map((g) => (
                <div key={g} className="line">
                  <span className="grow">{g}</span>
                  {model.canEdit(active) && (
                    <button
                      type="button"
                      className="action ghost"
                      onClick={() => {
                        const giftIdeas = active.payload.giftIdeas.filter((x) => x !== g);
                        setActive({ ...active, payload: { ...active.payload, giftIdeas } });
                        void model.update(active, { giftIdeas });
                      }}
                    >
                      ×
                    </button>
                  )}
                </div>
              ))}
              {model.canEdit(active) && (
                <form
                  className="line"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!giftDraft.trim()) return;
                    const giftIdeas = [...active.payload.giftIdeas, giftDraft.trim()];
                    setActive({ ...active, payload: { ...active.payload, giftIdeas } });
                    void model.update(active, { giftIdeas });
                    setGiftDraft('');
                  }}
                >
                  <input
                    className="input grow"
                    aria-label="New gift idea"
                    placeholder="Ceramic pour-over, vinyl…"
                    value={giftDraft}
                    onChange={(e) => setGiftDraft(e.target.value)}
                  />
                  <button type="submit" className="action">
                    Add
                  </button>
                </form>
              )}
            </div>
          )}
          <Related id={active.id} pluginId="people" />
          {model.canEdit(active) && (
            <>
              <TagInput
                value={active.payload.tags}
                onChange={(tags) => {
                  setActive({ ...active, payload: { ...active.payload, tags } });
                  void model.update(active, { tags });
                }}
              />
              <Sharing
                item={active}
                edit={(next) => {
                  setActive(next);
                  void model.save(next);
                }}
              />
              <button
                type="button"
                className="action danger"
                onClick={() => {
                  model.trash(active);
                  setActive(undefined);
                }}
              >
                Move to Trash
              </button>
            </>
          )}
          {(model.space.circle || active.shared) && <Comments item={active} plugin="people" />}
        </Sheet>
      )}
    </div>
  );
}
