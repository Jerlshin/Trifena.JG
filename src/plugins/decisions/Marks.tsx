import { type Happened, levels, type Undo } from './engine';

/** What is at stake, as a door: it stands open, it is ajar, or it closes behind you. */
export function Door({ undo }: { undo: Undo }) {
  const edge = { easy: 'M7 4 14 6v16l-7-2Z', effort: 'M7 4l9 1v16l-9-1Z', no: 'M7 4h10v16H7Z' }[
    undo
  ];
  return (
    <svg className="door" data-undo={undo} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 20h16M7 20V4h10v16" />
      <path className="door-leaf" d={edge} />
      {undo === 'no' && <circle cx="14.5" cy="12.5" r=".9" />}
    </svg>
  );
}

/** How sure somebody was, as steps that rise. The words beside it say the same. */
export function Sureness({ sure }: { sure: number }) {
  return (
    <span className="sure-steps" aria-hidden="true">
      {levels.map((level) => (
        <i key={level} data-on={level <= sure} />
      ))}
    </span>
  );
}

/** Whole, half or empty. The form says it, not the colour. */
export function Outcome({ happened }: { happened: Happened }) {
  return <i className="outcome" data-happened={happened} aria-hidden="true" />;
}
