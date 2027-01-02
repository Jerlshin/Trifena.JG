import type { Item } from '@core/data/items';
import { Tip } from '@core/guide/Tip';
import { useId, useMemo, useState } from 'react';
import { Action } from '../../design-system/Primitives';
import { mentionsOf, type Note, neighbours, type Side } from './engine';

const nameOf = (item: Item<Note>) => item.payload.title || 'Untitled';
const counted = (n: number) => `${n} ${n === 1 ? 'note' : 'notes'}`;

/**
 * The notes around this one: those that mention it on the left, those it links to on the right. On a
 * phone, and for anyone who prefers it, the same as two lists. There is no picture of everything.
 */
export function Neighbours({
  item,
  notes,
  open,
  filter,
}: {
  item: Item<Note>;
  notes: readonly Item<Note>[];
  open: (id: string) => void;
  /** Shows every note that mentions this one in the list. */
  filter: () => void;
}) {
  const [further, go] = useState(false);
  const [plain, asLists] = useState(false);
  const id = useId();
  const { title } = item.payload;
  // Reading every text takes a moment, so it happens when notes change and not for each letter.
  const all = useMemo(() => mentionsOf(item.id, title, notes), [item.id, title, notes]);
  const { links, mentions } = neighbours(item, notes, all);
  const [out, into] = [links.notes.length + links.more, mentions.notes.length + mentions.more];
  if (!out && !into) return null;
  const said = [
    out ? `It links to ${counted(out)}.` : 'It links to no other note.',
    into ? `${counted(into)} ${into === 1 ? 'mentions' : 'mention'} it.` : 'No note mentions it.',
  ].join(' ');
  const side = (name: string, { notes: near, more }: Side, place: 'left' | 'right') => (
    <div className="kin-side" data-side={place}>
      <h4 className="eyebrow" id={`${id}-${place}`}>
        {name}
      </h4>
      {near.length > 0 && !plain && <Lines count={near.length} place={place} />}
      {near.length ? (
        <ul aria-labelledby={`${id}-${place}`}>
          {near.map((n) => (
            <li key={n.id}>
              <button type="button" className="kin" onClick={() => open(n.id)}>
                {nameOf(n)}
              </button>
              {further && <Beyond of={n} without={item.id} notes={notes} open={open} />}
            </li>
          ))}
        </ul>
      ) : (
        <p className="quiet">None yet</p>
      )}
      {more > 0 && <p className="quiet">and {counted(more)} more</p>}
    </div>
  );
  return (
    <details className="disclosure">
      <summary>Neighbours · {out + into}</summary>
      <Tip about="notes.links" name="links between notes">
        <p className="quiet">{said}</p>
      </Tip>
      <figure className="kinship">
        <div className="kin-grid" data-plain={plain}>
          {side('Mentioned in', mentions, 'left')}
          <p className="kin-self">{nameOf(item)}</p>
          {side('Links to', links, 'right')}
        </div>
      </figure>
      <div className="line">
        <Action tone="ghost" aria-pressed={further} onClick={() => go(!further)}>
          One step further
        </Action>
        <Action
          tone="ghost"
          className="wide-only"
          aria-pressed={plain}
          onClick={() => asLists(!plain)}
        >
          Show as lists
        </Action>
        {into > 0 && (
          <Action tone="ghost" onClick={filter}>
            Mentions in the list
          </Action>
        )}
      </div>
    </details>
  );
}
/** Thin lines from the middle to each row. The rows share the height, so the ends are known. */
function Lines({ count, place }: { count: number; place: 'left' | 'right' }) {
  return (
    <svg
      aria-hidden="true"
      className="kin-lines"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      fill="none"
      stroke="currentColor"
    >
      {Array.from({ length: count }, (_, i) => {
        const y = ((i + 0.5) / count) * 100;
        const d =
          place === 'right' ? `M0 50C55 50 45 ${y} 100 ${y}` : `M100 50C45 50 55 ${y} 0 ${y}`;
        return <path key={y} d={d} vectorEffect="non-scaling-stroke" />;
      })}
    </svg>
  );
}
const beyond = 4;
function Beyond({
  of,
  without,
  notes,
  open,
}: {
  of: Item<Note>;
  without: string;
  notes: readonly Item<Note>[];
  open: (id: string) => void;
}) {
  const { links, mentions } = neighbours(of, notes);
  const next = [
    ...new Map([...links.notes, ...mentions.notes].map((n) => [n.id, n])).values(),
  ].filter((n) => n.id !== without);
  if (!next.length) return <p className="quiet">Nothing beyond this one.</p>;
  return (
    <ul className="kin-beyond" aria-label={`Next to ${nameOf(of)}`}>
      {next.slice(0, beyond).map((n) => (
        <li key={n.id}>
          <button type="button" className="kin" onClick={() => open(n.id)}>
            {nameOf(n)}
          </button>
        </li>
      ))}
      {next.length > beyond && <li className="quiet">and {next.length - beyond} more</li>}
    </ul>
  );
}
