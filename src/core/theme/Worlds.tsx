import { Check } from 'lucide-react';
import { type World, worlds } from './useTheme';

/** Small impressions of every place in the light of this hour. They travel as one sheet. */
export function Worlds({ value, set }: { value: World; set: (world: World) => void }) {
  return (
    <div className="stack">
      <div className="prints">
        {worlds.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={value === id}
            onClick={() => {
              if (value !== id) set(id);
            }}
          >
            <span className="proof-print" data-print={id}>
              {value === id && <Check size={16} aria-hidden="true" />}
            </span>
            <span className="line">{label}</span>
          </button>
        ))}
      </div>
      <p className="quiet">{worlds.find(([id]) => id === value)?.[2]}</p>
    </div>
  );
}
