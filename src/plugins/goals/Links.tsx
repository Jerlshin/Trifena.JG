import { reference } from '@core/links/graph';
import type { Reference } from '@core/links/types';
import { X } from 'lucide-react';
import { useId, useState } from 'react';
import { Action } from '../../design-system/Primitives';
import type { Model } from './useGoals';

/** Habits, tasks, notes, trips and anything else that moves this goal. */
export function Links({
  model,
  value,
  set,
}: {
  model: Model;
  value: Reference[];
  set: (next: Reference[]) => void;
}) {
  const [text, type] = useState('');
  const names = useId();
  const { configs, index, registry, survey, space } = model;
  const on = new Set(configs.filter((c) => c.enabled).map((c) => c.pluginId));
  const word = text.trim().toLocaleLowerCase();
  const nameOf = (id: string) => registry.getById(id)?.displayName ?? id;
  const found = word
    ? index
        .filter(
          (i) =>
            i.pluginId !== 'goals' &&
            on.has(i.pluginId) &&
            i.title.toLocaleLowerCase().includes(word),
        )
        .slice(0, 6)
    : [];
  const taken = (id: string) => value.some((l) => l.targetId === id);
  return (
    <div className="stack tight">
      <label className="field">
        What moves this
        <input
          placeholder="A habit, a task, a note, a trip"
          value={text}
          aria-controls={names}
          onFocus={survey}
          onChange={(e) => type(e.target.value)}
        />
      </label>
      <ul className="entries" id={names}>
        {found.map((i) => (
          <li key={`${i.pluginId}:${i.id}`} className="entry">
            <button
              type="button"
              className="entry-name"
              disabled={taken(i.id)}
              onClick={() => {
                set([...value, reference(i, undefined, space.root, 'references')]);
                type('');
              }}
            >
              <strong>{i.title}</strong>
              <small>{taken(i.id) ? 'Linked already' : nameOf(i.pluginId)}</small>
            </button>
          </li>
        ))}
      </ul>
      {word && !found.length && <p className="quiet">Nothing here has this name.</p>}
      {value.length > 0 && (
        <ul className="chips" aria-label="Linked">
          {value.map((link) => (
            <li key={`${link.targetPlugin}:${link.targetId}`}>
              <Action
                className="tag"
                aria-label={`Remove link to ${link.label}`}
                onClick={() => set(value.filter((l) => l !== link))}
              >
                {link.label}
                <X size={14} aria-hidden="true" />
              </Action>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
