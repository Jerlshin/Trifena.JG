import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { m } from 'motion/react';
import { type CSSProperties, type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { motion } from './tokens';
import { useMedia } from './useMedia';

interface Box {
  top: number;
  bottom: number;
  left: number;
  width: number;
}
const gap = 10;
const edge = 16;
/** How far the corner of the pane reaches out past the middle of what it belongs to. */
const reach = 30;
/** Below what it explains. Above it where there is more room, and never over the edge. */
export function place(
  at: Box,
  pane: { width: number; height: number },
  view: { width: number; height: number },
) {
  const under = view.height - at.bottom - gap - edge;
  const over = at.top - gap - edge;
  const above = pane.height > under && over > under;
  const middle = at.left + at.width / 2;
  const left = Math.max(edge, Math.min(middle - reach, view.width - pane.width - edge));
  return {
    above,
    left,
    most: Math.max(0, above ? over : under),
    top: above ? undefined : at.bottom + gap,
    bottom: above ? view.height - at.top + gap : undefined,
    /** Where it seems to grow from. */
    from: middle - left,
  };
}

/**
 * A pane of glass next to the thing it speaks about, where a screen has room for both. The page
 * behind stays in use: a press elsewhere puts it away and still does what it was meant to do.
 */
export function Beside({
  anchor,
  title,
  close,
  children,
}: {
  anchor: HTMLElement;
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const reduced = useMedia('(prefers-reduced-motion: reduce)');
  const pane = useRef<HTMLDivElement>(null);
  const shut = useRef(close);
  shut.current = close;
  const [spot, put] = useState<ReturnType<typeof place>>();
  useLayoutEffect(() => {
    let frame = 0;
    const settle = () => {
      const el = pane.current;
      if (!el) return;
      const at = anchor.getBoundingClientRect();
      // What it speaks about has left the screen, so there is nothing to stand beside.
      if (!anchor.isConnected || at.bottom < 0 || at.top > window.innerHeight) {
        shut.current();
        return;
      }
      put(
        place(
          at,
          { width: el.offsetWidth, height: el.scrollHeight },
          { width: document.documentElement.clientWidth, height: window.innerHeight },
        ),
      );
    };
    const follow = (e?: Event) => {
      if (e?.target instanceof Node && pane.current?.contains(e.target)) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(settle);
    };
    settle();
    const size =
      typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(() => follow());
    if (pane.current) size?.observe(pane.current);
    window.addEventListener('scroll', follow, { passive: true, capture: true });
    window.addEventListener('resize', follow);
    return () => {
      cancelAnimationFrame(frame);
      size?.disconnect();
      window.removeEventListener('scroll', follow, { capture: true });
      window.removeEventListener('resize', follow);
    };
  }, [anchor]);
  const style: CSSProperties = spot
    ? { left: spot.left, top: spot.top, bottom: spot.bottom, maxHeight: spot.most }
    : { visibility: 'hidden' };
  return (
    <Dialog.Root
      open
      modal={false}
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <Dialog.Portal>
        <Dialog.Content
          asChild
          aria-describedby={undefined}
          onOpenAutoFocus={(e) => {
            // The words come first. The way out is one step further.
            e.preventDefault();
            pane.current?.focus({ preventScroll: true });
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            const held = document.activeElement;
            if ((!held || held === document.body) && anchor.isConnected)
              anchor.focus({ preventScroll: true });
          }}
          onInteractOutside={(e) => {
            // The lantern itself puts its light out, and must not be undone by this.
            if (e.target instanceof Node && anchor.contains(e.target)) e.preventDefault();
          }}
        >
          <m.div
            ref={pane}
            className="surface-float beside stack"
            style={{ ...style, originX: `${spot?.from ?? 0}px`, originY: spot?.above ? 1 : 0 }}
            initial={reduced ? false : { scale: 0.94, y: 6 }}
            animate={{ scale: 1, y: 0 }}
            transition={motion.sheet}
          >
            <div className="line beside-head">
              <Dialog.Title className="grow">{title}</Dialog.Title>
              <Dialog.Close className="action ghost" aria-label={`Close ${title.toLowerCase()}`}>
                <X size={18} />
              </Dialog.Close>
            </div>
            {children}
          </m.div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
