import * as Dialog from '@radix-ui/react-dialog';
import { ArrowDownToLine, X } from 'lucide-react';
import { m } from 'motion/react';
import { createContext, type ReactNode, useContext, useEffect, useRef, useState } from 'react';
import { Print } from './Print';
import { motion } from './tokens';
import { useMedia } from './useMedia';

export const Stow = createContext<(() => void) | undefined>(undefined);
export function Sheet({
  stowable = false,
  almanac = false,
  title,
  close,
  children,
}: {
  stowable?: boolean;
  almanac?: boolean;
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const stow = useContext(Stow);
  const reduced = useMedia('(prefers-reduced-motion: reduce)');
  const opener = useRef<Element | null>(null);
  const start = useRef(0);
  const dragged = useRef(false);
  const [offset, set] = useState(0);
  const [viewport, resize] = useState({ height: window.innerHeight, top: 0 });
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => resize({ height: vv.height, top: vv.offsetTop });
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, []);
  return (
    <Dialog.Root
      open
      onOpenChange={(v) => {
        if (!v) close();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="veil" />
        <Dialog.Content
          aria-describedby={undefined}
          className="sheet-frame"
          data-almanac={almanac}
          style={viewport}
          onOpenAutoFocus={() => {
            opener.current = document.activeElement;
          }}
          onCloseAutoFocus={(e) => {
            // Controlled sheets have no Dialog.Trigger. Leave route changes and newer dialogs alone.
            e.preventDefault();
            const target = opener.current;
            if (
              document.activeElement === document.body &&
              target instanceof HTMLElement &&
              target.isConnected
            )
              target.focus({ preventScroll: true });
          }}
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) close();
          }}
        >
          <m.div
            className="surface-float sheet stack"
            initial={
              reduced
                ? false
                : almanac
                  ? { scaleX: 0.55, scaleY: 0.2, y: 42, opacity: 0.1 }
                  : { y: 28, opacity: 0.92 }
            }
            animate={{ y: offset, opacity: 1, scaleX: 1, scaleY: 1 }}
            transition={motion.sheet}
          >
            <button
              type="button"
              className="grip"
              aria-label="Dismiss sheet"
              onClick={(e) => {
                if (!dragged.current || e.detail === 0) close();
              }}
              onPointerDown={(e) => {
                dragged.current = false;
                start.current = e.clientY;
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => {
                if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                const distance = e.clientY - start.current;
                if (Math.abs(distance) > 5) dragged.current = true;
                if (!reduced) set(Math.max(0, distance));
              }}
              onPointerUp={(e) => {
                if (e.clientY - start.current > motion.dismissDistance) close();
                set(0);
              }}
              onPointerCancel={() => set(0)}
            />
            <div className="line sheet-heading">
              <Dialog.Title className="grow">{title}</Dialog.Title>
              {stowable && stow && (
                <button
                  type="button"
                  className="action ghost"
                  aria-label="Keep on Draft Shelf"
                  title="Keep on Draft Shelf"
                  onClick={stow}
                >
                  <ArrowDownToLine size={18} />
                </button>
              )}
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

/** Lightweight segmented tabs running purely on CSS + Workspace's domAnimation (zero domMax!). */
export function Tabs<T extends string>({
  values,
  value,
  set,
}: {
  values: readonly T[];
  value: T;
  set: (v: T) => void;
}) {
  const activeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const el = activeRef.current;
    const bar = el?.parentElement;
    if (!el || !bar || bar.scrollWidth <= bar.clientWidth) return;
    // Only the bar moves. Bringing the tab into view would scroll the page to a bar further down.
    const tab = el.getBoundingClientRect();
    const box = bar.getBoundingClientRect();
    const over = Math.max(0, tab.right - box.right) || Math.min(0, tab.left - box.left);
    if (over) bar.scrollLeft += over;
  }, [value]);
  return (
    <div className="line tabs">
      {values.map((tab) => (
        <button
          key={tab}
          ref={tab === value ? activeRef : undefined}
          type="button"
          aria-pressed={tab === value}
          onClick={() => set(tab)}
        >
          {tab === value && <span className="ink" aria-hidden="true" />}
          <span>{tab}</span>
        </button>
      ))}
    </div>
  );
}

export function Empty({
  children,
  motif,
}: {
  children: ReactNode;
  motif?: 'boat' | 'sprig' | 'quill' | 'hill';
}) {
  return (
    <div className="empty">
      <Print motif={motif} />
      {children}
    </div>
  );
}
