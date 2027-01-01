import { useLayoutEffect, useRef } from 'react';
import { useMedia } from './useMedia';

/** What drifts over Home: petals by day, small lights after dark. The stylesheet decides which. */
const drifting = Array.from({ length: 9 }, (_, i) => <i key={i} />);
/** Specks of light. Each is its own small layer: one sheet as large as the window would be drawn
 * again on every frame, in every room. */
const glowing = Array.from({ length: 5 }, (_, i) => <i key={i} />);

/**
 * The land continues below the horizon and the page ends on the near bank. What stands still comes
 * first and is painted once. What moves comes after it and never inside a mask as tall as the page.
 */
function Scroll() {
  return (
    <>
      <div className="lagoon" />
      <div className="near-bank" />
      <div className="shallows">
        <i className="ripple" />
        <i className="ripple" />
      </div>
      <div className="fogbanks">
        <i />
        <i />
        <i />
      </div>
      <svg className="flock" viewBox="0 0 120 40" fill="currentColor" aria-hidden="true">
        <path d="M8 20Q14 15 19 19Q25 14 31 18Q25 17 20 22Q14 18 8 20M42 9Q47 5 51 8Q56 4 62 8Q56 7 52 11Q47 8 42 9M52 28Q58 23 62 27Q68 22 74 27Q68 25 63 30Q57 26 52 28M83 17Q88 13 92 16Q97 12 102 16Q97 15 93 19Q88 16 83 17" />
      </svg>
      <div className="petals">{drifting}</div>
    </>
  );
}

/**
 * The art never owns an event target. One sample per frame moves two painted layers. `quiet` leaves
 * out what follows a pointer, `still` also what moves by itself.
 */
export function Landscape({
  quiet = false,
  still = quiet,
  warmth = 0,
  scroll = false,
}: {
  quiet?: boolean;
  still?: boolean;
  warmth?: number;
  /** The whole length of the page is painted, not only the window. */
  scroll?: boolean;
}) {
  const plane = useRef<HTMLDivElement>(null);
  const glow = useRef<HTMLDivElement>(null);
  const reduced = useMedia('(prefers-reduced-motion: reduce)');
  useLayoutEffect(() => {
    const sky = plane.current,
      light = glow.current;
    if (!sky || !light || reduced || quiet) return;
    let frame = 0,
      x = 0,
      y = 0;
    // Only the mark inside a primary control follows the pointer. Its hit target stays put.
    let target: Element | null = null;
    let mark: SVGElement | null = null;
    let bounds: DOMRect | undefined;
    function approach(next: Element | null) {
      if (next === target) return;
      if (mark) mark.style.transform = '';
      target = next;
      mark = target?.querySelector('svg') ?? null;
      bounds = target?.getBoundingClientRect();
    }
    function move(event: PointerEvent) {
      if (event.pointerType === 'touch' && event.type === 'pointermove') return;
      x = event.clientX;
      y = event.clientY;
      approach(
        event.pointerType === 'mouse' && event.target instanceof Element
          ? event.target.closest('.orb, .opening .primary, .dock .destination')
          : null,
      );
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (!sky || !light) return;
        sky.style.transform = `translate3d(${(0.5 - x / innerWidth) * 12}px,${(0.5 - y / innerHeight) * 8}px,0)`;
        light.style.transform = `translate3d(${x}px,${y}px,0)`;
        light.style.opacity = '1';
        if (mark && bounds) {
          const dx = (x - bounds.left) / bounds.width - 0.5;
          const dy = (y - bounds.top) / bounds.height - 0.5;
          mark.style.transform = `translate3d(${dx * 6}px,${dy * 6}px,0)`;
        }
      });
    }
    function rest() {
      approach(null);
      cancelAnimationFrame(frame);
      frame = 0;
      if (!sky || !light) return;
      sky.style.transform = '';
      light.style.opacity = '';
    }
    const lift = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') rest();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerdown', move);
    window.addEventListener('pointerup', lift);
    window.addEventListener('pointercancel', rest);
    window.addEventListener('blur', rest);
    document.documentElement.addEventListener('pointerleave', rest);
    return () => {
      rest();
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerdown', move);
      window.removeEventListener('pointerup', lift);
      window.removeEventListener('pointercancel', rest);
      window.removeEventListener('blur', rest);
      document.documentElement.removeEventListener('pointerleave', rest);
    };
  }, [reduced, quiet]);
  return (
    <div
      className="landscape"
      aria-hidden="true"
      data-still={still || reduced}
      data-scroll={scroll || undefined}
    >
      <div className="plane">
        <div ref={plane} className="woodcut" />
        <div className="day-glow" style={{ opacity: warmth }} />
      </div>
      <div className="midland" />
      {scroll && <Scroll />}
      {/* It follows a pointer, so without one it would only cost a layer. */}
      {!quiet && <div ref={glow} className="lamplight" />}
      <div className="pollen">{glowing}</div>
    </div>
  );
}
