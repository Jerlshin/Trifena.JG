import {
  type FocusEvent,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { type Kind, roam, type Tone } from './geometry';

/**
 * What every chart form shares: a sentence with the finding, a key, honest words when there is too
 * little to draw, the same figures as a table, and one way to move through marks with the keyboard.
 */
export interface Told {
  /** Names the figure for assistive technology, the table and the inspector. */
  label: string;
  /** The finding as a sentence, above the drawing. */
  finding?: string;
  /** Too little data: these words stand in the place of the drawing, at the same height. */
  need?: string;
  /** The same figures as a table, folded away. On unless turned off. */
  table?: boolean;
}
export const color = (tone: Tone) =>
  tone === 'water' ? 'var(--water)' : (`var(--series-${tone})` as const);
/** "Time outdoors" → "time outdoors", while "TV evenings" stays. */
export const lower = (text: string) =>
  /^\p{Lu}\p{Lu}/u.test(text) ? text : text.charAt(0).toLowerCase() + text.slice(1);
/** For drawn labels only. The full words are always in the inspector and the table. */
export const cut = (text: string, most: number) =>
  text.length > most ? `${text.slice(0, Math.max(1, most - 1)).trimEnd()}…` : text;

/** An id that is safe inside `url(#…)`. */
export const useMarkId = () => `m${useId().replace(/\W/g, '')}`;

/** The width before the first paint, then whenever it changes. */
export function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, set] = useState(320);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const measure = (px: number) => px && set(Math.max(200, Math.round(px)));
    measure(node.clientWidth);
    if (typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(([entry]) => {
      if (entry) measure(entry.contentRect.width);
    });
    watch.observe(node);
    return () => watch.disconnect();
  }, []);
  return { ref, width };
}
/**
 * One tab stop for many marks. Arrows, Home and End move between them, and the focused one is the
 * one that is read out. `touched` stays false until someone points at the chart.
 */
export function useRove(count: number, across = 1, start = 0) {
  const box = useRef<HTMLDivElement>(null);
  const [chosen, set] = useState(start);
  const [touched, touch] = useState(false);
  const at = Math.max(0, Math.min(count - 1, chosen));
  const pick = (index: number) => {
    touch(true);
    set(index);
  };
  const go = (index: number) => {
    pick(index);
    box.current?.querySelector<HTMLElement>(`[data-stop="${index}"]`)?.focus();
  };
  return {
    box,
    at,
    touched,
    pick,
    go,
    onKeyDown(e: KeyboardEvent) {
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const next = roam(e.key, at, count, across);
      if (next === undefined) return;
      e.preventDefault();
      go(next);
    },
    stop: (index: number) => ({
      'data-stop': index,
      tabIndex: index === at ? 0 : -1,
      onFocus: (e: FocusEvent) => {
        if (e.target === e.currentTarget) pick(index);
      },
      onPointerEnter: () => pick(index),
    }),
  };
}

/** The table is written when it is first opened, so a year of days costs nothing until then. */
export function Rows({
  label,
  head,
  rows,
}: {
  label: string;
  head: string[];
  rows: () => ReactNode[][];
}) {
  const [open, set] = useState(false);
  return (
    <details className="quiet" onToggle={(e) => set(e.currentTarget.open)}>
      <summary>
        <span>
          Show as a table<span className="sr-only">: {label}</span>
        </span>
      </summary>
      {open && <Cells label={label} head={head} rows={rows()} />}
    </details>
  );
}
function Cells({ label, head, rows }: { label: string; head: string[]; rows: ReactNode[][] }) {
  // Names people typed may be the same twice, so places are the keys.
  const heads = head.map((name, k) => ({ key: `head ${k}`, name }));
  const numbered = rows.map((cells, i) => ({
    key: `row ${i}`,
    cells: cells.map((cell, k) => ({ key: `cell ${k}`, cell })),
  }));
  return (
    // A long table scrolls inside its own box, so the box has to be reachable by keyboard.
    // biome-ignore lint/a11y/noNoninteractiveTabindex: scrollable region
    <section className="table-scroll" aria-label={label} tabIndex={0}>
      <table>
        <thead>
          <tr>
            {heads.map(({ key, name }) => (
              <th scope="col" key={key}>
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody dir="auto">
          {numbered.map(({ key, cells: [lead, ...rest] }) => (
            <tr key={key}>
              <th scope="row">{lead?.cell}</th>
              {rest.map((c) => (
                <td key={c.key}>{c.cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

const shapes = {
  1: 'M-4 0a4 4 0 1 0 8 0a4 4 0 1 0 -8 0Z',
  2: 'M-3.6 -3.6H3.6V3.6H-3.6Z',
  3: 'M0 -4.8L4.6 3.6H-4.6Z',
  4: 'M0 -5L5 0L0 5L-5 0Z',
};
/** Each series has its own shape beside its own colour. A ring of paper keeps it off the line. */
export function Mark({ tone, x, y, hollow }: { tone: Tone; x: number; y: number; hollow?: true }) {
  return (
    <path
      d={shapes[tone === 'water' ? 1 : tone]}
      transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}
      fill={hollow ? 'var(--bg-surface)' : color(tone)}
      stroke={hollow ? color(tone) : 'var(--bg-surface)'}
      strokeWidth={2}
      paintOrder="stroke"
    />
  );
}
/** A second way to tell fills apart. Give each chart its own `id` from `useMarkId`. */
export function Weave({ id, tone, ink }: { id: string; tone?: Tone; ink?: string }) {
  const stroke = ink ?? color(tone ?? 'water');
  const angle = { water: 45, 1: 45, 2: 45, 3: -45, 4: 0 }[tone ?? 'water'];
  return (
    <pattern
      id={id}
      width={5}
      height={5}
      patternUnits="userSpaceOnUse"
      patternTransform={`rotate(${angle})`}
    >
      <rect width={5} height={5} fill={stroke} opacity={0.16} />
      <path d="M1 0V5" stroke={stroke} strokeWidth={2} />
    </pattern>
  );
}
export type KeyLook =
  | 'line'
  | 'trace'
  | 'dash'
  | 'box'
  | 'weave'
  | 'rest'
  | 'band'
  | 'mark'
  | 'ring'
  | 'stone'
  | 'corner'
  | 'fold';
export interface KeyEntry {
  label: string;
  look: KeyLook;
  tone?: Tone;
}
function Swatch({ look, tone = 'water' }: { look: KeyLook; tone?: Tone }) {
  const ink = look === 'rest' ? 'var(--border-strong)' : color(tone);
  return (
    <svg className="key-mark" width={18} height={12} viewBox="0 0 18 12" aria-hidden="true">
      {(look === 'line' || look === 'trace') && (
        <path d="M1 6H17" stroke={color(tone)} strokeWidth={2} strokeLinecap="round" />
      )}
      {look === 'line' && <Mark tone={tone} x={9} y={6} />}
      {look === 'fold' && (
        <path d="M5 11L8 1M10 11L13 1" stroke="var(--border-strong)" strokeWidth={1.5} />
      )}
      {look === 'dash' && (
        <path d="M1 6H17" stroke="var(--text-secondary)" strokeWidth={1.5} strokeDasharray="5 3" />
      )}
      {look === 'box' && <rect x={3} width={12} height={12} rx={3} fill={color(tone)} />}
      {(look === 'weave' || look === 'rest') && (
        <>
          <rect x={3.5} y={0.5} width={11} height={11} rx={2.5} fill={ink} opacity={0.16} />
          <path
            d="M4 8L11 1M4.5 11.5L14 2M8.5 11.5L14 6"
            stroke={ink}
            strokeWidth={1.6}
            strokeLinecap="round"
          />
        </>
      )}
      {look === 'band' && (
        <>
          <rect x={1} y={1} width={16} height={10} fill={color(tone)} opacity={0.16} />
          <path d="M1 1H17M1 11H17" stroke={color(tone)} opacity={0.6} />
        </>
      )}
      {look === 'mark' && (
        <path d="M9 1L13 5L9 9L5 5Z" fill="var(--text-secondary)" transform="translate(0 1)" />
      )}
      {look === 'ring' && (
        <circle cx={9} cy={6} r={4} fill="none" stroke={color(tone)} strokeWidth={2} />
      )}
      {look === 'corner' && (
        <>
          <rect x={3} width={12} height={12} rx={3} fill="var(--border-subtle)" />
          <path d="M9 0H15V6Z" fill="var(--text-primary)" />
        </>
      )}
      {look === 'stone' && (
        <circle cx={9} cy={6} r={5} fill={color(tone)} stroke="var(--bg-surface)" />
      )}
    </svg>
  );
}
export function Legend({ entries }: { entries: KeyEntry[] }) {
  if (!entries.length) return null;
  return (
    <div className="line quiet">
      {entries
        .map((e, i) => ({ ...e, key: `${i} ${e.label}` }))
        .map((e) => (
          <span className="legend" key={e.key}>
            <Swatch look={e.look} tone={e.tone} />
            <span dir="auto">{e.label}</span>
          </span>
        ))}
    </div>
  );
}

const drawn = new Set<string>();
/** A chart draws itself once per visit. Coming back finds it as it was left. */
function useFirst(name: string) {
  const [first] = useState(() => !drawn.has(name));
  useEffect(() => void drawn.add(name), [name]);
  return first;
}
export function Figure({
  label,
  finding,
  need,
  height = 120,
  form,
  legend = [],
  children,
  after,
}: Told & {
  /** Which form this is, for its stylesheet. */
  form?: string;
  /** Room the drawing takes, kept free when words stand in for it. */
  height?: number;
  legend?: KeyEntry[];
  children: ReactNode;
  after?: ReactNode;
}) {
  const first = useFirst(`${form} ${label}`);
  return (
    <figure className="figure" aria-label={label} data-form={form} data-first={first}>
      {finding && (
        <p className="finding" dir="auto">
          {finding}
        </p>
      )}
      {need ? (
        <p className="too-few" style={{ minHeight: height }}>
          <span dir="auto">{need}</span>
        </p>
      ) : (
        <>
          <Legend entries={legend} />
          {children}
          {after}
        </>
      )}
    </figure>
  );
}
/**
 * The chosen mark in words, on lines that are always there, so nothing moves. `open` keeps room for
 * the button that comes with a choice.
 */
export function Readout({ children, open }: { children: ReactNode; open?: ReactNode }) {
  return (
    <div className="readout quiet" data-open={open !== undefined}>
      <span dir="auto">{children}</span>
      {open}
    </div>
  );
}
const kindLook = (kind: Kind | undefined): KeyLook =>
  kind === 'hatched' ? 'weave' : kind === 'outline' ? 'ring' : 'box';
/** The key for bars and blocks, once their kinds have names. */
export const kindKeys = (kinds: Partial<Record<Kind, string>> = {}): KeyEntry[] =>
  (['solid', 'outline', 'hatched'] as const).flatMap((kind) => {
    const name = kinds[kind];
    return name ? [{ label: name, look: kindLook(kind) }] : [];
  });
