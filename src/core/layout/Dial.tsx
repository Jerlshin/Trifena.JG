import {
  BookOpen,
  CalendarDays,
  ChartLine,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Compass,
  Feather,
  Flame,
  Focus,
  Hourglass,
  Leaf,
  type LucideIcon,
  NotebookPen,
  Palette,
  Plus,
  Repeat2,
  Search,
  Sparkles,
  Wallet,
  X,
} from 'lucide-react';
import { type PointerEvent, useEffect, useRef, useState } from 'react';
import type { Verb } from './instruments';

const symbols = new Map<string, LucideIcon>([
  ['Sanctuary', Focus],
  ['Almanac', BookOpen],
  ['Art studio', Palette],
  ['Capture', Plus],
  ['Log habit', CircleCheck],
  ['Grace', Leaf],
  ['Routine', Repeat2],
  ['New habit', Flame],
  ['New note', Feather],
  ['Scratchpad', NotebookPen],
  ['Time capsule', Hourglass],
  ['Find note', Search],
  ['Quick expense', Wallet],
  ['Graphs', ChartLine],
  ['Activity', ChartLine],
  ['Keep verse', BookOpen],
  ['Prayer', Sparkles],
  ['Reading plan', CalendarDays],
]);
const slots = 3;
const angle = Math.PI / (2 * slots);
const position = (a: number, r: number, left: boolean) => {
  const x = Math.cos(a) * r;
  return { left: `${left ? x : 100 - x}%`, top: `${100 - Math.sin(a) * r}%` };
};
/** The clip is also the hit area. The targets reach from the hub out to the rim. */
export function sector(i: number, left: boolean) {
  const points = [];
  for (const r of [99, 30]) {
    for (let j = 0; j <= 16; j++) {
      const a = (i + (r === 99 ? j : 16 - j) / 16) * angle;
      const p = position(a, r, left);
      points.push(`${p.left} ${p.top}`);
    }
  }
  return `polygon(${points.join(',')})`;
}

export function Dial({
  left,
  low,
  verbs,
  search,
  expanded,
  setExpanded,
}: {
  left: boolean;
  /** The dock stepped back, and the dial with it. */
  low: boolean;
  verbs: () => Verb[];
  search: () => void;
  expanded: boolean;
  setExpanded: (open: boolean) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const hub = useRef<HTMLButtonElement>(null);
  const arc = useRef<HTMLFieldSetElement>(null);
  const gesture = useRef<
    { x: number; y: number; timer: number; held: boolean; trace?: number } | undefined
  >(undefined);
  /** A short press that has yet to become a click. */
  const tapped = useRef(false);
  const [start, turn] = useState(0);
  const byPointer = useRef(false);
  useEffect(() => {
    if (expanded && !byPointer.current)
      arc.current?.querySelector('button')?.focus({ preventScroll: true });
    if (!expanded) {
      byPointer.current = false;
      turn(0);
    }
  }, [expanded]);
  const [hover, aim] = useState(-1);
  // A mouse or the keyboard brings the second button out again. A finger brings the dock.
  const [near, approach] = useState(false);
  const back = low && !near && !expanded;
  const items = expanded ? verbs() : [];
  const more = items.length > slots;
  const visible = items.slice(0, slots).map((_, i) => items[(start + i) % items.length] as Verb);
  const rotate = (by: number) => turn((n) => (n + by + items.length) % items.length);
  const stop = () => {
    window.clearTimeout(gesture.current?.timer);
    gesture.current = undefined;
    aim(-1);
  };
  function open(key = false) {
    byPointer.current = !key;
    turn(0);
    setExpanded(true);
    if (key) hub.current?.focus({ preventScroll: true });
  }
  function close(restore = true) {
    stop();
    setExpanded(false);
    if (restore) hub.current?.focus({ preventScroll: true });
  }
  function execute(v: Verb) {
    close();
    v[1]();
  }
  useEffect(() => {
    const outside = (e: Event) => {
      if (!root.current?.contains(e.target as Node)) close(false);
    };
    const keys = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && expanded) {
        e.preventDefault();
        close();
      }
      if (
        e.altKey &&
        (e.key.toLowerCase() === 'v' || e.code === 'KeyV') &&
        !Array.from(document.querySelectorAll('[role=dialog]')).some(
          (d) => d.getClientRects().length,
        ) &&
        !root.current?.inert
      ) {
        e.preventDefault();
        if (expanded) close();
        else open(true);
      }
    };
    window.addEventListener('keydown', keys);
    if (expanded) {
      window.addEventListener('pointerdown', outside, true);
      window.addEventListener('focusin', outside);
    }
    return () => {
      window.removeEventListener('keydown', keys);
      window.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('focusin', outside);
    };
  }, [expanded]);
  useEffect(() => () => window.clearTimeout(gesture.current?.timer), []);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const enter = (e: globalThis.PointerEvent) => e.pointerType === 'mouse' && approach(true);
    const leave = (e: globalThis.PointerEvent) =>
      e.pointerType === 'mouse' && !el.contains(document.activeElement) && approach(false);
    const focus = (e: FocusEvent) =>
      e.target instanceof Element && e.target.matches(':focus-visible') && approach(true);
    const blur = (e: FocusEvent) => !el.contains(e.relatedTarget as Node | null) && approach(false);
    el.addEventListener('pointerenter', enter);
    el.addEventListener('pointerleave', leave);
    el.addEventListener('focusin', focus);
    el.addEventListener('focusout', blur);
    return () => {
      el.removeEventListener('pointerenter', enter);
      el.removeEventListener('pointerleave', leave);
      el.removeEventListener('focusin', focus);
      el.removeEventListener('focusout', blur);
    };
  }, []);
  useEffect(() => {
    const dial = root.current;
    if (!dial || !more) return;
    let last = -Infinity;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.timeStamp - last < 120 || !e.deltaY) return;
      last = e.timeStamp;
      rotate(Math.sign(e.deltaY));
    };
    dial.addEventListener('wheel', wheel, { passive: false });
    return () => dial.removeEventListener('wheel', wheel);
  }, [more, items.length]);
  function hit(e: PointerEvent) {
    const b = hub.current?.getBoundingClientRect();
    if (!b) return -1;
    const x = (e.clientX - b.left - b.width / 2) * (left ? 1 : -1),
      y = b.top + b.height / 2 - e.clientY;
    const distance = Math.hypot(x, y);
    const radius = arc.current?.clientWidth ?? 260;
    return x >= 0 && y >= 0 && distance > radius * 0.29 && distance < radius * 1.2
      ? Math.min(slots - 1, Math.floor(Math.atan2(y, x) / angle))
      : -1;
  }
  return (
    <div className="dial" ref={root} data-open={expanded} data-back={back}>
      {expanded && (
        <fieldset
          className="lens"
          aria-label="Room actions"
          ref={arc}
          onKeyDown={(e) => {
            const direction = ['ArrowRight', 'ArrowDown'].includes(e.key)
              ? 1
              : ['ArrowLeft', 'ArrowUp'].includes(e.key)
                ? -1
                : 0;
            if (!direction) return;
            e.preventDefault();
            const buttons = Array.from(
              arc.current?.querySelectorAll<HTMLButtonElement>('.sector') ?? [],
            );
            const next = buttons.indexOf(document.activeElement as HTMLButtonElement) + direction;
            if (more && (next === buttons.length || next < 0)) rotate(direction);
            else buttons[(next + buttons.length) % buttons.length]?.focus();
          }}
        >
          {visible.map(([label, run], i) => {
            const Icon = symbols.get(label) ?? (label.startsWith('New ') ? Plus : Compass);
            return (
              <button
                type="button"
                className="sector"
                key={i}
                aria-label={label}
                style={{ clipPath: sector(i, left) }}
                data-aim={hover === i}
                onPointerDown={(e) => {
                  if (!more) return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  gesture.current = { x: e.clientX, y: e.clientY, held: false, timer: 0, trace: i };
                }}
                onPointerMove={(e) => {
                  const g = gesture.current;
                  if (g?.trace === undefined || !e.currentTarget.hasPointerCapture(e.pointerId))
                    return;
                  const next = hit(e);
                  if (next < 0 || next === g.trace) return;
                  rotate(next - g.trace);
                  g.trace = next;
                  g.held = true;
                }}
                onPointerCancel={stop}
                onClick={(e) => {
                  const traced = gesture.current?.held;
                  stop();
                  if (!traced || !e.detail) execute([label, run]);
                }}
              >
                <span key={label} style={position((i + 0.5) * angle, 68, left)}>
                  <Icon size={20} />
                  {label}
                </span>
              </button>
            );
          })}
          {more && (
            <div className="detents">
              <button type="button" aria-label="Previous action" onClick={() => rotate(-1)}>
                <ChevronLeft />
              </button>
              <span aria-live="polite">
                {(start % items.length) + 1} / {items.length}
                <span className="sr-only"> · {visible.map((v) => v[0]).join(', ')}</span>
              </span>
              <button type="button" aria-label="Next action" onClick={() => rotate(1)}>
                <ChevronRight />
              </button>
            </div>
          )}
        </fieldset>
      )}
      <button
        type="button"
        className="orb"
        ref={hub}
        aria-label={expanded ? 'Close room actions' : 'Search or capture ⌘ K'}
        aria-expanded={expanded}
        aria-keyshortcuts="Alt+V Control+K Meta+K"
        aria-description="Hold, swipe out or press Alt V for room actions. Use the arrows to turn the lens."
        title="Search or capture · Hold for room actions (Alt V)"
        onContextMenu={(e) => {
          e.preventDefault();
          if (!gesture.current) open(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            open(true);
          }
        }}
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0) return;
          tapped.current = false;
          e.currentTarget.setPointerCapture(e.pointerId);
          const timer = window.setTimeout(() => {
            if (gesture.current) {
              gesture.current.held = true;
              open();
            }
          }, 330);
          gesture.current = { x: e.clientX, y: e.clientY, timer, held: false };
        }}
        onPointerMove={(e) => {
          const g = gesture.current;
          if (!g || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
          if (!g.held && Math.hypot(e.clientX - g.x, e.clientY - g.y) > 14) {
            window.clearTimeout(g.timer);
            g.held = true;
            open();
          }
          if (g.held) aim(hit(e));
        }}
        onPointerUp={(e) => {
          const g = gesture.current;
          if (!g) return;
          const item = visible[hit(e)];
          stop();
          if (g.held) {
            if (item) execute(item);
            return;
          }
          // Opening already now would let the click that follows land on the search window, which
          // takes the cursor out of its line. Safari would not show the keyboard either.
          tapped.current = true;
        }}
        onPointerCancel={stop}
        onClick={(e) => {
          if (e.detail && !tapped.current) return;
          tapped.current = false;
          if (expanded) close();
          else search();
        }}
      >
        {expanded ? <X /> : <Search />}
      </button>
      {!expanded && (
        <button
          type="button"
          className="petal"
          aria-label="Room actions"
          title="Room actions · Alt V"
          inert={back}
          onClick={() => open(true)}
        >
          <Compass size={18} />
        </button>
      )}
    </div>
  );
}
