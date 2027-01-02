import { type ReactNode, useId } from 'react';

/** One pane for what belongs together: its name, one line about it, and its controls below. */
export function Group({
  title,
  tip,
  note,
  aside,
  tone,
  id,
  place,
  children,
}: {
  title: string;
  /** The lantern that explains it. */
  tip?: ReactNode;
  note?: ReactNode;
  /** What is done with the whole pane. It stands opposite the name where there is room. */
  aside?: ReactNode;
  tone?: 'caution';
  /** Where the pane lies on a plan. */
  id?: string;
  place?: 'lead';
  children?: ReactNode;
}) {
  return (
    <section
      id={id}
      tabIndex={id ? -1 : undefined}
      className="setting-group"
      aria-label={title}
      data-tone={tone}
      data-place={place}
    >
      <header>
        <div>
          <div className="lit">
            <h2>{title}</h2>
            {tip}
          </div>
          {note && <p className="quiet">{note}</p>}
        </div>
        {aside}
      </header>
      {children}
    </section>
  );
}
/**
 * One question with its answer below it. The name is no `legend`: Safari gives a legend no cell of
 * a grid, and everything after it then lands in the wrong column.
 */
export function Choice({
  title,
  tip,
  says,
  note,
  wide,
  children,
}: {
  title: string;
  /** The lantern that explains it. */
  tip?: ReactNode;
  /** The answer takes the whole line, below its name, also where there is room beside it. */
  wide?: boolean;
  /** The present answer in words, where the control does not spell it out. */
  says?: ReactNode;
  note?: ReactNode;
  children: ReactNode;
}) {
  const name = useId();
  return (
    <fieldset className="choice" data-wide={wide} aria-labelledby={name}>
      <div className="choice-head">
        <span id={name}>{title}</span>
        {tip}
        {says && <em aria-hidden="true">{says}</em>}
      </div>
      <div className="choice-answer">{children}</div>
      {note && <p className="quiet">{note}</p>}
    </fieldset>
  );
}
/** A few answers side by side on one track. With a picture each, they stand as even tiles. */
export function Options<T extends string | number>({
  title,
  tip,
  options,
  value,
  set,
  mark,
  note,
  children,
}: {
  title: string;
  tip?: ReactNode;
  options: readonly (readonly [T, string])[];
  value: T | undefined;
  set: (value: T) => void;
  /** A small picture with each answer. */
  mark?: (id: T) => ReactNode;
  note?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <Choice title={title} tip={tip} note={note}>
      <div className="segments" data-marked={!!mark}>
        {options.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={value === id}
            onClick={() => {
              if (value !== id) set(id);
            }}
          >
            {mark?.(id)}
            <span>{label}</span>
          </button>
        ))}
      </div>
      {children}
    </Choice>
  );
}
