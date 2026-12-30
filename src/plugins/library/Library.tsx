import { emitCoreEvent } from '@core/automations/engine';
import { LoadMoreBar } from '@core/connections/Spaces';
import { type Item, makeItem, useItems } from '@core/data/items';
import { references } from '@core/links/graph';
import { Related } from '@core/links/Related';
import type { Reference } from '@core/links/types';
import { featureEnabled } from '@core/plugins/live';
import { useShellStore } from '@core/state/shellStore';
import { ModuleMenu } from '@core/ui/ModuleMenu';
import { Prose } from '@core/ui/Prose';
import { Comments, Sharing } from '@core/ui/Sharing';
import { Empty, Meter, Sheet, Tabs } from '@core/ui/Surface';
import { TagInput } from '@core/ui/TagInput';
import {
  formatLocalDate as format,
  getTodayLocalDate,
  isValidLocalDate,
} from '@shared/dates/localDate';
import { useState } from 'react';

export interface LibraryEntry {
  title: string;
  mediaType: 'Book' | 'Article' | 'Podcast' | 'Film' | 'Course';
  creator: string;
  status: 'Want' | 'In Progress' | 'Finished' | 'Shelved';
  progress: number;
  total: number;
  unit: string;
  rating: number;
  mood: string;
  quotes: string[];
  finishedOn?: string;
  body: string;
  areaId?: string;
  tags: string[];
  links: Reference[];
  activity: Record<string, number>;
}

const MOODS = ['Reflective', 'Inspiring', 'Practical', 'Informative', 'Challenging', 'Restful'];
const STATUSES = ['In Progress', 'Want', 'Finished', 'Shelved'] as const;

function Form({
  model,
  done,
}: {
  model: ReturnType<typeof useItems<LibraryEntry>>;
  done: () => void;
}) {
  const today = getTodayLocalDate(model.profile.timezone);
  const [title, setTitle] = useState('');
  const [mediaType, setMediaType] = useState<LibraryEntry['mediaType']>('Book');
  const [creator, setCreator] = useState('');
  const [status, setStatus] = useState<LibraryEntry['status']>('In Progress');
  const [total, setTotal] = useState(300);
  const [mood, setMood] = useState('Reflective');
  const [body, setBody] = useState('');
  const [tags, setTags] = useState<string[]>([]);

  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim()) return;
        const entry: LibraryEntry = {
          title: title.trim(),
          mediaType,
          creator: creator.trim(),
          status,
          progress: status === 'Finished' ? total : 0,
          total: Math.max(1, total),
          unit: mediaType === 'Book' ? 'pages' : mediaType === 'Course' ? 'lessons' : 'percent',
          rating: 0,
          mood,
          quotes: [],
          ...(status === 'Finished' ? { finishedOn: today } : {}),
          body: body.trim(),
          tags,
          links: references(body, model.index, [], model.space.root),
          activity: { [today]: 1 },
        };
        void model.save(makeItem(model.uid, entry, !model.mine));
        done();
      }}
    >
      <label className="field">
        Title
        <input
          required
          maxLength={140}
          placeholder="The Practice of the Presence of God, Designing Data-Intensive…"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <div className="split">
        <label className="field">
          Format
          <select
            value={mediaType}
            onChange={(e) => setMediaType(e.target.value as LibraryEntry['mediaType'])}
          >
            {(['Book', 'Article', 'Podcast', 'Film', 'Course'] as const).map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <label className="field">
          Author / Creator
          <input
            maxLength={100}
            placeholder="Author or director"
            value={creator}
            onChange={(e) => setCreator(e.target.value)}
          />
        </label>
      </div>
      <div className="split">
        <label className="field">
          Shelf
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as LibraryEntry['status'])}
          >
            {STATUSES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label className="field">
          Length ({mediaType === 'Book' ? 'pages' : 'units'})
          <input
            type="number"
            min={1}
            max={10000}
            value={total}
            onChange={(e) => setTotal(Number(e.target.value) || 100)}
          />
        </label>
        <label className="field">
          Mood
          <select value={mood} onChange={(e) => setMood(e.target.value)}>
            {MOODS.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </label>
      </div>
      <label className="field">
        Notes &amp; [[links]]
        <textarea maxLength={4000} value={body} onChange={(e) => setBody(e.target.value)} />
      </label>
      <TagInput value={tags} onChange={setTags} />
      <button type="submit" className="action primary" disabled={!title.trim()}>
        Add to library
      </button>
    </form>
  );
}

export function Capture({ onComplete }: { onComplete: () => void }) {
  return <Form model={useItems<LibraryEntry>('library')} done={onComplete} />;
}

export function Widget() {
  const model = useItems<LibraryEntry>('library');
  const active = model.items.filter((i) => i.payload.status === 'In Progress').slice(0, 3);
  const finishedCount = model.items.filter((i) => i.payload.status === 'Finished').length;

  return (
    <div className="widget stack">
      <div className="line">
        <span className="eyebrow grow">Library &amp; Learning</span>
        <span className="pill tabular-nums">{finishedCount} finished</span>
      </div>
      <h2>Currently Exploring</h2>
      {active.length ? (
        active.map((item) => (
          <div key={item.id} className="stack tight rule">
            <div className="line">
              <strong className="grow">{item.payload.title}</strong>
              <span className="quiet tabular-nums">
                {item.payload.progress}/{item.payload.total}
              </span>
            </div>
            <Meter
              value={item.payload.progress}
              max={Math.max(1, item.payload.total)}
              label={item.payload.title}
            />
          </div>
        ))
      ) : (
        <p className="quiet">
          Keep your reading queue, commonplace quotes, and courses in one quiet library.
        </p>
      )}
      <button type="button" className="action" onClick={() => model.navigate('/p/library')}>
        Open library
      </button>
    </div>
  );
}

export default function Library() {
  const model = useItems<LibraryEntry>('library');
  const ctx = model.context('library');
  const showQuotes = featureEnabled(ctx.settings, 'quotes', true);
  const showMoods = featureEnabled(ctx.settings, 'moods', true);
  const today = getTodayLocalDate(model.profile.timezone);
  const [shelf, setShelf] = useState<(typeof STATUSES)[number]>('In Progress');
  const [adding, setAdding] = useState(false);
  const [active, setActive] = useState<Item<LibraryEntry>>();
  const [quoteDraft, setQuoteDraft] = useState('');

  const rows = model.items
    .filter((i) => i.payload.status === shelf)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  function updateItem(item: Item<LibraryEntry>, patch: Partial<LibraryEntry>) {
    const becomingFinished = patch.status === 'Finished' && item.payload.status !== 'Finished';
    const nextPayload: LibraryEntry = {
      ...item.payload,
      ...patch,
      ...(becomingFinished ? { finishedOn: today, progress: item.payload.total } : {}),
      activity: { ...item.payload.activity, [today]: (item.payload.activity[today] ?? 0) + 1 },
    };
    const next = { ...item, payload: nextPayload };
    setActive(next);
    void model.save(next);
    if (becomingFinished) {
      emitCoreEvent({
        event: 'record.completed',
        pluginId: 'library',
        itemId: item.id,
        day: today,
        data: { mediaType: item.payload.mediaType },
      });
      useShellStore
        .getState()
        .pushToast({ message: `Marked "${item.payload.title}" finished`, tone: 'positive' });
    }
  }

  return (
    <div className="page">
      <span className="eyebrow">{model.space.title} · Commonplace &amp; Queue</span>
      <div className="line">
        <h1 className="grow">Books, Media &amp; Learning</h1>
        <ModuleMenu pluginId="library" />
        {model.canAdd && (
          <button type="button" className="action primary" onClick={() => setAdding(true)}>
            Add work
          </button>
        )}
      </div>

      <Tabs values={STATUSES} value={shelf} set={setShelf} />

      {rows.length ? (
        <div className="split">
          {rows.map((item) => (
            <section key={item.id} className="panel stack tight">
              <div className="line">
                <span className="pill">{item.payload.mediaType}</span>
                {showMoods && item.payload.mood && (
                  <span className="pill accent">{item.payload.mood}</span>
                )}
                {item.payload.rating > 0 && (
                  <span className="quiet tabular-nums">{'★'.repeat(item.payload.rating)}</span>
                )}
              </div>
              <h2>{item.payload.title}</h2>
              {item.payload.creator && <p className="quiet">{item.payload.creator}</p>}
              {item.payload.status === 'In Progress' && (
                <div className="stack tight">
                  <Meter
                    value={item.payload.progress}
                    max={Math.max(1, item.payload.total)}
                    label={item.payload.title}
                  />
                  <span className="quiet tabular-nums">
                    {item.payload.progress} / {item.payload.total} {item.payload.unit}
                  </span>
                </div>
              )}
              {item.payload.finishedOn && (
                <span className="quiet tabular-nums">
                  Finished{' '}
                  {isValidLocalDate(item.payload.finishedOn)
                    ? format(item.payload.finishedOn)
                    : item.payload.finishedOn}
                </span>
              )}
              <div className="line">
                <button type="button" className="action tonal" onClick={() => setActive(item)}>
                  Open &amp; quotes ({item.payload.quotes.length})
                </button>
                {model.canEdit(item) && item.payload.status !== 'Finished' && (
                  <button
                    type="button"
                    className="action ghost"
                    onClick={() => updateItem(item, { status: 'Finished' })}
                  >
                    Finish
                  </button>
                )}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <Empty>Nothing on the “{shelf}” shelf yet.</Empty>
      )}

      <LoadMoreBar pluginId="library" />

      {adding && (
        <Sheet title="Add to library" close={() => setAdding(false)}>
          <Form model={model} done={() => setAdding(false)} />
        </Sheet>
      )}

      {active && (
        <Sheet title={active.payload.title} close={() => setActive(undefined)}>
          <p className="quiet">
            {active.payload.mediaType}
            {active.payload.creator ? ` · ${active.payload.creator}` : ''}
          </p>
          {model.canEdit(active) && (
            <div className="split">
              <label className="field">
                Shelf
                <select
                  value={active.payload.status}
                  onChange={(e) =>
                    updateItem(active, { status: e.target.value as LibraryEntry['status'] })
                  }
                >
                  {STATUSES.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
              <label className="field">
                Progress ({active.payload.unit})
                <input
                  type="number"
                  min={0}
                  max={active.payload.total}
                  value={active.payload.progress}
                  onChange={(e) => updateItem(active, { progress: Number(e.target.value) || 0 })}
                />
              </label>
              <label className="field">
                Rating (0–5)
                <input
                  type="number"
                  min={0}
                  max={5}
                  value={active.payload.rating}
                  onChange={(e) =>
                    updateItem(active, {
                      rating: Math.max(0, Math.min(5, Number(e.target.value) || 0)),
                    })
                  }
                />
              </label>
            </div>
          )}

          {active.payload.body && <Prose body={active.payload.body} />}

          {showQuotes && (
            <section className="stack tight">
              <span className="eyebrow">Commonplace Quotes</span>
              {active.payload.quotes.map((q, idx) => (
                <blockquote
                  key={`${idx}-${q.slice(0, 12)}`}
                  className="border-l-2 pl-3 text-sm italic"
                  style={{ borderColor: 'var(--accent)' }}
                >
                  “{q}”
                </blockquote>
              ))}
              {model.canEdit(active) && (
                <div className="line">
                  <input
                    className="grow"
                    placeholder="Capture a quote or takeaway…"
                    value={quoteDraft}
                    onChange={(e) => setQuoteDraft(e.target.value)}
                  />
                  <button
                    type="button"
                    className="action tonal"
                    disabled={!quoteDraft.trim()}
                    onClick={() => {
                      updateItem(active, {
                        quotes: [...active.payload.quotes, quoteDraft.trim()],
                      });
                      setQuoteDraft('');
                    }}
                  >
                    Save quote
                  </button>
                </div>
              )}
            </section>
          )}

          <Related id={active.id} pluginId="library" />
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
          {(model.space.circle || active.shared) && <Comments item={active} plugin="library" />}
        </Sheet>
      )}
    </div>
  );
}
