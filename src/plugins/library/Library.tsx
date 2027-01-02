import { Tip } from '@core/guide/Tip';
import { useRoomVerbs } from '@core/layout/instruments';
import { ModuleMenu } from '@core/ui/ModuleMenu';
import { useOpenRecord } from '@core/ui/Record';
import { formatLocalDate as format } from '@shared/dates/localDate';
import { useEffect, useRef, useState } from 'react';
import { QuickAdd } from '../../design-system/Fields';
import { Action, Heading } from '../../design-system/Primitives';
import { Empty, Sheet, Tabs } from '../../design-system/Surface';
import { useMedia } from '../../design-system/useMedia';
import { Bring } from './Bring';
import { Card } from './Card';
import { Afterwards, Volume } from './Desk';
import {
  byLastRead,
  byRank,
  count,
  everything,
  type Format,
  formatOf,
  formats,
  found,
  isAhead,
  isSearch,
  newWork,
  quotesOf,
  type Row,
  type Search,
  type Shelved,
  type SortBy,
  type Status,
  shelfNames,
} from './engine';
import { WorkForm } from './Form';
import { Numbers } from './Numbers';
import { AllQuotes, addQuote, QuoteForm } from './Quotes';
import { FinishedShelf, WantList, WorkList } from './Shelves';
import { addWork, type Library as Model, tell, useLibrary } from './store';
import { useTimer } from './timer';

const places = ['Want', 'Finished', 'Put aside', 'Quotes', 'Looking back'] as const;
type Place = (typeof places)[number];
const shelfOf: Partial<Record<Place, Status>> = {
  Want: 'Want',
  Finished: 'Finished',
  'Put aside': 'Shelved',
};
const typing = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || /^(?:INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

/** One title is enough to begin with. */
function Start({ model, add, bring }: { model: Model; add: () => void; bring: () => void }) {
  if (!model.canAdd)
    return (
      <Empty motif="moonbough">
        <h2>Nothing on these shelves yet.</h2>
      </Empty>
    );
  return (
    <Empty motif="moonbough">
      <h2>What is on your bedside table?</h2>
      <QuickAdd
        label="A title you are reading"
        placeholder="A title"
        maxLength={140}
        add={(title) =>
          void tell(
            addWork(model.ctx, newWork(title, { status: 'In Progress', startedOn: model.today }))
              .result,
          )
        }
      />
      <div className="line">
        <Action onClick={add}>Add something else</Action>
        <Action tone="ghost" onClick={bring}>
          Bring in a list from a file
        </Action>
      </div>
    </Empty>
  );
}

/** Which work a line comes from, when none is open. */
function KeepQuote({ model, works, done }: { model: Model; works: Shelved[]; done: () => void }) {
  const rows = works.filter((s) => model.canEdit(s.item));
  const [id, choose] = useState(rows[0]?.item.id ?? '');
  const item = rows.find((s) => s.item.id === id)?.item;
  if (!item) return <p>Add a work first, and keep its quotes with it.</p>;
  return (
    <>
      <label className="field">
        From
        <select value={id} onChange={(e) => choose(e.target.value)}>
          {rows.map(({ item: i }) => (
            <option key={i.id} value={i.id}>
              {i.payload.title}
            </option>
          ))}
        </select>
      </label>
      <QuoteForm
        paged={item.payload.unit === 'pages'}
        action="Keep quote"
        save={(said) => {
          const saved = addQuote(model, item, said);
          if (saved) done();
          return saved;
        }}
      />
    </>
  );
}

function Finder({
  model,
  search,
  set,
  box,
}: {
  model: Model;
  search: Search;
  set: (next: Search) => void;
  box: React.RefObject<HTMLInputElement | null>;
}) {
  const works = model.items.map((i) => i.payload);
  const tags = [...new Set(works.flatMap((p) => p.tags))].sort((a, b) => a.localeCompare(b));
  const kinds = formats.filter((f) => works.some((p) => formatOf(p) === f));
  const narrowed = !!(search.tag || search.format || search.rating || search.sort !== 'Newest');
  const [more, showMore] = useState(false);
  const patch = (next: Partial<Search>) => set({ ...search, ...next });
  return (
    <search className="stack tight">
      <div className="line finder">
        <input
          ref={box}
          className="input grow"
          type="search"
          aria-label="Search the library"
          placeholder={model.on('quotes') ? 'Title, author, tag or quote' : 'Title, author or tag'}
          value={search.text}
          onChange={(e) => patch({ text: e.target.value })}
        />
        <Action aria-expanded={more || narrowed} onClick={() => showMore(!more)}>
          Sort and filter
        </Action>
      </div>
      {(more || narrowed) && (
        <div className="controls">
          <label className="field">
            Sort by
            <select value={search.sort} onChange={(e) => patch({ sort: e.target.value as SortBy })}>
              {(['Newest', 'Title', 'Author', 'Length', 'Rating'] as const).map((s) => (
                <option key={s} value={s}>
                  {s === 'Newest' ? 'Date' : s}
                </option>
              ))}
            </select>
          </label>
          {kinds.length > 1 && (
            <label className="field">
              Format
              <select
                value={search.format}
                onChange={(e) => patch({ format: e.target.value as Format | '' })}
              >
                <option value="">Any</option>
                {kinds.map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </select>
            </label>
          )}
          {tags.length > 0 && (
            <label className="field">
              Tag
              <select value={search.tag} onChange={(e) => patch({ tag: e.target.value })}>
                <option value="">Any</option>
                {tags.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
          )}
          <label className="field">
            Rating
            <select
              value={search.rating}
              onChange={(e) => patch({ rating: Number(e.target.value) })}
            >
              <option value={0}>Any</option>
              {[5, 4, 3, 2, 1].map((n) => (
                <option key={n} value={n}>
                  {n === 5 ? '5 stars' : `${n} or more`}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
    </search>
  );
}

/** The words a library is sorted by, most used first. One tap shows what carries them. */
function Themes({
  works,
  chosen,
  choose,
}: {
  works: readonly Shelved[];
  chosen: string;
  choose: (tag: string) => void;
}) {
  const uses = new Map<string, number>();
  for (const { item } of works)
    for (const tag of item.payload.tags) uses.set(tag, (uses.get(tag) ?? 0) + 1);
  const tags = [...uses].sort(([a, m], [b, n]) => n - m || a.localeCompare(b)).slice(0, 8);
  if (tags.length < 2) return null;
  return (
    <fieldset className="themes">
      <legend className="sr-only">Themes</legend>
      {tags.map(([tag, n]) => (
        <button
          key={tag}
          type="button"
          aria-pressed={tag === chosen}
          onClick={() => choose(tag === chosen ? '' : tag)}
        >
          #{tag} <small>{n}</small>
        </button>
      ))}
    </fieldset>
  );
}

const onDesk = 3;
export default function Library() {
  const model = useLibrary();
  const { works, today, on, items } = model;
  const timer = useTimer(model.uid);
  const wide = useMedia('(min-width: 768px)');
  const { active, open, missing } = useOpenRecord(model, 'library');
  const [chosen, turn] = useState<Place>();
  const [search, find] = useState<Search>(everything);
  const [sheet, show] = useState<'add' | 'bring' | 'quote'>();
  const [allOpen, showAll] = useState(false);
  const [editing, edit] = useState(false);
  const [ended, finish] = useState<string>();
  const box = useRef<HTMLInputElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLElement | null>(null);

  const shelf = (status: Status) => works.filter((s) => s.now.status === status);
  const reading = shelf('In Progress').sort((a, b) => byLastRead(a.item, b.item));
  // A work whose timer runs is the one in hand.
  const inHand = timer.timed?.root === model.space.root ? timer.timed.id : undefined;
  reading.sort((a, b) => Number(b.item.id === inHand) - Number(a.item.id === inHand));
  const desk = allOpen ? reading : reading.slice(0, onDesk);
  const tabs = places.filter((p) => p !== 'Quotes' || on('quotes'));
  const usual: Place = shelf('Finished').length ? 'Finished' : 'Want';
  const place = chosen && tabs.includes(chosen) ? chosen : usual;
  const status = shelfOf[place];
  const searching = isSearch({ ...search, sort: 'Newest' });
  // The list someone put in order keeps it, unless another order is asked for.
  const ordered = place === 'Want' && !searching && search.sort === 'Newest';
  const pool = searching ? works : status ? shelf(status) : [];
  const rows = ordered
    ? [...pool].sort((a, b) => byRank(a.item, b.item))
    : found(pool, search, on('quotes'));

  const choose = (id?: string) => {
    edit(false);
    if (id) {
      if (!active && document.activeElement instanceof HTMLElement)
        opener.current = document.activeElement;
    } else if (opener.current?.isConnected) opener.current.focus();
    open(id);
  };
  const press = (id: string) => {
    choose(id);
    // Below or beside the shelf the card may lie outside the screen.
    if (wide) window.setTimeout(() => card.current?.focus(), 0);
  };
  const byAuthor = (author: string) => {
    find({ ...everything, author });
    if (!wide) choose(undefined);
  };
  const finished = (item: Row) => {
    finish(item.id);
    find(everything);
    turn('Finished');
  };

  const key = (pressed: string) => {
    if (pressed === '/') {
      box.current?.focus();
      return !!box.current;
    }
    if (pressed === 'j' || pressed === 'k') {
      const order = [...desk, ...rows];
      const at = order.findIndex((s) => s.item.id === active?.id);
      const next = order[at < 0 ? 0 : at + (pressed === 'j' ? 1 : -1)];
      if (!next || !wide) return false;
      choose(next.item.id);
      return true;
    }
    if (!active || !wide) return false;
    if (pressed === 'e' && model.canEdit(active)) {
      edit(true);
      return true;
    }
    if (pressed === 'Escape') {
      if (editing) edit(false);
      else choose(undefined);
      return true;
    }
    return false;
  };
  const latest = useRef(key);
  latest.current = key;
  useEffect(() => {
    const listen = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (typing(e.target) || document.querySelector('[role="dialog"]')) return;
      if (latest.current(e.key)) e.preventDefault();
    };
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, []);

  // An address or a search leads to the card itself, wherever it lies on the page.
  const called = wide && active?.id === model.focus?.id ? active?.id : undefined;
  useEffect(() => {
    if (called) card.current?.focus();
  }, [called, model.visit]);

  const editable = works.some((s) => model.canEdit(s.item));
  useRoomVerbs([
    reading.some((s) => model.mayRead(s.item)) && [
      'Update progress',
      () => page.current?.querySelector<HTMLInputElement>('[data-place]')?.focus(),
    ],
    model.canAdd && ['Add work', () => show('add')],
    on('quotes') && editable && ['Keep a quote', () => show('quote')],
    model.canAdd && ['Bring in a list', () => show('bring')],
  ]);

  const justEnded = ended ? items.find((i) => i.id === ended) : undefined;
  const quoted = on('quotes')
    ? works
        .flatMap(({ item, now }) => {
          const seen = quotesOf(item.payload).filter(
            (q) => !isAhead(q, item.payload, now, model.uid),
          );
          return seen.length ? [{ item, quote: seen.at(-1) }] : [];
        })
        .sort((a, b) => b.item.updatedAt.localeCompare(a.item.updatedAt))[0]
    : undefined;
  const words = [
    search.author && `by ${search.author}`,
    search.tag && `tagged ${search.tag}`,
    search.rating && `with ${search.rating} stars or more`,
  ].filter(Boolean);
  const cardOf = (item: Row) => (
    <Card
      key={item.id}
      model={model}
      item={item}
      timer={timer}
      editing={editing}
      edit={edit}
      close={() => choose(undefined)}
      finished={finished}
      byAuthor={byAuthor}
    />
  );
  const beside = wide && active;
  // The one in front is not shown twice.
  const aside = beside ? desk.filter((s) => s.item.id !== beside.id) : desk;
  return (
    <div className="page broad showcase" ref={page}>
      <Heading
        room="library"
        title="Library"
        kicker={`${model.space.title} · ${format(today)}`}
        tip={<Tip about="library.room" name="Library" />}
      >
        <ModuleMenu pluginId="library" />
        {model.canAdd && (
          <Action tone="primary" onClick={() => show('add')}>
            Add work
          </Action>
        )}
      </Heading>
      <div className="page-stock">
        {missing && <p className="quiet">This work is not here any more.</p>}
        {!works.length ? (
          model.ready && <Start model={model} add={() => show('add')} bring={() => show('bring')} />
        ) : (
          <>
            {justEnded && (
              <Afterwards
                key={justEnded.id}
                model={model}
                item={justEnded}
                told={model.told(justEnded)}
                close={() => finish(undefined)}
              />
            )}
            <div className={beside ? 'spread' : 'stack'}>
              <div className="stack">
                {aside.length > 0 && (
                  <section className="stack" aria-label="In progress">
                    <div className="reading-now" data-aside={!!beside}>
                      {aside.map((s, i) => (
                        <Volume
                          key={s.item.id}
                          model={model}
                          shelved={s}
                          timer={timer}
                          open={press}
                          finished={finished}
                          brief={beside ? true : !wide && i > 0}
                        />
                      ))}
                    </div>
                    {reading.length > onDesk && (
                      <Action className="start" onClick={() => showAll(!allOpen)}>
                        {allOpen ? 'Show fewer' : `${reading.length - onDesk} more in progress`}
                      </Action>
                    )}
                  </section>
                )}
                <Tabs
                  values={tabs}
                  value={place}
                  set={(next) => {
                    find({ ...everything, sort: search.sort });
                    turn(next);
                  }}
                />
                {(status || searching) && works.length > 3 && (
                  <div className="stack tight">
                    <Finder model={model} search={search} set={find} box={box} />
                    <Themes
                      works={works}
                      chosen={search.tag}
                      choose={(tag) => find({ ...search, tag })}
                    />
                  </div>
                )}
                {searching ? (
                  <>
                    <div className="line">
                      <p className="grow" role="status">
                        {[count(rows.length, 'work'), ...words].join(' ')}
                      </p>
                      <Action onClick={() => find({ ...everything, sort: search.sort })}>
                        Show everything
                      </Action>
                    </div>
                    {rows.length > 0 && (
                      <WorkList
                        model={model}
                        rows={rows}
                        open={press}
                        here={active?.id}
                        label="Found"
                        shelf
                      />
                    )}
                  </>
                ) : place === 'Quotes' ? (
                  <AllQuotes model={model} works={works} open={press} />
                ) : place === 'Looking back' ? (
                  <Numbers model={model} />
                ) : !rows.length ? (
                  <div className="line">
                    <p className="quiet grow">
                      {place === 'Want'
                        ? 'Nothing is waiting. Whatever someone recommends has a place here.'
                        : place === 'Finished'
                          ? 'What you finish stands here, year by year.'
                          : 'Nothing is put aside.'}
                    </p>
                    {model.canAdd && place !== 'Put aside' && (
                      <Action onClick={() => show('add')}>Add to this shelf</Action>
                    )}
                  </div>
                ) : place === 'Finished' ? (
                  <FinishedShelf model={model} rows={rows} open={press} arrived={!!justEnded} />
                ) : place === 'Want' ? (
                  <WantList
                    model={model}
                    rows={rows}
                    open={press}
                    here={active?.id}
                    own={ordered}
                  />
                ) : (
                  <WorkList
                    model={model}
                    rows={rows}
                    open={press}
                    here={active?.id}
                    label={shelfNames.Shelved}
                  />
                )}
              </div>
              {beside && (
                <section className="leaf plain" aria-label={beside.payload.title}>
                  <div className="line one-row">
                    <h2 ref={card} tabIndex={-1} className="grow work-title" dir="auto">
                      {beside.payload.title}
                    </h2>
                    <Action tone="ghost" onClick={() => choose(undefined)}>
                      Close
                    </Action>
                  </div>
                  {cardOf(beside)}
                </section>
              )}
            </div>
            {quoted?.quote && !searching && !beside && place !== 'Quotes' && (
              <figure className="leaf quotation">
                <blockquote dir="auto">{quoted.quote.text}</blockquote>
                <figcaption>
                  <button type="button" onClick={() => press(quoted.item.id)}>
                    {quoted.item.payload.title}
                  </button>
                  {quoted.item.payload.creator && `, ${quoted.item.payload.creator}`}
                </figcaption>
              </figure>
            )}
            {model.canAdd && place !== 'Looking back' && (
              <details className="disclosure">
                <summary>Library files</summary>
                <Action className="start" onClick={() => show('bring')}>
                  Bring in a list from Goodreads or StoryGraph
                </Action>
              </details>
            )}
          </>
        )}
      </div>

      {sheet === 'add' && (
        <Sheet stowable title="Add to library" close={() => show(undefined)}>
          <WorkForm
            model={model}
            shelf={works.length ? (status ?? 'Want') : 'In Progress'}
            done={() => show(undefined)}
          />
        </Sheet>
      )}
      {sheet === 'bring' && (
        <Sheet title="Bring in a list" close={() => show(undefined)}>
          <Bring model={model} done={() => show(undefined)} />
        </Sheet>
      )}
      {sheet === 'quote' && (
        <Sheet stowable title="Keep a quote" close={() => show(undefined)}>
          <KeepQuote
            model={model}
            works={[...reading, ...works.filter((s) => s.now.status !== 'In Progress')]}
            done={() => show(undefined)}
          />
        </Sheet>
      )}
      {!wide && active && (
        <Sheet stowable title={active.payload.title} close={() => choose(undefined)}>
          {cardOf(active)}
        </Sheet>
      )}
    </div>
  );
}
