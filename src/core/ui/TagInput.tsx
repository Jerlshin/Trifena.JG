import { useSpace } from '@core/connections/Spaces';
import { localIndex } from '@core/index/localIndex';
import { normalizeTag, normalizeTags } from '@core/taxonomy/areas';
import { useId, useState } from 'react';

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

  return (
    <div className="stack tight">
      <label className="field">
        {label}
        <div className="line">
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
            <button type="button" className="action tonal" onClick={() => add(draft)}>
              Add #{normalizeTag(draft)}
            </button>
          )}
        </div>
        <datalist id={listId}>
          {suggestions
            .filter((t) => !clean.includes(t))
            .map((t) => (
              <option key={t} value={t} />
            ))}
        </datalist>
      </label>
      {clean.length > 0 && (
        <div className="chips">
          {clean.map((tag) => (
            <button
              key={tag}
              type="button"
              className="action ghost"
              disabled={disabled}
              aria-label={`Remove tag ${tag}`}
              onClick={() => onChange(clean.filter((t) => t !== tag))}
            >
              #{tag}
              {!disabled && ' ×'}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
