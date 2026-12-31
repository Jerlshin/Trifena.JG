import { Search, SlidersHorizontal, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Action } from '../../design-system/Primitives';
import { Sheet } from '../../design-system/Surface';
import type { Address, Name } from './address';
import { type Filters, fits, isOpen, noFilters, type Row } from './engine';
import type { Model } from './useTasks';

interface Props {
  model: Model;
  address: Address;
  filters: Filters;
  rows: Row[];
}
const priorities = { high: 'High priority', normal: 'Normal', low: 'Low' };

/** What is filtered now, in words that can be taken away one by one. */
export function applied({ model, filters: f }: Pick<Props, 'model' | 'filters'>): [Name, string][] {
  return (
    [
      ['q', f.q && `“${f.q}”`],
      ['who', f.who === 'mine' && 'Mine'],
      ['only', { waiting: 'Waiting', nodate: 'No date', quick: 'Quick' }[f.only]],
      ['project', f.project],
      ['tag', f.tag && `#${f.tag}`],
      ['area', f.area && model.known.areas?.find((a) => a.id === f.area)?.label],
      ['priority', f.priority && priorities[f.priority as keyof typeof priorities]],
    ] as [Name, string | false | undefined][]
  ).filter((entry): entry is [Name, string] => !!entry[1]);
}
export function SearchField({ address, q }: { address: Address; q: string }) {
  const [text, type] = useState(q);
  const sent = useRef(q);
  // Taken away or put there by something else, such as a bookmark or "Clear filters".
  if (sent.current !== q) {
    sent.current = q;
    type(q);
  }
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return (
    <label className="task-search">
      <Search size={16} aria-hidden="true" />
      <input
        type="search"
        className="input"
        aria-label="Search tasks"
        placeholder="Search tasks"
        value={text}
        onChange={(e) => {
          const next = e.target.value;
          type(next);
          window.clearTimeout(timer.current);
          // A browser allows only so many changes of the address in a row.
          timer.current = window.setTimeout(() => {
            sent.current = next.trim();
            address.set({ q: next.trim(), day: '' });
          }, 150);
        }}
      />
    </label>
  );
}
export function Choices({ model, address, filters, rows }: Props) {
  const open = rows.filter((r) => isOpen(r.payload));
  const many = (patch: Partial<Filters>) =>
    open.filter((r) => fits(r.payload, { ...noFilters, ...patch }, model.uid, model.today)).length;
  const smart = [
    ...(model.circle ? [['who', 'mine', 'Mine'] as const] : []),
    ['only', 'waiting', 'Waiting'] as const,
    ['only', 'nodate', 'No date'] as const,
    ...(model.on('estimates') ? [['only', 'quick', 'Quick, ≤ 15 min'] as const] : []),
  ];
  const tags = [...new Set(rows.flatMap((r) => r.payload.tags))].sort();
  const areas = model.known.areas?.filter((a) => rows.some((r) => r.payload.areaId === a.id)) ?? [];
  const none = !applied({ model, filters }).length;
  const button = (label: string, n: number, on: boolean, press: () => void) => (
    <button key={label} type="button" className="task-filter" aria-pressed={on} onClick={press}>
      <span className="grow" dir="auto">
        {label}
      </span>
      <small>{n}</small>
    </button>
  );
  const pick = (name: Name, value: string) =>
    address.set({
      [name]: value,
      day: '',
      ...(address.get('view') === 'plan' ? { view: '' } : {}),
    });
  return (
    <>
      <fieldset className="task-filters">
        <legend className="eyebrow">Show</legend>
        {button('All', open.length, none, () => address.clear({ who: model.circle ? 'all' : '' }))}
        {smart.map(([name, value, label]) => {
          const on = filters[name] === value;
          return button(label, many({ [name]: value }), on, () =>
            pick(name, on ? (name === 'who' ? 'all' : '') : value),
          );
        })}
      </fieldset>
      {model.on('projects') && model.projects.length > 0 && (
        <fieldset className="task-filters">
          <legend className="eyebrow">Projects</legend>
          {model.projects
            .filter((p) => p.open || p.name === filters.project)
            .slice(0, 40)
            .map((p) =>
              button(p.name, p.open, filters.project === p.name, () =>
                pick('project', filters.project === p.name ? '' : p.name),
              ),
            )}
        </fieldset>
      )}
      <div className="task-filters">
        <select
          className="input"
          aria-label="Filter by priority"
          value={filters.priority}
          onChange={(e) => pick('priority', e.target.value)}
        >
          <option value="">All priorities</option>
          {Object.entries(priorities).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        {tags.length > 0 && (
          <select
            className="input"
            aria-label="Filter by tag"
            value={filters.tag}
            onChange={(e) => pick('tag', e.target.value)}
          >
            <option value="">All tags</option>
            {tags.map((t) => (
              <option key={t} value={t}>
                #{t}
              </option>
            ))}
          </select>
        )}
        {areas.length > 0 && (
          <select
            className="input"
            aria-label="Filter by area"
            value={filters.area}
            onChange={(e) => pick('area', e.target.value)}
          >
            <option value="">All areas</option>
            {areas.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label}
              </option>
            ))}
          </select>
        )}
      </div>
    </>
  );
}
/** Search and one button where there is no room for a rail, and what is filtered now. */
export function FilterBar({ rail, clear, ...props }: Props & { rail: boolean; clear: () => void }) {
  const { address, filters } = props;
  const [open, set] = useState(false);
  const now = applied(props);
  const found = props.rows.filter(
    (r) => isOpen(r.payload) && fits(r.payload, filters, props.model.uid, props.model.today),
  ).length;
  return (
    <>
      {!rail && (
        <div className="line one-row">
          <SearchField address={address} q={filters.q} />
          <Action aria-label="Filters" onClick={() => set(true)}>
            <SlidersHorizontal size={16} aria-hidden="true" />
            Filter
          </Action>
        </div>
      )}
      {now.length > 0 && (
        <ul className="chips" aria-label="Filters in use">
          {now.map(([name, label]) => (
            <li key={name}>
              <Action
                className="tag"
                aria-label={`Remove filter ${label}`}
                onClick={() => address.set({ [name]: name === 'who' ? 'all' : '' })}
              >
                {label}
                <X size={14} aria-hidden="true" />
              </Action>
            </li>
          ))}
          {now.length > 1 && (
            <li>
              <Action tone="ghost" onClick={clear}>
                Clear filters
              </Action>
            </li>
          )}
        </ul>
      )}
      {open && (
        <Sheet title="Filter tasks" close={() => set(false)}>
          <Choices {...props} />
          <div className="sheet-actions">
            <Action tone="primary" onClick={() => set(false)}>
              Show {found === 1 ? '1 open task' : `${found} open tasks`}
            </Action>
          </div>
        </Sheet>
      )}
    </>
  );
}
