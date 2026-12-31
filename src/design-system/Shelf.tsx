import { type ReactNode, useState } from 'react';
import { Figure, type KeyEntry, Rows, type Told, useRove } from './Figure';
import { Meter } from './Figures';
import { clamp, type Tone } from './geometry';
import { Tabs } from './Surface';
import { useMedia } from './useMedia';

export interface Spine {
  id: string;
  title: string;
  by?: string;
  /** Pages, minutes or chapters. Without one the spine is thin, and the words say so. */
  length?: number | null;
  /** Said in place of the length, for a work that is measured in something else than `unit`. */
  size?: string;
  /** Decides height and colour, for instance "Paperback". The key names each one once. */
  format: string;
  /** Part already read, filling the spine from the bottom. */
  done?: number;
  /** Shelves with a name, such as a year or a part of the canon. */
  group?: string;
  /** Said after the title, such as "finished 3 May". */
  words?: string;
}
const tones = [1, 2, 3, 4] as const satisfies Tone[];
const heights = [1, 0.88, 0.94, 0.8];
/**
 * Works as spines: thickness by length, height and colour by format, the title along the spine.
 * On phones it begins as `phone` says, and the other form is one tap away.
 */
export function Shelf({
  label,
  finding,
  need,
  table = true,
  spines,
  unit = 'pages',
  open,
  most = 60,
  phone = 'List',
}: Told & {
  spines: Spine[];
  unit?: string;
  open: (id: string) => void;
  /** Spines drawn. The list and the table always hold every one. */
  most?: number;
  phone?: 'Shelf' | 'List';
}) {
  const small = useMedia('(max-width: 767px)');
  const [form, choose] = useState<'Shelf' | 'List'>();
  const shown = form ?? (small ? phone : 'Shelf');
  const formats = [...new Set(spines.map((s) => s.format))];
  const style = (format: string) => Math.min(formats.indexOf(format), tones.length - 1);
  const standing = spines.slice(0, most);
  const rove = useRove(standing.length);
  const longest = Math.max(1, ...spines.map((s) => s.length ?? 0));
  const thick = (s: Spine) =>
    `${clamp(1.75 + ((s.length ?? 0) / longest) * 3.25, 1.75, 5).toFixed(2)}rem`;
  const long = (s: Spine) => {
    if (s.size) return s.size;
    if (!s.length) return `length not known`;
    return s.done === undefined ? `${s.length} ${unit}` : `${s.done} of ${s.length} ${unit}`;
  };
  const read = (s: Spine) => [s.title, s.by, s.format, long(s), s.words].filter(Boolean).join(', ');
  const legend: KeyEntry[] =
    formats.length > 1 && shown === 'Shelf'
      ? formats.slice(0, 4).map((format, i) => ({
          label: formats.length > 4 && i === 3 ? 'Other' : format,
          tone: tones[i],
          look: 'box',
        }))
      : [];
  const groups = [...new Set(spines.map((s) => s.group ?? ''))];
  const each = (draw: (s: Spine) => ReactNode, list: Spine[], className: string) =>
    groups.map((group) => {
      const inside = list.filter((s) => (s.group ?? '') === group);
      if (!inside.length) return null;
      return (
        <div key={group} className="stack tight">
          {group && (
            <p className="shelf-name" dir="auto">
              {group}
            </p>
          )}
          <ul className={className} aria-label={group || label}>
            {inside.map((s) => (
              <li key={s.id}>{draw(s)}</li>
            ))}
          </ul>
        </div>
      );
    });
  return (
    <Figure
      form="shelf"
      label={label}
      finding={finding}
      need={need ?? (spines.length ? undefined : 'An empty shelf, for now.')}
      height={208}
      legend={legend}
      after={
        table && (
          <Rows
            label={label}
            head={['Title', 'By', 'Format', 'Length']}
            rows={() => spines.map((s) => [s.title, s.by ?? '–', s.format, long(s)])}
          />
        )
      }
    >
      <Tabs values={['Shelf', 'List'] as const} value={shown} set={choose} />
      {shown === 'Shelf' ? (
        // biome-ignore lint/a11y/noStaticElementInteractions: arrow keys move between the buttons inside
        <div ref={rove.box} className="stack" onKeyDown={rove.onKeyDown}>
          {each(
            (s) => {
              const i = standing.indexOf(s);
              const { onPointerEnter: _, ...stop } = rove.stop(i);
              const tone = style(s.format);
              return (
                <button
                  type="button"
                  className="spine"
                  data-tone={tones[tone]}
                  aria-label={read(s)}
                  title={s.title}
                  style={{ width: thick(s), height: `${(heights[tone] ?? 1) * 100}%` }}
                  onClick={() => open(s.id)}
                  {...stop}
                >
                  {s.done !== undefined && !!s.length && (
                    <i style={{ height: `${clamp(s.done / s.length, 0, 1) * 100}%` }} />
                  )}
                  <span dir="auto">{s.title}</span>
                </button>
              );
            },
            standing,
            'shelf',
          )}
          {spines.length > most && <p className="quiet">{spines.length - most} more in the list</p>}
        </div>
      ) : (
        each(
          (s) => (
            <button type="button" className="shelf-row" onClick={() => open(s.id)}>
              <span className="shelf-title" dir="auto">
                {s.title}
              </span>
              <span className="quiet" dir="auto">
                {[s.by, s.format, long(s), s.words].filter(Boolean).join(' · ')}
              </span>
              {s.done !== undefined && !!s.length && (
                <Meter bare label={`${s.title} read`} ratio={s.done / s.length} />
              )}
            </button>
          ),
          spines,
          'shelf-list',
        )
      )}
    </Figure>
  );
}
