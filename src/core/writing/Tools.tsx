import type { LucideIcon } from 'lucide-react';
import { type ReactNode, useLayoutEffect, useRef, useState } from 'react';

export interface Tool {
  id: string;
  label: string;
  icon: LucideIcon;
  run: () => void;
  /** The letter that does the same together with ⌘ or Ctrl. */
  key?: string;
  /** Starts a new group. */
  apart?: boolean;
}
export const apple = /Mac|iP(?:hone|ad|od)/.test(navigator.platform);

/** One stop for the Tab key. The arrow keys move between the tools. */
export function Tools({ tools }: { tools: Tool[] }) {
  const [at, move] = useState(0);
  const bar = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={bar}
      role="toolbar"
      aria-label="Formatting"
      className="writing-bar"
      onKeyDown={(e) => {
        const next = {
          ArrowRight: (at + 1) % tools.length,
          ArrowLeft: (at - 1 + tools.length) % tools.length,
          Home: 0,
          End: tools.length - 1,
        }[e.key];
        if (next === undefined) return;
        e.preventDefault();
        bar.current?.querySelectorAll('button')[next]?.focus();
      }}
    >
      {tools.map(({ id, label, icon: Icon, run, key, apart }, i) => (
        <button
          key={id}
          type="button"
          className="action ghost"
          data-apart={apart}
          tabIndex={i === at ? 0 : -1}
          aria-label={label}
          aria-keyshortcuts={key && `${apple ? 'Meta' : 'Control'}+${key.toUpperCase()}`}
          title={key ? `${label} (${apple ? '⌘' : 'Ctrl '}${key.toUpperCase()})` : label}
          onFocus={() => move(i)}
          // The words stay selected and, on a tablet, the keyboard stays open.
          onMouseDown={(e) => e.preventDefault()}
          onClick={run}
        >
          <Icon size={18} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}

/** Keeps a bar at the bottom of what is really visible, which is the top edge of the keyboard. */
export function KeyboardBar({
  tools,
  placed,
  children,
}: {
  tools: Tool[];
  /** Told how much of the window the keyboard and this bar cover. Zero without a keyboard. */
  placed: (covered: number) => void;
  children?: ReactNode;
}) {
  const bar = useRef<HTMLDivElement>(null);
  const told = useRef(placed);
  told.current = placed;
  useLayoutEffect(() => {
    const el = bar.current;
    if (!el) return;
    const vv = window.visualViewport;
    let last = '';
    let frame = 0;
    const place = () => {
      const bottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
      const keyboard = window.innerHeight - bottom > 80;
      const box = el.getBoundingClientRect();
      // Inside a sheet or a page that is still arriving, "fixed" counts from there and not from the
      // window. So the start is worked out from where the bar is now.
      const start = box.top - (Number.parseFloat(getComputedStyle(el).top) || 0);
      const top = Math.round(bottom - box.height - start);
      // Without a keyboard on screen the dock is there. A sheet covers the dock.
      const docked = !keyboard && !el.closest('[role=dialog]');
      const next = docked ? `calc(${top}px - var(--safe-dock))` : `${top}px`;
      if (next !== last) el.style.top = next;
      last = next;
      el.dataset.keyboard = String(keyboard);
      return keyboard ? Math.round(window.innerHeight - bottom + box.height) : 0;
    };
    // Keyboards and pages slide in, and nothing says when they are done.
    const settle = () => {
      const until = performance.now() + 1000;
      cancelAnimationFrame(frame);
      const step = () => {
        place();
        if (performance.now() < until) frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
      told.current(place());
    };
    settle();
    const resized = new ResizeObserver(settle);
    resized.observe(el);
    vv?.addEventListener('resize', settle);
    vv?.addEventListener('scroll', place);
    window.addEventListener('scroll', place, true);
    return () => {
      cancelAnimationFrame(frame);
      resized.disconnect();
      vv?.removeEventListener('resize', settle);
      vv?.removeEventListener('scroll', place);
      window.removeEventListener('scroll', place, true);
    };
  }, []);
  return (
    <div ref={bar} className="writing-keys">
      {children}
      <fieldset aria-label="Formatting">
        {tools.map(({ id, label, icon: Icon, run }) => (
          <button
            key={id}
            type="button"
            className="action ghost"
            aria-label={label}
            onMouseDown={(e) => e.preventDefault()}
            onClick={run}
          >
            <Icon size={20} aria-hidden="true" />
          </button>
        ))}
      </fieldset>
    </div>
  );
}
