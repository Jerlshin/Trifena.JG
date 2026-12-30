import { useSpace } from '@core/connections/Spaces';
import { localIndex } from '@core/index/localIndex';
import { normalizeTag, normalizeTags } from '@core/taxonomy/areas';
import { X } from 'lucide-react';
import { useId, useState } from 'react';
import { Action } from '../../design-system/Primitives';

export function TagInput({
  value,
  onChange,
  label = 'Tags',
  placeholder = 'Add tag (Enter)',
  disabled,
}: {
  value: readonly string[];
  onChange: (next: string[]) => void;
  label?: string;
  placeholder?: string;
  disabled?: boolean;
}) {
  const { space, configs } = useSpace();
  const [draft, setDraft] = useState('');
  const listId = useId();
  const enabled = new Set(configs.filter((c) => c.enabled).map((c) => c.pluginId));
  const suggestions = localIndex.allTags(space.root, enabled);
  const clean = normalizeTags(value);

  function add(raw: string) {
    const next = normalizeTags([...clean, ...raw.split(',')]);
    onChange(next);
    setDraft('');
  }

  const offers = suggestions.filter((t) => !clean.includes(t));
  return (
    <div className="tagging">
      <label className="field">
        {label}
        <span className="line one-row">
          <input
            className="input grow"
            list={listId}
            disabled={disabled}
            placeholder={placeholder}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if ((e.key === 'Enter' || e.key === ',') && draft.trim()) {
                e.preventDefault();
                add(draft);
              }
            }}
            onBlur={() => {
              if (draft.trim()) add(draft);
            }}
          />
          {!disabled && draft.trim() && (
            <Action tone="tonal" onClick={() => add(draft)}>
              Add #{normalizeTag(draft)}
            </Action>
          )}
        </span>
        <datalist id={listId}>
          {offers.map((t) => (
            <option key={t} value={t} />
          ))}
        </datalist>
      </label>
      {clean.length > 0 && (
        <ul className="chips" aria-label={`${label} added`}>
          {clean.map((tag) => (
            <li key={tag}>
              <Action
                className="tag"
                disabled={disabled}
                aria-label={`Remove tag ${tag}`}
                onClick={() => onChange(clean.filter((t) => t !== tag))}
              >
                #{tag}
                {!disabled && <X size={14} aria-hidden="true" />}
              </Action>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
