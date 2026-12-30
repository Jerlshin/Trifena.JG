import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { m } from 'motion/react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { motion } from './tokens';

export function Sheet({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const start = useRef(0);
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
          style={viewport}
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) close();
          }}
        >
          <m.div
            className="surface-float sheet stack"
            initial={{ y: 28, opacity: 0.92 }}
            animate={{ y: offset, opacity: 1 }}
            transition={motion.sheet}
          >
            <button
              type="button"
              className="grip"
              aria-label="Dismiss sheet"
              onClick={close}
              onPointerDown={(e) => {
                start.current = e.clientY;
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId))
                  set(Math.max(0, e.clientY - start.current));
              }}
              onPointerUp={() => {
                if (offset > motion.dismissDistance) close();
                set(0);
              }}
              onPointerCancel={() => set(0)}
            />
            <div className="line sheet-heading">
              <Dialog.Title className="grow text-2xl">{title}</Dialog.Title>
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
  return (
    <div className="line tabs">
      {values.map((tab) => (
        <button key={tab} type="button" aria-pressed={tab === value} onClick={() => set(tab)}>
          {tab === value && <span className="ink" aria-hidden="true" />}
          <span className="relative">{tab}</span>
        </button>
      ))}
    </div>
  );
}

export function Meter({ value, max, label }: { value: number; max: number; label: string }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, Math.round((value / max) * 100))) : 0;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.min(value, max)}
      className="h-1.5 w-full overflow-hidden rounded-full"
      style={{ backgroundColor: 'var(--bg-surface-subtle)' }}
    >
      <div
        className="h-full rounded-full transition-[width]"
        style={{ width: `${pct}%`, backgroundColor: 'var(--accent)' }}
      />
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="empty">
      <svg
        aria-hidden="true"
        width="76"
        height="50"
        viewBox="0 0 76 50"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
      >
        <path d="M1 32L19 22L33 32L54 16L75 32M18 42C26 37 48 39 52 35S15 32 30 29M7 36L12 36M56 41L67 41" />
        <circle cx="34" cy="14" r="8" fill="var(--sun)" stroke="none" />
      </svg>
      {children}
    </div>
  );
}
