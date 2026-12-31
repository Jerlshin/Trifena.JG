import { emitCoreEvent } from '@core/automations/engine';
import { LoadMoreBar } from '@core/connections/Spaces';
import { type Item, makeItem, useItems } from '@core/data/items';
import { turns, useRoomVerbs } from '@core/layout/instruments';
import { references } from '@core/links/graph';
import type { Reference } from '@core/links/types';
import { featureEnabled } from '@core/plugins/live';
import { useShellStore } from '@core/state/shellStore';
import { ModuleMenu } from '@core/ui/ModuleMenu';
import { Prose } from '@core/ui/Prose';
import { RecordFoot, useOpenRecord } from '@core/ui/Record';
import { TagInput } from '@core/ui/TagInput';
import {
  formatLocalDate as format,
  getTodayLocalDate,
  isValidLocalDate,
} from '@shared/dates/localDate';
import { useState } from 'react';
import { QuickAdd, SettledInput } from '../../design-system/Fields';
import { Meter } from '../../design-system/Figures';
import { Ledger } from '../../design-system/Ledger';
import { Action, Heading } from '../../design-system/Primitives';
import { Empty, Sheet, Tabs } from '../../design-system/Surface';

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

const FORMATS = ['Book', 'Article', 'Podcast', 'Film', 'Course'] as const;
type Row = Item<LibraryEntry>;
/** Books and courses are counted. Everything else is simply part way through. */
const measure = (type: LibraryEntry['mediaType']): [number, string] =>
  type === 'Book' ? [300, 'pages'] : type === 'Course' ? [10, 'lessons'] : [100, 'percent'];
const progress = (e: LibraryEntry) =>
  e.unit === 'percent' && e.total === 100
    ? `${e.progress}%`
    : `${e.progress} of ${e.total} ${e.unit}`;
const stars = (n: number) => '★'.repeat(n);

function useLibrary() {
  const model = useItems<LibraryEntry>('library');
  const today = getTodayLocalDate(model.profile.timezone);
  function change(item: Row, patch: Partial<LibraryEntry>) {
    const p = item.payload;
    const finishing = patch.status === 'Finished' && p.status !== 'Finished';
    void model.update(item, {
      ...patch,
      ...(finishing ? { finishedOn: today, progress: p.total } : {}),
      activity: { ...p.activity, [today]: (p.activity[today] ?? 0) + 1 },
    });
    if (!finishing) return;
    emitCoreEvent({
      event: 'record.completed',
      pluginId: 'library',
      itemId: item.id,
      day: today,
      data: { mediaType: p.mediaType },
    });
    useShellStore
      .getState()
      .pushToast({ message: `Marked “${p.title}” finished`, tone: 'positive' });
  }
  const shelf = (status: LibraryEntry['status']) =>
    model.items
      .filter((i) => i.payload.status === status)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return { ...model, today, change, shelf };
}
type Model = ReturnType<typeof useLibrary>;

function Form({ model, item, done }: { model: Model; item?: Row; done: () => void }) {
  const { today } = model;
  const [opened] = useState(item);
  const old = opened?.payload;
  const [title, setTitle] = useState(old?.title ?? '');
  const [mediaType, setType] = useState<LibraryEntry['mediaType']>(old?.mediaType ?? 'Book');
  const [creator, setCreator] = useState(old?.creator ?? '');
  const [status, setStatus] = useState<LibraryEntry['status']>(old?.status ?? 'In Progress');
  const [length, setLength] = useState(old ? String(old.total) : '');
  const [mood, setMood] = useState(old?.mood ?? 'Reflective');
  const [body, setBody] = useState(old?.body ?? '');
  const [tags, setTags] = useState<string[]>(old?.tags ?? []);
  const [usual, unit] = measure(mediaType);

  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim()) return;
        const total = unit === 'percent' ? usual : Math.max(1, Math.round(Number(length)) || usual);
        // Pages stay pages when a length is corrected. Any other change of measure keeps the share read.
        const pages = old?.unit === unit && unit !== 'percent';
        const reached =
          old && !pages && old.total > 0
            ? Math.round((old.progress / old.total) * total)
            : (old?.progress ?? 0);
        const entry: LibraryEntry = {
          title: title.trim(),
          mediaType,
          creator: creator.trim(),
          status,
          progress: status === 'Finished' ? total : Math.min(total, reached),
          total,
          unit,
          rating: old?.rating ?? 0,
          mood,
          quotes: old?.quotes ?? [],
          ...(status === 'Finished' ? { finishedOn: old?.finishedOn ?? today } : {}),
          body: body.trim(),
          ...(old?.areaId ? { areaId: old.areaId } : {}),
          tags,
          links: references(body, model.index, old?.links ?? [], model.space.root),
          activity: old?.activity ?? { [today]: 1 },
        };
        const saved = opened
          ? model.edit(opened, { ...opened, payload: entry })
          : model.save(makeItem(model.uid, entry, !model.mine));
        if (saved) done();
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
      <label className="field">
        Author / Creator
        <input
          maxLength={100}
          placeholder="Author or director"
          value={creator}
          onChange={(e) => setCreator(e.target.value)}
        />
      </label>
      <div className="controls">
        <label className="field">
          Format
          <select
            value={mediaType}
            onChange={(e) => setType(e.target.value as LibraryEntry['mediaType'])}
          >
            {FORMATS.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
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
        {unit !== 'percent' && (
          <label className="field">
            Length ({unit})
            <input
              type="number"
              min={1}
              max={10000}
              placeholder={String(usual)}
              value={length}
              onChange={(e) => setLength(e.target.value)}
            />
          </label>
        )}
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
      <div className="sheet-actions">
        <Action type="submit" tone="primary" disabled={!title.trim()}>
          {item ? 'Save changes' : 'Add to library'}
        </Action>
      </div>
    </form>
  );
}

export function Capture({ onComplete }: { onComplete: () => void }) {
  return <Form model={useLibrary()} done={onComplete} />;
}

function Progress({ entry }: { entry: LibraryEntry }) {
  return (
    <Meter
      bare
      ratio={entry.progress / Math.max(1, entry.total)}
      label={`${entry.title} progress`}
    />
  );
}
export function Widget() {
  const model = useLibrary();
  const reading = model.shelf('In Progress').slice(0, 3);
  return (
    <div className="widget stack">
      <span className="eyebrow">Library</span>
      <h2>Currently Exploring</h2>
      {reading.length ? (
        reading.map(({ id, payload }) => (
          <div key={id} className="stack tight">
            <div className="line">
              <strong className="grow">{payload.title}</strong>
              <span className="quiet">{progress(payload)}</span>
            </div>
            <Progress entry={payload} />
          </div>
        ))
      ) : (
        <p className="quiet">Keep your reading queue, quotes and courses in one quiet library.</p>
      )}
      <Action onClick={() => model.navigate('/p/library')}>Open library</Action>
    </div>
  );
}

/** What is open on the desk: large titles, and how far along each one is. */
function Desk({ model, rows, open }: { model: Model; rows: Row[]; open: (id: string) => void }) {
  return (
    <div className="reading-now">
      {rows.map((item) => {
        const p = item.payload;
        return (
          <article key={item.id} className="volume">
            <p className="eyebrow">{p.mediaType}</p>
            <h2>
              <button type="button" onClick={() => open(item.id)}>
                {p.title}
              </button>
            </h2>
            {p.creator && <p className="quiet">{p.creator}</p>}
            <div className="volume-foot">
              <Progress entry={p} />
              <div className="line">
                <span className="grow">{progress(p)}</span>
                {model.canEdit(item) && (
                  <Action
                    aria-label={`Finish ${p.title}`}
                    onClick={() => model.change(item, { status: 'Finished' })}
                  >
                    Finish
                  </Action>
                )}
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}

export default function Library() {
  const model = useLibrary();
  const { settings } = model.context('library');
  const showQuotes = featureEnabled(settings, 'quotes', true);
  const showMoods = featureEnabled(settings, 'moods', true);
  const [shelf, setShelf] = useState<(typeof STATUSES)[number]>('In Progress');
  const [adding, setAdding] = useState(false);
  const [editing, edit] = useState(false);
  const { active, open } = useOpenRecord(model, 'library');
  const show = (id: string) => {
    edit(false);
    open(id);
  };
  const rows = model.shelf(shelf);
  const quoted = showQuotes
    ? [...model.items]
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .find((i) => i.payload.quotes.length)
    : undefined;
  const entry = active?.payload;

  useRoomVerbs([model.canAdd && ['Add book', () => setAdding(true)], ...turns(STATUSES, setShelf)]);
  return (
    <div className="page broad showcase">
      <Heading title="Library" kicker={`${model.space.title} · ${format(model.today)}`}>
        <ModuleMenu pluginId="library" />
        {model.canAdd && (
          <Action tone="primary" onClick={() => setAdding(true)}>
            Add work
          </Action>
        )}
      </Heading>
      <div className="page-stock">
        <Tabs values={STATUSES} value={shelf} set={setShelf} />

        {!rows.length ? (
          <Empty motif="quill">
            <h2>An unhurried reading list.</h2>
            <p>Nothing on the “{shelf}” shelf yet.</p>
            {model.canAdd && (
              <Action tone="tonal" onClick={() => setAdding(true)}>
                Add to this shelf
              </Action>
            )}
          </Empty>
        ) : shelf === 'In Progress' ? (
          <Desk model={model} rows={rows} open={show} />
        ) : (
          <Ledger
            caption={`${shelf} shelf`}
            rows={rows}
            rowKey={(i) => i.id}
            columns={[
              {
                label: 'Work',
                role: 'lead',
                cell: (i) => (
                  <button type="button" onClick={() => show(i.id)}>
                    {i.payload.title}
                  </button>
                ),
              },
              { label: 'By', cell: (i) => i.payload.creator || 'Unknown' },
              {
                label: showMoods ? 'Format and mood' : 'Format',
                cell: (i) =>
                  [i.payload.mediaType, showMoods && i.payload.mood].filter(Boolean).join(' · '),
              },
              {
                label: shelf === 'Finished' ? 'Finished' : 'Length',
                role: 'figure',
                cell: ({ payload: p }) =>
                  shelf !== 'Finished' ? (
                    p.unit === 'percent' ? (
                      '–'
                    ) : (
                      `${p.total} ${p.unit}`
                    )
                  ) : (
                    <>
                      {p.finishedOn && isValidLocalDate(p.finishedOn) ? format(p.finishedOn) : '–'}
                      {p.rating > 0 && (
                        <span className="stars">
                          <span aria-hidden="true">{stars(p.rating)}</span>
                          <span className="sr-only">, {p.rating} of 5</span>
                        </span>
                      )}
                    </>
                  ),
              },
            ]}
          />
        )}
        {quoted && (
          <figure className="leaf quotation">
            <blockquote>{quoted.payload.quotes.at(-1)}</blockquote>
            <figcaption>
              <button type="button" onClick={() => show(quoted.id)}>
                {quoted.payload.title}
              </button>
              {quoted.payload.creator && `, ${quoted.payload.creator}`}
            </figcaption>
          </figure>
        )}
        <LoadMoreBar pluginId="library" />
      </div>

      {adding && (
        <Sheet stowable title="Add to library" close={() => setAdding(false)}>
          <Form model={model} done={() => setAdding(false)} />
        </Sheet>
      )}
      {active && entry && (
        <Sheet stowable title={entry.title} close={() => open(undefined)}>
          {editing ? (
            <Form model={model} item={active} done={() => edit(false)} />
          ) : (
            <>
              <p className="quiet">
                {[entry.mediaType, entry.creator, showMoods && entry.mood]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              {model.canEdit(active) && (
                <div className="controls">
                  <label className="field">
                    Shelf
                    <select
                      value={entry.status}
                      onChange={(e) =>
                        model.change(active, { status: e.target.value as LibraryEntry['status'] })
                      }
                    >
                      {STATUSES.map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    Progress ({entry.unit})
                    <SettledInput
                      key={active.id}
                      inputMode="numeric"
                      value={String(entry.progress)}
                      commit={(v) =>
                        model.change(active, {
                          progress: Math.max(0, Math.min(entry.total, Math.round(Number(v)) || 0)),
                        })
                      }
                    />
                  </label>
                  <label className="field">
                    Rating
                    <select
                      value={entry.rating}
                      onChange={(e) => model.change(active, { rating: Number(e.target.value) })}
                    >
                      <option value={0}>Not rated</option>
                      {[1, 2, 3, 4, 5].map((n) => (
                        <option key={n} value={n}>
                          {stars(n)}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}
              {entry.body && <Prose body={entry.body} />}
              {showQuotes && (
                <section className="record-block" aria-label="Commonplace quotes">
                  <h3 className="eyebrow">Commonplace quotes</h3>
                  {entry.quotes.map((q, at) => (
                    <blockquote key={`${at}-${q.slice(0, 12)}`} className="remark memory">
                      {q}
                    </blockquote>
                  ))}
                  {model.canEdit(active) && (
                    <QuickAdd
                      label="Capture a quote or takeaway"
                      placeholder="A line worth keeping…"
                      action="Save quote"
                      maxLength={600}
                      add={(q) => model.change(active, { quotes: [...entry.quotes, q] })}
                    />
                  )}
                </section>
              )}
              <RecordFoot
                model={model}
                item={active}
                plugin="library"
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
