import type { Ref } from 'react';

/**
 * A small paper lantern beside what it can explain. It lights up under a pointer, a key or a finger
 * and says nothing by itself. It has no `title`, because a tooltip would open without being asked.
 */
export function Lantern({
  ref,
  label,
  lit,
  press,
  near,
}: {
  ref?: Ref<HTMLButtonElement>;
  label: string;
  /** What it explains is open. */
  lit: boolean;
  press: () => void;
  /** Somebody is about to ask. */
  near?: () => void;
}) {
  return (
    <button
      ref={ref}
      type="button"
      className="lamp"
      aria-label={label}
      aria-haspopup="dialog"
      aria-expanded={lit}
      onClick={press}
      onFocus={near}
      onPointerEnter={near}
    >
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <path className="lamp-glow" d="M7 4.3C4.3 6.5 4.3 12.9 7 15.1h6c2.7-2.2 2.7-8.6 0-10.8z" />
        <path
          className="lamp-flame"
          d="M10.1 6.9c1.4 1.6 2 2.6 2 3.6a2 2 0 0 1-4.1.1c0-1.1.7-2.1 2.1-3.7z"
        />
        <path
          className="lamp-ink"
          d="M10 1.5v1.9M6.8 4.1h6.5M7 4.3C4.2 6.5 4.2 12.9 7 15.1M13 4.3c2.8 2.2 2.8 8.6 0 10.8M6.8 15.4h6.5M10 15.6v2.7"
        />
      </svg>
    </button>
  );
}
