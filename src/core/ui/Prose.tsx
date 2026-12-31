import { type Entry, type Inline, inline, type List, parse, plain } from '@core/writing/markdown';
import { ListPlus } from 'lucide-react';
import { type ReactNode, useMemo } from 'react';

export { type Heading, outline } from '@core/writing/markdown';

interface Reading {
  brief?: boolean;
  onWikiLink?: (title: string) => void;
  leads?: (title: string) => boolean;
}
function words(parts: Inline[], reading: Reading): ReactNode[] {
  return parts.map((part, i) => {
    if (typeof part === 'string') return part;
    const key = `${part.kind}-${i}`;
    switch (part.kind) {
      case 'code':
        return <code key={key}>{part.text}</code>;
      case 'wiki':
        return reading.onWikiLink ? (
          <button
            key={key}
            type="button"
            className="wikilink"
            data-missing={reading.leads?.(part.title) === false || undefined}
            onClick={() => reading.onWikiLink?.(part.title)}
          >
            {part.words}
          </button>
        ) : (
          <span key={key} className="pill accent">
            {part.words}
          </span>
        );
      case 'link':
        // An excerpt often sits inside something that can be pressed itself.
        return reading.brief ? (
          <span key={key}>{words(part.parts, reading)}</span>
        ) : (
          <a
            key={key}
            className="outlink"
            href={part.href}
            target="_blank"
            rel="noopener noreferrer"
            referrerPolicy="no-referrer"
          >
            {words(part.parts, reading)}
          </a>
        );
      default: {
        const Tag = part.kind;
        return <Tag key={key}>{words(part.parts, reading)}</Tag>;
      }
    }
  });
}
const draw = (text: string, reading: Reading) => words(inline(text), reading);

interface Ticking {
  toggle?: (line: number) => void;
  onLine?: (line: number, text: string) => void;
  lineLabel: string;
}
function Check({ entry, reading, on }: { entry: Entry; reading: Reading; on: Ticking }) {
  const text = plain(entry.text);
  const box = (
    <label className="line">
      <input
        type="checkbox"
        disabled={!on.toggle}
        checked={!!entry.done}
        onChange={() => on.toggle?.(entry.line)}
      />
      <span>{entry.text ? draw(entry.text, reading) : 'Checklist item'}</span>
    </label>
  );
  if (!on.onLine || !text) return box;
  return (
    <div className="check-row">
      {box}
      <button
        type="button"
        className="action ghost"
        aria-label={`${on.lineLabel}: ${text}`}
        title={on.lineLabel}
        onClick={() => on.onLine?.(entry.line, text)}
      >
        <ListPlus size={18} aria-hidden="true" />
      </button>
    </div>
  );
}
function Items({ list, reading, on }: { list: List; reading: Reading; on: Ticking }) {
  const Tag = list.ordered ? 'ol' : 'ul';
  const first = list.entries[0]?.number ?? 1;
  return (
    <Tag start={list.ordered && first !== 1 ? first : undefined}>
      {list.entries.map((entry, i) => (
        // The number someone typed is the one they see, also where they left a gap.
        <li
          key={entry.line}
          className={entry.done === undefined ? undefined : 'checked-item'}
          value={list.ordered && entry.number !== first + i ? entry.number : undefined}
        >
          {entry.done === undefined ? (
            draw(entry.text, reading)
          ) : (
            <Check entry={entry} reading={reading} on={on} />
          )}
          {entry.lists.map((inner) => (
            <Items key={inner.entries[0]?.line} list={inner} reading={reading} on={on} />
          ))}
        </li>
      ))}
    </Tag>
  );
}

/** The first lines of a text in body size, for cards. */
function Excerpt({ body, reading, on }: { body: string; reading: Reading; on: Ticking }) {
  const lines = body.split('\n').flatMap((text, line) => (text ? [{ text, line }] : []));
  return (
    <div className="stack tight quiet">
      {lines.slice(0, 6).map(({ text, line }) => {
        const block = parse(text)[0];
        const entry = block?.kind === 'list' ? block.list.entries[0] : undefined;
        if (block?.kind === 'heading') return <strong key={line}>{plain(block.text)}</strong>;
        if (block?.kind === 'rule') return <hr key={line} />;
        if (block?.kind === 'quote')
          return (
            <blockquote key={line} className="scope">
              {draw(block.text, reading)}
            </blockquote>
          );
        if (entry?.done !== undefined)
          return <Check key={line} entry={{ ...entry, line }} reading={reading} on={on} />;
        const mark = entry && (entry.number === undefined ? '• ' : `${entry.number}. `);
        return <p key={line}>{draw(entry ? mark + entry.text : text, reading)}</p>;
      })}
    </div>
  );
}

/**
 * Draws the calm Markdown of Trifena: headings, lists in lists, checklists, quotes, tables, code,
 * emphasis, highlights, addresses and `[[links]]`. HTML stays text and no picture is ever fetched.
 */
export function Prose({
  body,
  toggle,
  brief,
  onWikiLink,
  leads,
  onLine,
  lineLabel = 'Make a task',
}: {
  body: string;
  /** Called with the line of the source, counted from zero. */
  toggle?: (line: number) => void;
  /** A short excerpt for cards: the first lines, in body size. */
  brief?: boolean;
  /** Called with the title in the brackets, not with the words shown for it. */
  onWikiLink?: (title: string) => void;
  /** Whether a title leads anywhere yet. Links that do not are drawn differently. */
  leads?: (title: string) => boolean;
  /** Offers something to do with one checklist line, and what the button is called. */
  onLine?: (line: number, text: string) => void;
  lineLabel?: string;
}) {
  const blocks = useMemo(() => (brief ? [] : parse(body)), [body, brief]);
  const reading: Reading = { brief, onWikiLink, leads };
  const on: Ticking = { toggle, onLine, lineLabel };
  if (brief) return <Excerpt body={body} reading={reading} on={on} />;
  return (
    <div className="prose stack">
      {blocks.map((block) => {
        const key = block.line;
        switch (block.kind) {
          case 'heading': {
            const Tag = block.level === 3 ? 'h3' : 'h2';
            return (
              <Tag key={key} data-line={key} tabIndex={-1}>
                {draw(block.text, reading)}
              </Tag>
            );
          }
          case 'rule':
            return <hr key={key} />;
          case 'quote':
            return (
              <blockquote key={key} className="scope">
                {draw(block.text, reading)}
              </blockquote>
            );
          case 'code':
            return (
              <pre key={key}>
                <code>{block.text}</code>
              </pre>
            );
          case 'list':
            return <Items key={key} list={block.list} reading={reading} on={on} />;
          case 'table':
            return (
              // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling region needs keyboard focus
              <section key={key} className="prose-table" tabIndex={0} aria-label="Table">
                <table>
                  <thead>
                    <tr>
                      {block.head.map((cell, c) => (
                        <th key={`${c}-${cell}`} scope="col" data-align={block.align[c]}>
                          {draw(cell, reading)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {block.rows.map((row, r) => (
                      <tr key={`${key + 2 + r}`}>
                        {row.map((cell, c) => (
                          <td key={`${c}-${cell}`} data-align={block.align[c]}>
                            {draw(cell, reading)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            );
          default:
            return <p key={key}>{draw(block.text, reading)}</p>;
        }
      })}
    </div>
  );
}
