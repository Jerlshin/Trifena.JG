import { type ReactNode, useLayoutEffect, useRef } from 'react';
import { useMedia } from './useMedia';

/** Pack the next widget at its natural height without changing reading or drag order.
 * CSS alone lays out phones. ResizeObserver runs before paint, also after chunk and font loads.
 */
export function Flow({ children, order }: { children: ReactNode; order: string }) {
  const columns = useMedia('(min-width: 768px)');
  const grid = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const root = grid.current;
    if (!root || !columns || !order || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const step = Number.parseFloat(getComputedStyle(root).getPropertyValue('--grid-step'));
      const gap = Number.parseFloat(getComputedStyle(entries[0]?.target ?? root).marginBottom);
      for (const entry of entries) {
        const tile = entry.target;
        const height = entry.borderBoxSize[0]?.blockSize;
        if (tile instanceof HTMLElement && height)
          tile.style.gridRowEnd = `span ${Math.ceil((height + gap) / step)}`;
      }
      root.dataset.packed = 'true';
    });
    for (const tile of root.querySelectorAll(':scope > .tile'))
      observer.observe(tile, { box: 'border-box' });
    return () => {
      observer.disconnect();
      delete root.dataset.packed;
      for (const tile of root.querySelectorAll<HTMLElement>(':scope > .tile'))
        tile.style.gridRowEnd = '';
    };
  }, [order, columns]);
  return (
    <section ref={grid} className="tiles" aria-label="Dashboard widgets">
      {children}
    </section>
  );
}
