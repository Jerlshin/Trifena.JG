import { Tip } from '@core/guide/Tip';
import type { Days } from '@core/river/gather';
import { formatLocalDate as format } from '@shared/dates/localDate';
import { useState } from 'react';
import { Action } from '../../design-system/Primitives';
import { useMedia } from '../../design-system/useMedia';
import { type Happening, inWords, isOver, type Kind, kinds, nextOf, timeWords } from './engine';
import type { Model, Row } from './useTime';

/** What someone wants to see of the calendar. It changes nothing and is not kept. */
export interface Lens {
  find: string;
  tag: string;
  kind: '' | Kind;
}
export const noLens: Lens = { find: '', tag: '', kind: '' };
export function narrowed(rows: Row[], { find, tag, kind }: Lens): Row[] {
  const words = find.trim().toLocaleLowerCase();
  return rows.filter(
    ({ payload: e }) =>
      (!tag || e.tags.includes(tag)) &&
      (!kind || e.kind === kind) &&
      (!words ||
        [e.title, e.place, e.body, ...e.tags].join(' ').toLocaleLowerCase().includes(words)),
  );
}
/** Rooms someone does not want in their calendar. Kept with the module, or for this visit only. */
export function useSourcesOff(model: Model) {
  const { settings } = model.context('rhythm');
  const [here, set] = useState<string[]>([]);
  const kept = settings?.off;
  const mine = model.mine && !!model.updateModuleSettings;
  const off = new Set(mine && Array.isArray(kept) ? (kept as string[]) : here);
  const turn = (id: string) => {
    const next = off.has(id) ? [...off].filter((x) => x !== id) : [...off, id];
    if (mine) void model.updateModuleSettings?.('rhythm', { ...settings, off: next });
    else set(next);
  };
  return [off, turn] as const;
}

export function Filter({
  model,
  lens,
  look,
  days,
  off,
  turn,
  count,
}: {
  model: Model;
  lens: Lens;
  look: (next: Lens) => void;
  days?: Days;
  off: ReadonlySet<string>;
  turn: (id: string) => void;
  count: number;
}) {
  const { rows, registry } = model;
  const roomy = useMedia('(min-width: 768px)');
  const [unfolded, unfold] = useState(false);
  const tags = [...new Set(rows.flatMap((r) => r.payload.tags))].sort();
  const present = [...new Set(rows.map((r) => r.payload.kind))];
  const from = new Set([...(days?.events ?? []).map((e) => e.pluginId), ...off]);
  const sources = [...from].flatMap((id) => {
    const manifest = id === 'rhythm' ? undefined : registry.getById(id);
    return manifest ? [{ id, name: manifest.displayName }] : [];
  });
  const active = [lens.tag, lens.kind].filter(Boolean).length;
  const any = !!lens.find || active > 0;
  if (!rows.length && !sources.length) return null;
  const all = (
    <div className="stack tight">
      <div className="filters">
        {rows.length > 0 && (
          <input
            type="search"
            className="input"
            aria-label="Find in Time"
            placeholder="Find"
            data-find
            value={lens.find}
            onChange={(e) => look({ ...lens, find: e.target.value })}
          />
        )}
        {tags.length > 0 && (
          <select
            className="input"
            aria-label="Filter by tag"
            value={lens.tag}
            onChange={(e) => look({ ...lens, tag: e.target.value })}
          >
            <option value="">All tags</option>
            {tags.map((t) => (
              <option key={t} value={t}>
                #{t}
              </option>
            ))}
          </select>
        )}
        {present.length > 1 && (
          <select
            className="input"
            aria-label="Filter by kind"
            value={lens.kind}
            onChange={(e) => look({ ...lens, kind: e.target.value as Lens['kind'] })}
          >
            <option value="">Every kind</option>
            {present.map((k) => (
              <option key={k} value={k}>
                {kinds[k]}
              </option>
            ))}
          </select>
        )}
        {any && (
          <Action tone="ghost" onClick={() => look(noLens)}>
            Show everything
          </Action>
        )}
      </div>
      {any && (
        <p className="quiet" role="status">
          {count} of {rows.length} entries
        </p>
      )}
      {sources.length > 0 && (
        <details className="disclosure">
          <summary>From other rooms{off.size > 0 && ` · ${off.size} hidden`}</summary>
          <fieldset className="filters">
            <legend className="sr-only">Rooms to show beside your events</legend>
            {sources.map(({ id, name }) => (
              <Action key={id} aria-pressed={!off.has(id)} onClick={() => turn(id)}>
                {name}
              </Action>
            ))}
            <Tip about="rhythm.sources" name="days from other rooms" />
          </fieldset>
        </details>
      )}
    </div>
  );
  if (roomy) return all;
  // In the hand the day comes first, and this waits behind one line.
  return (
    <details className="disclosure" open={unfolded} onToggle={(e) => unfold(e.currentTarget.open)}>
      <summary>Find and filter{active > 0 && ` · ${active}`}</summary>
      {all}
    </details>
  );
}

/** Entries that answer a search, wherever they lie: what is ahead first, then the newest. */
export function Found({
  model,
  rows,
  find,
  open,
}: {
  model: Model;
  rows: Row[];
  find: string;
  open: (h: Happening) => void;
}) {
  const { today, now, zone } = model;
  const all = rows.map((r) => nextOf(r, today, zone, now));
  const ahead = all
    .filter((h) => !isOver(h, today, now))
    .sort((a, b) => a.day.localeCompare(b.day));
  const past = all.filter((h) => isOver(h, today, now)).sort((a, b) => b.day.localeCompare(a.day));
  const list = [...ahead, ...past];
  if (!list.length) return <p className="quiet">Nothing in Time says “{find.trim()}”.</p>;
  return (
    <div className="entries">
      {list.slice(0, 100).map((h) => (
        <div key={h.id} className="entry">
          <button type="button" className="entry-name" data-row onClick={() => open(h)}>
            <strong>{h.entry.title}</strong>
            <small>
              {format(h.day, undefined, { dateStyle: 'medium' })}
              {h.time && ` · ${timeWords(h)}`}
            </small>
          </button>
          <span className="quiet">{inWords(h.day, today)}</span>
        </div>
      ))}
      {list.length > 100 && (
        <p className="quiet">The first 100 of {list.length}. Another word finds fewer.</p>
      )}
    </div>
  );
}
