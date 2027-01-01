import { useLayoutEffect, useRef, useState } from 'react';
import { type Motif, Print } from './Print';

const drawings = {
  letter: ['swans', 'blossom', 'lovebirds', 'lantern'],
  river: ['trees', 'swallows', 'lotus', 'hill'],
  coast: ['boat', 'swallows', 'wildflowers', 'dove'],
} as const satisfies Record<string, readonly Motif[]>;

type Opening = { left: number; top: number; width: number; height: number };

/** Only the unoccupied space below the shorter member of a grid row gets a drawing.
 * Work in layout coordinates so neither scrolling nor a transform can move the marks.
 * The overlay is outside the grid flow and cannot resize the things being observed. */
export function Ornaments({ order, world }: { order: string; world: keyof typeof drawings }) {
  const layer = useRef<HTMLDivElement>(null);
  const [openings, arrange] = useState<Opening[]>([]);
  useLayoutEffect(() => {
    const grid = layer.current?.parentElement;
    if (!grid || !order || typeof ResizeObserver === 'undefined') return;
    const tiles = Array.from(grid.querySelectorAll<HTMLElement>(':scope > .tile'));
    const observer = new ResizeObserver(() => {
      const boxes = tiles.map((tile) => ({
        left: tile.offsetLeft,
        top: tile.offsetTop,
        width: tile.offsetWidth,
        bottom: tile.offsetTop + tile.offsetHeight,
      }));
      const ends = new Map<number, number>();
      for (const { top, bottom } of boxes) ends.set(top, Math.max(ends.get(top) ?? 0, bottom));
      const gaps: Opening[] = [];
      for (const { left, top, width, bottom } of boxes) {
        const height = (ends.get(top) ?? bottom) - bottom;
        if (height >= 72) gaps.push({ left, top: bottom, width, height });
      }
      arrange(gaps);
    });
    for (const tile of tiles) observer.observe(tile, { box: 'border-box' });
    return () => observer.disconnect();
  }, [order]);
  const motifs = drawings[world];
  return (
    <div ref={layer} className="ornaments" aria-hidden="true">
      {openings.map((space, i) => (
        <span key={`${space.left}-${space.top}`} style={space}>
          <Print motif={motifs[i % motifs.length]} />
        </span>
      ))}
    </div>
  );
}
