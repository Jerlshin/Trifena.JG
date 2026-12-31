import { LoadMoreBar } from '@core/connections/Spaces';
import { type Item, makeItem } from '@core/data/items';
import { useRoomVerbs } from '@core/layout/instruments';
import { featureEnabled } from '@core/plugins/live';
import { ModuleMenu } from '@core/ui/ModuleMenu';
import { formatLocalDate as format } from '@shared/dates/localDate';
import { useEffect, useState } from 'react';
import { Action, Heading } from '../../design-system/Primitives';
import { Empty, Sheet, Tabs } from '../../design-system/Surface';
import {
  bookName,
  type Entry,
  isPrayer,
  maskVerseText,
  type Prayer,
  scheduleMemory,
  type Verse,
} from './engine';
import { Plans } from './Plans';
import { byCanon, KeepVerse, type Model, useScripture, VersePage } from './Verses';

const stages = ['Reveal full', 'Half hidden', 'First letters'] as const;
function MemoryStudio({ model, verses }: { model: Model; verses: Item<Verse>[] }) {
  const withText = verses.filter((v) => v.payload.text.trim().length > 0);
  const due = withText.filter(
    (v) => !v.payload.memory || v.payload.memory.nextReview <= model.today,
  );
  const [extra, more] = useState(false);
  const [stage, setStage] = useState<0 | 1 | 2>(2);
  // A verse leaves the queue once it is rated, so the first one waiting is always the next.
  const current = due[0] ?? (extra ? withText[0] : undefined);

  if (!withText.length)
    return (
      <Empty motif="quill">
        <h2>Bring a passage to practise.</h2>
        <p>
          Add the words of any saved verse from your own Bible, and practise recalling it here a
          little at a time.
        </p>
      </Empty>
    );
  if (!current) {
    const [next] = withText.flatMap((v) => v.payload.memory?.nextReview ?? []).sort();
    return (
      <Empty motif="quill">
        <h2>All caught up for today</h2>
        {next && <p>The next verse comes back on {format(next)}.</p>}
        <Action onClick={() => more(true)}>Practise anyway</Action>
      </Empty>
    );
  }
  const { payload } = current;
  const rate = (r: 'again' | 'good' | 'easy') => {
    void model.update(
      current as Item<Entry>,
      {
        memory: scheduleMemory(model.today, payload.memory, r),
        activity: {
          ...payload.activity,
          [model.today]: (payload.activity[model.today] ?? 0) + 1,
        },
      } as Partial<Entry>,
    );
    setStage(2);
    more(false);
  };
  return (
    <section className="recall">
      <p className="eyebrow">
        {due.length} due today · {withText.length} in practice · level {payload.memory?.level ?? 0}
      </p>
      <h2>
        {payload.title}
        {payload.translation && <span className="quiet"> {payload.translation}</span>}
      </h2>
      <blockquote className="passage">{maskVerseText(payload.text, stage)}</blockquote>
      <div className="filters">
        {([2, 1, 0] as const).map((n) => (
          <Action key={n} aria-pressed={stage === n} onClick={() => setStage(n)}>
            {stages[n]}
          </Action>
        ))}
      </div>
      {model.canEdit(current as Item<Entry>) && (
        <div className="sheet-actions">
          <Action onClick={() => rate('again')}>Practice tomorrow</Action>
          <Action tone="tonal" onClick={() => rate('good')}>
            Good
          </Action>
          <Action tone="tonal" onClick={() => rate('easy')}>
            Easy
          </Action>
        </div>
      )}
    </section>
  );
}

function PrayerList({ model }: { model: Model }) {
  const prayers = model.items.filter(isPrayer);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [status, show] = useState<Prayer['status']>('Active');
  const visible = prayers.filter((p) => p.payload.status === status);
  function addPrayer() {
    if (!title.trim()) return;
    const prayer: Prayer = {
      kind: 'prayer',
      title: title.trim(),
      body: body.trim(),
      status: 'Active',
      tags: [],
      links: [],
      activity: { [model.today]: 1 },
    };
    void model.save(makeItem<Entry>(model.uid, prayer, !model.mine));
    setTitle('');
    setBody('');
  }
  const answer = (p: Item<Prayer>) => {
    const answered = p.payload.status === 'Active';
    void model.update(
      p as Item<Entry>,
      {
        status: answered ? 'Answered' : 'Active',
        answeredOn: answered ? model.today : undefined,
        activity: { ...p.payload.activity, [model.today]: 1 },
      } as Partial<Entry>,
    );
  };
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
          <div className="entries">
            {visible.map((p) => (
              <div key={p.id} className="entry">
                <div className="entry-name">
                  <strong>{p.payload.title}</strong>
                  {p.payload.body && <span className="record-text">{p.payload.body}</span>}
                  {p.payload.answeredOn && <small>Answered {format(p.payload.answeredOn)}</small>}
                </div>
                {model.canEdit(p as Item<Entry>) && (
                  <>
                    <Action
                      tone="tonal"
                      aria-label={`${status === 'Active' ? 'Mark answered' : 'Move back to active'}: ${p.payload.title}`}
                      onClick={() => answer(p)}
                    >
                      {status === 'Active' ? 'Mark answered' : 'Move back to active'}
                    </Action>
                    <Action
                      tone="ghost"
                      aria-label={`Remove ${p.payload.title}`}
                      onClick={() => model.trash(p as Item<Entry>)}
                    >
                      Remove
                    </Action>
                  </>
                )}
              </div>
            ))}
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
        <form
          className="leaf"
          onSubmit={(e) => {
            e.preventDefault();
            addPrayer();
          }}
        >
          <h2>Keep an intention</h2>
          <label className="field">
            Prayer intention
            <input
              placeholder="For peace and wisdom this week…"
              maxLength={140}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <label className="field">
            Prayer details
            <textarea
              rows={3}
              placeholder="Optional note"
              maxLength={2000}
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
          </label>
          <Action type="submit" tone="primary" disabled={!title.trim()}>
            Add intention
          </Action>
        </form>
      )}
    </div>
  );
}

export default function Scripture() {
  const model = useScripture();
  const ctx = model.context('scripture');
  const showPlans = featureEnabled(ctx.settings, 'plans', true);
  const showMemory = featureEnabled(ctx.settings, 'memory', true);
  const showPrayers = featureEnabled(ctx.settings, 'prayers', true);
  const tabs = [
    'Verses',
    ...(showPlans ? (['Reading plans'] as const) : []),
    ...(showMemory ? (['Memory'] as const) : []),
    ...(showPrayers ? (['Prayers'] as const) : []),
  ] as const;
  type TabName = (typeof tabs)[number];

  const [tab, view] = useState<TabName>('Verses');
  const [query, search] = useState('');
  const [book, only] = useState('');
  const [chain, setChain] = useState('');
  const [active, open] = useState('');
  const [browsing, browse] = useState(false);
  const [adding, add] = useState(false);
  const focused = model.focus?.pluginId === 'scripture' ? model.focus.id : null;

  useEffect(() => {
    if (!focused) return;
    view('Verses');
    search('');
    only('');
    setChain('');
    open(focused);
    browse(false);
  }, [focused]);

  const text = query.trim().toLowerCase();
  const verses = model.verses.toSorted(byCanon);
  const chains = [
    ...new Set(verses.map((v) => v.payload.chain).filter(Boolean) as string[]),
  ].sort();
  const visible = verses.filter(
    ({ payload: v }) =>
      (!book || v.book === book) &&
      (!chain || v.chain === chain) &&
      (!text ||
        [v.title, v.text, v.body, v.translation, v.chain ?? '', ...v.tags, ...v.codes]
          .join(' ')
          .toLowerCase()
          .includes(text)),
  );
  const item = visible.find((v) => v.id === active) ?? visible[0];

  let shelf = '';

  useRoomVerbs([
    model.canAdd && ['Keep verse', () => add(true)],
    showPrayers && ['Prayer', () => view('Prayers')],
    showPlans && ['Reading plan', () => view('Reading plans')],
    ['Verses', () => view('Verses')],
    showMemory && ['Memory', () => view('Memory')],
  ]);
  return (
    <div className="page broad codex showcase">
      <Heading title="Scripture" kicker={`${model.space.title} · ${format(model.today)}`}>
        <ModuleMenu pluginId="scripture" />
        {model.canAdd && (
          <Action tone="primary" onClick={() => add(true)}>
            Keep a verse
          </Action>
        )}
      </Heading>
      {tab === 'Verses' ? (
        <>
          <div className="codex-bar line">
            <Tabs values={tabs} value={tab} set={view} />
            {verses.length > 0 && (
              <Action
                className="mobile-only"
                aria-expanded={browsing}
                onClick={() => browse(!browsing)}
              >
                {browsing ? 'Close verses' : `Browse verses · ${verses.length}`}
              </Action>
            )}
          </div>
          {verses.length ? (
            <div className="notebooks" data-browse={browsing || !item}>
              <div className="stack">
                <input
                  className="input"
                  type="search"
                  aria-label="Search verses"
                  placeholder="Words, tags or references"
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
                <select
                  className="input"
                  aria-label="Filter by book"
                  value={book}
                  onChange={(e) => only(e.target.value)}
                >
                  <option value="">Every book</option>
                  {[...new Set(verses.map((v) => v.payload.book))].map((b) => (
                    <option key={b} value={b}>
                      {bookName(b)}
                    </option>
                  ))}
                </select>
                {chains.length > 0 && (
                  <select
                    className="input"
                    aria-label="Filter by study chain"
                    value={chain}
                    onChange={(e) => setChain(e.target.value)}
                  >
                    <option value="">All study chains</option>
                    {chains.map((c) => (
                      <option key={c} value={c}>
                        Chain: {c}
                      </option>
                    ))}
                  </select>
                )}
                <div className="stack library">
                  {visible.map((v) => {
                    const first = v.payload.book !== shelf;
                    shelf = v.payload.book;
                    return (
                      <div key={v.id}>
                        {first && <h2 className="eyebrow book-name">{bookName(shelf)}</h2>}
                        <button
                          type="button"
                          className="note-index"
                          aria-pressed={v.id === item?.id}
                          onClick={() => {
                            open(v.id);
                            browse(false);
                          }}
                        >
                          <strong>{v.payload.title}</strong>
                          <span>
                            {[v.payload.translation, v.payload.text.slice(0, 60)]
                              .filter(Boolean)
                              .join(' · ') || 'Reference only'}
                          </span>
                        </button>
                      </div>
                    );
                  })}
                </div>
                <LoadMoreBar pluginId="scripture" />
              </div>
              {item ? (
                <VersePage key={item.id} item={item} model={model} />
              ) : (
                <Empty motif="quill">
                  <h2>No verses match that filter.</h2>
                  <p>Nothing kept matches that yet.</p>
                  <Action
                    tone="tonal"
                    onClick={() => {
                      search('');
                      only('');
                      setChain('');
                    }}
                  >
                    Clear filters
                  </Action>
                </Empty>
              )}
            </div>
          ) : (
            <div className="page-stock">
              <Empty motif="quill">
                <h2>An open study margin.</h2>
                <p>
                  Keep the first verse that stayed with you. You bring the words, from your own
                  Bible.
                </p>
                {model.canAdd && (
                  <Action tone="tonal" onClick={() => add(true)}>
                    Keep your first verse
                  </Action>
                )}
              </Empty>
            </div>
          )}
        </>
      ) : (
        <div className="page-stock">
          <Tabs values={tabs} value={tab} set={view} />
          {tab === 'Reading plans' ? (
            <Plans model={model} />
          ) : tab === 'Memory' ? (
            <MemoryStudio model={model} verses={verses} />
          ) : (
            <PrayerList model={model} />
          )}
        </div>
      )}
      {adding && (
        <Sheet stowable title="Keep a verse" close={() => add(false)}>
          <KeepVerse
            model={model}
            done={(id) => {
              add(false);
              view('Verses');
              search('');
              only('');
              open(id);
              browse(false);
            }}
          />
        </Sheet>
      )}
    </div>
  );
}
