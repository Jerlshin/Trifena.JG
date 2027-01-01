import { Check } from 'lucide-react';

interface Props {
  label: string;
  on: boolean;
  set: (on: boolean) => void;
  disabled?: boolean;
}
/** The round mark beside a row whose name opens something else. */
export function Tick({ label, on, set, disabled }: Props) {
  return (
    <button
      type="button"
      className="tick-box"
      aria-label={label}
      aria-pressed={on}
      disabled={disabled}
      onClick={() => set(!on)}
    >
      <Check size={15} strokeWidth={3} aria-hidden="true" />
    </button>
  );
}
/** A whole row to tap, for shopping, packing and anything done with one hand. */
export function TickRow({
  label,
  note,
  on,
  set,
  disabled,
  choice,
}: Props & {
  note?: string;
  /** Ticked means picked, not finished, so the words are not crossed out. */
  choice?: boolean;
}) {
  return (
    <label className="tick-row" data-choice={choice}>
      <input
        type="checkbox"
        checked={on}
        disabled={disabled}
        onChange={(e) => set(e.target.checked)}
      />
      <span>{label}</span>
      {note && <small>{note}</small>}
    </label>
  );
}
