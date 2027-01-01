import { useSpace } from '@core/connections/Spaces';
import type { Item } from '@core/data/items';
import { useListening } from '@core/data/useRows';
import { featureEnabled } from '@core/plugins/live';
import {
  type LocalDateString as Day,
  formatLocalDate as format,
  isValidLocalDate,
} from '@shared/dates/localDate';
import { useDeferredValue, useMemo, useState } from 'react';
import { Action } from '../../design-system/Primitives';
import { Empty } from '../../design-system/Surface';
import { type Entry, find, isWritten, thankful, wordsOf } from './engine';
import { pathIn } from './page';

const few = 40;
/** Every page on this device. The first time they are fetched, after that only what is new. */
function usePages() {
  const { repo, profile } = useSpace();
  const query = { path: pathIn(`users/${profile.uid}`), whole: true };
  useListening(repo, [query]);
  const { rows, whole } = repo.rows<Item<Entry>>(query);
  const pages = useMemo(
    () => (rows ?? []).filter((r) => !r.deletedAt && isValidLocalDate(r.payload?.day ?? '')),
    [rows],
  );
  return { pages, whole };
}
export function Pages({
  first,
  open,
  week,
}: {
  /** Words another place looked for. */
  first: string;
  open: (day: Day) => void;
  week: (day: Day) => void;
}) {
  const { context } = useSpace();
  const { pages, whole } = usePages();
  const [query, type] = useState(first);
  const [thanks, only] = useState(false);
  const [size, more] = useState(few);
  const asked = useDeferredValue(query);
  const lines = useMemo(() => thankful(pages), [pages]);
  const hits = useMemo(
    () =>
      asked.trim()
        ? find(pages, asked)
        : pages
            .filter((p) => isWritten(p.payload))
            .sort((a, b) => b.payload.day.localeCompare(a.payload.day))
            .map((item) => ({ item, snippet: wordsOf(item.payload).slice(0, 160) })),
    [pages, asked],
  );
  const shown = thanks ? lines : hits;
  return (
    <section className="stack journal-pages" aria-label="All pages">
      <label className="field">
        Search in everything you wrote
        <input
          type="search"
          value={query}
          onChange={(e) => {
            type(e.target.value);
            only(false);
            more(few);
          }}
        />
        <small>This happens on your device. What you look for is sent nowhere.</small>
      </label>
      {featureEnabled(context('journal').settings, 'gratitude') && (
        <div className="filters">
          <Action
            aria-pressed={thanks}
            onClick={() => {
              only(!thanks);
              type('');
              more(few);
            }}
          >
            Grateful for
          </Action>
        </div>
      )}
      <p className="quiet" role="status">
        {!whole && 'Bringing your pages to this device. This happens once. '}
        {thanks
          ? `Gratitude on ${lines.length} ${lines.length === 1 ? 'day' : 'days'}`
          : `${hits.length} ${hits.length === 1 ? 'page' : 'pages'}`}
      </p>
      {thanks ? (
        <ul className="entries">
          {lines.slice(0, size).map((t) => (
            <li className="entry" key={t.day}>
              <button type="button" className="entry-name" onClick={() => open(t.day)}>
                <strong dir="auto">{t.lines.join(' · ')}</strong>
                <small>{format(t.day)}</small>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <ul className="entries">
          {hits.slice(0, size).map(({ item: { id, payload: p }, snippet }) => (
            <li className="entry" key={id}>
              <button
                type="button"
                className="entry-name"
                onClick={() => (p.kind === 'week' ? week(p.day) : open(p.day))}
              >
                <strong>{p.kind === 'week' ? `Week of ${format(p.day)}` : format(p.day)}</strong>
                <small dir="auto">
                  {p.conflictOf && 'A second version · '}
                  {snippet}
                </small>
              </button>
            </li>
          ))}
        </ul>
      )}
      {shown.length > size && (
        <Action className="start" onClick={() => more(size + few)}>
          Show more
        </Action>
      )}
      {whole && !shown.length && (
        <Empty motif="lantern">
          <h2>{query ? 'No page holds these words.' : 'Nothing written yet.'}</h2>
          {query && <Action onClick={() => type('')}>Show all pages</Action>}
        </Empty>
      )}
    </section>
  );
}
