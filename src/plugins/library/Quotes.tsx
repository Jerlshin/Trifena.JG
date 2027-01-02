import { download } from '@core/backup/download';
import { useHandoff } from '@core/capture/handoff';
import { entryId } from '@core/data/documents';
import { Tip } from '@core/guide/Tip';
import { useState } from 'react';
import { Action } from '../../design-system/Primitives';
import {
  fileName,
  isAhead,
  plainText,
  type Quote,
  quotesFile,
  quotesOf,
  type Row,
  type Shelved,
  withQuotes,
} from './engine';
import type { Shelves } from './store';

export function QuoteForm({
  quote,
  paged,
  action,
  save,
  cancel,
}: {
  quote?: Quote;
  /** Asks for a page, which only some works have. */
  paged: boolean;
  action: string;
  save: (said: Pick<Quote, 'text' | 'page' | 'remark'>) => boolean;
  cancel?: () => void;
}) {
  const [text, setText] = useState(quote?.text ?? '');
  const [page, setPage] = useState(quote?.page ? String(quote.page) : '');
  const [remark, setRemark] = useState(quote?.remark ?? '');
  const wrong = page.trim() !== '' && !/^\d{1,5}$/.test(page.trim());
  return (
    <form
      className="stack tight"
      onSubmit={(e) => {
        e.preventDefault();
        if (!text.trim() || wrong) return;
        const said = {
          text: text.trim(),
          page: Number(page) || undefined,
          remark: remark.trim() || undefined,
        };
        if (!save(said) || quote) return;
        setText('');
        setPage('');
        setRemark('');
      }}
    >
      <label className="field">
        Quote
        <textarea
          rows={3}
          maxLength={1000}
          placeholder="A line worth keeping"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      {(quote || text.trim()) && (
        <div className="controls">
          {paged && (
            <label className="field">
              Page
              <input inputMode="numeric" value={page} onChange={(e) => setPage(e.target.value)} />
            </label>
          )}
          <label className="field">
            Your own remark
            <input maxLength={500} value={remark} onChange={(e) => setRemark(e.target.value)} />
          </label>
        </div>
      )}
      {wrong && <p className="quiet">Please give the page as a number.</p>}
      <div className="line">
        <Action type="submit" tone="tonal" disabled={!text.trim() || wrong}>
          {action}
        </Action>
        {cancel && <Action onClick={cancel}>Cancel</Action>}
      </div>
    </form>
  );
}
/** Adds a line to a work. Two people who do so at once both keep theirs. */
export function addQuote(model: Shelves, item: Row, said: Pick<Quote, 'text' | 'page' | 'remark'>) {
  const quote: Quote = {
    id: entryId(),
    ...said,
    day: model.today,
    ...(model.space.circle ? { who: model.uid } : {}),
  };
  return !!model.update(
    item,
    withQuotes([...quotesOf(item.payload), quote]),
    `Kept from ${item.payload.title}`,
  );
}

/** One quote. From a page further on it stays covered until someone wants to see it. */
function Line({
  model,
  shelved: { item, now },
  quote,
  open,
}: {
  model: Shelves;
  shelved: Shelved;
  quote: Quote;
  /** Leads to the work, on a page with quotes from many. */
  open?: (id: string) => void;
}) {
  const [shown, show] = useState(false);
  const [editing, edit] = useState(false);
  const hand = useHandoff('library');
  const p = item.payload;
  const all = quotesOf(p);
  if (!shown && isAhead(quote, p, now, model.uid))
    return (
      <div className="quote covered">
        <p className="quiet">
          {model.nameOf(quote.who)} kept something from page {quote.page}, further on than you are.
        </p>
        <Action onClick={() => show(true)}>Show it anyway</Action>
      </div>
    );
  if (editing)
    return (
      <div className="leaf plain">
        <QuoteForm
          quote={quote}
          paged={p.unit === 'pages'}
          action="Save quote"
          cancel={() => edit(false)}
          save={(said) => {
            const next = withQuotes(all.map((q) => (q.id === quote.id ? { ...q, ...said } : q)));
            const saved = !!model.update(item, next, 'Changed');
            if (saved) edit(false);
            return saved;
          }}
        />
        <Action
          tone="ghost"
          className="start"
          onClick={() =>
            void model.update(item, withQuotes(all.filter((q) => q.id !== quote.id)), 'Removed')
          }
        >
          Remove
        </Action>
      </div>
    );
  const about = [
    quote.page && `Page ${quote.page}`,
    model.space.circle && quote.who && `kept by ${model.nameOf(quote.who)}`,
  ].filter(Boolean);
  const source = [p.creator, p.title, quote.page && `page ${quote.page}`]
    .filter(Boolean)
    .join(', ');
  // The note keeps the words, says where they are from, and links back to the work.
  const note = hand(
    'notes',
    {
      title: `A line from ${p.title}`,
      body: [quote.text.replace(/^/gm, '> '), `> — ${source}`, quote.remark]
        .filter(Boolean)
        .join('\n\n'),
      tags: p.tags,
    },
    item,
  );
  return (
    <figure className="quote">
      <blockquote dir="auto">{quote.text}</blockquote>
      {quote.remark && (
        <p className="remark" dir="auto">
          {quote.remark}
        </p>
      )}
      <figcaption>
        {open && (
          <button type="button" onClick={() => open(item.id)}>
            {p.title}
          </button>
        )}
        {[open && p.creator, ...about].filter(Boolean).map((words) => (
          <span key={`${words}`}>{words}</span>
        ))}
        {note && (
          <Action tone="ghost" aria-label={`To a note: ${quote.text.slice(0, 40)}`} onClick={note}>
            To a note
          </Action>
        )}
        {model.canEdit(item) && (
          <Action
            tone="ghost"
            aria-label={`Change quote: ${quote.text.slice(0, 40)}`}
            onClick={() => edit(true)}
          >
            Change
          </Action>
        )}
      </figcaption>
    </figure>
  );
}

export function WorkQuotes({ model, shelved }: { model: Shelves; shelved: Shelved }) {
  const { item, now } = shelved;
  const p = item.payload;
  const quotes = quotesOf(p);
  const editable = model.canEdit(item);
  if (!quotes.length && !editable) return null;
  // A file is read from the top, so nothing in it can be covered.
  const seen = quotes.filter((q) => !isAhead(q, p, now, model.uid));
  return (
    <section className="record-block" aria-label="Quotes">
      <Tip about="library.quotes" name="quotes">
        <h3 className="eyebrow">Quotes</h3>
      </Tip>
      {quotes.map((q) => (
        <Line key={q.id} model={model} shelved={shelved} quote={q} />
      ))}
      {editable && (
        <QuoteForm
          paged={p.unit === 'pages'}
          action="Keep quote"
          save={(said) => addQuote(model, item, said)}
        />
      )}
      {seen.length > 0 && (
        <Action
          className="start"
          onClick={() =>
            download(
              `${fileName(p.title)}.md`,
              quotesFile({ ...p, ...withQuotes(seen) }),
              'text/markdown',
            )
          }
        >
          Save these quotes as a file
        </Action>
      )}
    </section>
  );
}

const first = 30;
/** Every quote in the library, the latest first. */
export function AllQuotes({
  model,
  works,
  open,
}: {
  model: Shelves;
  works: readonly Shelved[];
  open: (id: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [all, showAll] = useState(false);
  const words = plainText(query).split(' ').filter(Boolean);
  const rows = works
    .flatMap((shelved) =>
      quotesOf(shelved.item.payload).map((quote, at) => ({ shelved, quote, at })),
    )
    .filter(({ shelved: { item, now }, quote }) => {
      if (!words.length) return true;
      // A search must not tell what a covered quote says.
      if (isAhead(quote, item.payload, now, model.uid)) return false;
      const { title, creator } = item.payload;
      const text = plainText([quote.text, quote.remark ?? '', title, creator].join(' '));
      return words.every((w) => text.includes(w));
    })
    .sort((a, b) => (b.quote.day ?? '').localeCompare(a.quote.day ?? '') || b.at - a.at);
  return (
    <div className="stack">
      {(rows.length > 5 || words.length > 0) && (
        <input
          className="input"
          type="search"
          aria-label="Search quotes"
          placeholder="Search quotes and remarks"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}
      {rows.length > 0 && (
        <div className="quote-wall">
          {(all ? rows : rows.slice(0, first)).map(({ shelved, quote }) => (
            <Line
              key={`${shelved.item.id} ${quote.id}`}
              model={model}
              shelved={shelved}
              quote={quote}
              open={open}
            />
          ))}
        </div>
      )}
      {rows.length > first && !all && (
        <Action className="start" onClick={() => showAll(true)}>
          All {rows.length}
        </Action>
      )}
      {!rows.length && (
        <p className="quiet">
          {words.length
            ? 'No quote with these words.'
            : 'No quotes yet. Open a work and keep a line you want to find again.'}
        </p>
      )}
    </div>
  );
}
