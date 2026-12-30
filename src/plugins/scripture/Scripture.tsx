import { LoadMoreBar } from '@core/connections/Spaces';
import { type Item, makeItem } from '@core/data/items';
import { featureEnabled } from '@core/plugins/live';
import { ModuleMenu } from '@core/ui/ModuleMenu';
import { Empty, Sheet, Tabs } from '@core/ui/Surface';
import { formatLocalDate } from '@shared/dates/localDate';
import { useEffect, useState } from 'react';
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

function MemoryStudio({ model, verses }: { model: Model; verses: Item<Verse>[] }) {
  const withText = verses.filter((v) => v.payload.text.trim().length > 0);
  const due = withText.filter(
    (v) => !v.payload.memory || v.payload.memory.nextReview <= model.today,
  );
  const [idx, setIdx] = useState(0);
  const [stage, setStage] = useState<0 | 1 | 2>(2);
  const current = due[idx] ?? withText[0];

  if (!withText.length) {
    return (
      <Empty>
        Add the words of any saved verse from your own Bible to practice spaced-repetition recall
        here.
      </Empty>
    );
  }
  if (!current) {
    return <Empty>Every verse in your memory queue is caught up for today.</Empty>;
  }

  const rate = (r: 'again' | 'good' | 'easy') => {
    const nextMem = scheduleMemory(model.today, current.payload.memory, r);
    void model.update(
      current as Item<Entry>,
      {
        memory: nextMem,
        activity: {
          ...current.payload.activity,
          [model.today]: (current.payload.activity[model.today] ?? 0) + 1,
        },
      } as Partial<Entry>,
    );
    setStage(2);
    setIdx((i) => (i + 1 >= Math.max(1, due.length - 1) ? 0 : i + 1));
  };

  return (
    <section className="panel stack">
      <div className="line">
        <span className="eyebrow grow">
          Spaced recall · {due.length} due today · {withText.length} in studio
        </span>
        <span className="pill accent">Level {current.payload.memory?.level ?? 0}</span>
      </div>
      <h2>
        {current.payload.title}
        {current.payload.translation ? ` · ${current.payload.translation}` : ''}
      </h2>
      <blockquote className="verse">{maskVerseText(current.payload.text, stage)}</blockquote>
      <div className="chips">
        <button
          type="button"
          className="action"
          aria-pressed={stage === 2}
          onClick={() => setStage(2)}
        >
          First letters
        </button>
        <button
          type="button"
          className="action"
          aria-pressed={stage === 1}
          onClick={() => setStage(1)}
        >
          Half hidden
        </button>
        <button
          type="button"
          className="action"
          aria-pressed={stage === 0}
          onClick={() => setStage(0)}
        >
          Reveal full
        </button>
      </div>
      {model.canEdit(current as Item<Entry>) && (
        <div className="line">
          <button type="button" className="action" onClick={() => rate('again')}>
            Practice tomorrow
          </button>
          <button type="button" className="action tonal grow" onClick={() => rate('good')}>
            Good
          </button>
          <button type="button" className="action primary grow" onClick={() => rate('easy')}>
            Easy
          </button>
        </div>
      )}
    </section>
  );
}

function PrayerList({ model }: { model: Model }) {
  const prayers = model.items.filter(isPrayer);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [showAnswered, setShowAnswered] = useState(false);

  const visible = prayers.filter((p) =>
    showAnswered ? p.payload.status === 'Answered' : p.payload.status === 'Active',
  );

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

  return (
    <div className="stack">
      {model.canAdd && (
        <form
          className="panel stack"
          onSubmit={(e) => {
            e.preventDefault();
            addPrayer();
          }}
        >
          <h2>Keep a prayer intention</h2>
          <input
            className="input"
            aria-label="Prayer intention"
            placeholder="For peace and wisdom this week…"
            maxLength={140}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <textarea
            className="input"
            aria-label="Prayer details"
            placeholder="Optional note or linked [[verse]]…"
            maxLength={2000}
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
          <button type="submit" className="action primary" disabled={!title.trim()}>
            Add intention
          </button>
        </form>
      )}
      <div className="chips">
        <button
          type="button"
          className="action"
          aria-pressed={!showAnswered}
          onClick={() => setShowAnswered(false)}
        >
          Active ({prayers.filter((p) => p.payload.status === 'Active').length})
        </button>
        <button
          type="button"
          className="action"
          aria-pressed={showAnswered}
          onClick={() => setShowAnswered(true)}
        >
          Answered ({prayers.filter((p) => p.payload.status === 'Answered').length})
        </button>
      </div>
      {visible.length ? (
        <div className="stack">
          {visible.map((p) => (
            <article key={p.id} className="panel stack tight">
              <div className="line">
                <strong className="grow">{p.payload.title}</strong>
                {p.payload.answeredOn && (
                  <span className="pill positive">
                    Answered {formatLocalDate(p.payload.answeredOn)}
                  </span>
                )}
              </div>
              {p.payload.body && <p className="quiet whitespace-pre-wrap">{p.payload.body}</p>}
              {model.canEdit(p as Item<Entry>) && (
                <div className="line">
                  <button
                    type="button"
                    className="action tonal"
                    onClick={() =>
                      void model.update(
                        p as Item<Entry>,
                        {
                          status: p.payload.status === 'Active' ? 'Answered' : 'Active',
                          answeredOn: p.payload.status === 'Active' ? model.today : undefined,
                          activity: { ...p.payload.activity, [model.today]: 1 },
                        } as Partial<Entry>,
                      )
                    }
                  >
                    {p.payload.status === 'Active' ? 'Mark answered' : 'Move back to active'}
                  </button>
                  <button
                    type="button"
                    className="action ghost"
                    onClick={() => model.trash(p as Item<Entry>)}
                  >
                    Remove
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      ) : (
        <Empty>
          {showAnswered
            ? 'Answered prayers and gratitude stay kept here to look back on.'
            : 'Keep the intentions and people you are carrying quietly here.'}
        </Empty>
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
  const [adding, add] = useState(false);
  const focused = model.focus?.pluginId === 'scripture' ? model.focus.id : null;

  useEffect(() => {
    if (!focused) return;
    view('Verses');
    search('');
    only('');
    setChain('');
    open(focused);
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

  return (
    <div className="page">
      <span className="eyebrow">{model.space.title}</span>
      <div className="line">
        <h1 className="grow">Scripture</h1>
        <ModuleMenu pluginId="scripture" />
        {model.canAdd && (
          <button type="button" className="action primary" onClick={() => add(true)}>
            Keep a verse
          </button>
        )}
      </div>
      <Tabs values={tabs} value={tab} set={view} />
      {tab === 'Reading plans' ? (
        <Plans model={model} />
      ) : tab === 'Memory' ? (
        <MemoryStudio model={model} verses={verses} />
      ) : tab === 'Prayers' ? (
        <PrayerList model={model} />
      ) : verses.length ? (
        <div className="notebooks">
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
              {visible.map((v) => (
                <button
                  type="button"
                  className="action"
                  key={v.id}
                  aria-pressed={v.id === item?.id}
                  onClick={() => open(v.id)}
                >
                  {v.payload.title}
                  {v.payload.translation && ` · ${v.payload.translation}`}
                </button>
              ))}
            </div>
            <LoadMoreBar pluginId="scripture" />
          </div>
          {item ? (
            <VersePage key={item.id} item={item} model={model} />
          ) : (
            <Empty>Nothing kept matches that yet.</Empty>
          )}
        </div>
      ) : (
        <Empty>
          Keep the first verse that stayed with you. You bring the words, from your own Bible.
        </Empty>
      )}
      {adding && (
        <Sheet title="Keep a verse" close={() => add(false)}>
          <KeepVerse
            model={model}
            done={(id) => {
              add(false);
              view('Verses');
              search('');
              only('');
              open(id);
            }}
          />
        </Sheet>
      )}
    </div>
  );
}
