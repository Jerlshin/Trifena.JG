import { Prose } from '@core/ui/Prose';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Action } from '../../design-system/Primitives';
import {
  type Choice,
  compare,
  join,
  merge,
  type Paragraph,
  type Piece,
  type Row,
  words,
} from './diff';

export interface Side {
  /** Whose text this is, such as "Saved by Maya" or "Your copy". */
  name: string;
  body: string;
}
const text = (parts: Paragraph[]) => join(parts).trimEnd();
function Words({ pieces }: { pieces: Piece[] }) {
  return pieces.map((piece, i) => {
    const key = `${i}-${piece.changed}`;
    return piece.changed && piece.text.trim() ? (
      <mark key={key}>{piece.text}</mark>
    ) : (
      <span key={key}>{piece.text}</span>
    );
  });
}

/**
 * Two texts side by side, paragraph by paragraph. What they share is folded away, and the words that
 * differ are marked. On a phone the two sides stand one above the other.
 */
export function Differences({
  rows,
  left,
  right,
  under,
}: {
  rows: Row[];
  /** What each side is called. */
  left: string;
  right: string;
  /** Drawn below each side of a difference. `at` is the position in `rows`. */
  under?: (at: number, side: 'left' | 'right', empty: boolean) => ReactNode;
}) {
  const total = rows.filter((r) => !r.same).length;
  let count = 0;
  return (
    <ol className="comparison">
      {rows.map((row, i) => {
        if (row.same) {
          const n = row.paragraphs.length;
          return (
            <li key={`${i}-same`}>
              <details className="disclosure">
                <summary>
                  {n === 1 ? 'One paragraph is the same' : `${n} paragraphs are the same`}
                </summary>
                <p className="pre">{text(row.paragraphs)}</p>
              </details>
            </li>
          );
        }
        count++;
        const [a, b] = [text(row.left), text(row.right)];
        const [before, after] = words(a, b);
        const sides = [
          { side: 'left', name: left, body: a, pieces: before },
          { side: 'right', name: right, body: b, pieces: after },
        ] as const;
        return (
          <li key={`${i}-other`}>
            <fieldset className="comparison-pair">
              <legend className="quiet">
                Difference {count} of {total}
              </legend>
              {sides.map(({ side, name, body, pieces }) => (
                <div key={side} className="comparison-side">
                  <strong>{name}</strong>
                  {body ? (
                    <p className="pre">
                      <Words pieces={pieces} />
                    </p>
                  ) : (
                    <p className="quiet">Nothing here.</p>
                  )}
                  {under?.(i, side, !body)}
                </div>
              ))}
            </fieldset>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Makes one text out of two after both were edited at the same moment. Nothing is thrown away on the
 * way: the version left over goes to Trash only after a second, separate answer.
 */
export function Compare({
  left,
  right,
  onMerge,
  onTrash,
  onClose,
}: {
  left: Side;
  right: Side;
  /** Save this text in the record that stays. */
  onMerge: (body: string) => void;
  /** The person confirmed that the other version may go to Trash. */
  onTrash: () => void;
  /** Finished, whether or not the other version was moved. */
  onClose: () => void;
}) {
  // Both texts stay as they were when the view opened. Saving the merged one changes a side.
  const [opened] = useState({ left, right });
  const rows = useMemo(() => compare(opened.left.body, opened.right.body), [opened]);
  const [choices, choose] = useState<Partial<Record<number, Choice>>>({});
  const [saved, save] = useState(false);
  const question = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (saved) question.current?.focus();
  }, [saved]);

  const differing = rows.flatMap((row, i) => (row.same ? [] : [i]));
  const waiting = differing.filter((i) => !choices[i]).length;
  const all = (choice: Choice) => choose(Object.fromEntries(differing.map((i) => [i, choice])));
  const body = merge(rows, choices);

  if (saved)
    return (
      <section className="stack" aria-label="The other version">
        <h3 ref={question} tabIndex={-1}>
          Your text is saved. Move the other version to Trash?
        </h3>
        <p className="quiet">It can be brought back from Trash for 30 days.</p>
        <div className="sheet-actions">
          <Action
            tone="danger"
            onClick={() => {
              onTrash();
              onClose();
            }}
          >
            Move to Trash
          </Action>
          <Action onClick={onClose}>Keep it</Action>
        </div>
      </section>
    );
  return (
    <section className="stack" aria-label="Compare two versions">
      {differing.length > 0 ? (
        <>
          <p>Both versions are safe. Choose what to keep at each difference.</p>
          <div className="line">
            <Action onClick={() => all('left')}>Keep all: {opened.left.name}</Action>
            <Action onClick={() => all('right')}>Keep all: {opened.right.name}</Action>
          </div>
        </>
      ) : (
        <p>Both versions say the same.</p>
      )}
      <Differences
        rows={rows}
        left={opened.left.name}
        right={opened.right.name}
        under={(i, side, empty) => {
          const row = rows[i];
          const two = row && !row.same && row.left.length > 0 && row.right.length > 0;
          const choice = choices[i];
          const on = choice === side || choice === 'both';
          return (
            <Action
              tone="tonal"
              aria-pressed={on}
              aria-label={`${empty ? 'Leave it out' : 'Keep this'}: ${opened[side].name}`}
              onClick={() => {
                const other = side === 'left' ? 'right' : 'left';
                // Pressed on both sides, both stay, one after the other.
                const next = on ? (choice === 'both' ? other : undefined) : side;
                choose({ ...choices, [i]: !on && two && choice ? 'both' : next });
              }}
            >
              {empty ? 'Leave it out' : 'Keep this'}
            </Action>
          );
        }}
      />
      <details className="disclosure">
        <summary>Read the text as it will be</summary>
        <Prose body={body} />
      </details>
      <p className="quiet" role="status">
        {waiting > 0
          ? `${waiting === 1 ? 'One difference is' : `${waiting} differences are`} still open.`
          : 'Everything is decided.'}
      </p>
      <div className="sheet-actions">
        <Action
          tone="primary"
          disabled={waiting > 0}
          onClick={() => {
            onMerge(body);
            save(true);
          }}
        >
          Save this text
        </Action>
        <Action onClick={onClose}>Decide later</Action>
      </div>
    </section>
  );
}
