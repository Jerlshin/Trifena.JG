import { type RefObject, useEffect, useReducer, useRef } from 'react';

/**
 * What the bars know. The dock stays by itself where it `stands`: on Home, and under a finger in
 * every room, because a finger has no edge to rest on. `calm` is the top of such a page.
 */
export interface Stance {
  /** The Horizon Bar is in view. */
  sky: boolean;
  /** The dock is open. Otherwise only its whisper is left. */
  dock: boolean;
  /** The page has reached the space reserved for the Horizon Bar. */
  underBar: boolean;
  /** A mouse rests where the dock lives. */
  near: boolean;
  /** Someone is writing in the page. */
  writing: boolean;
}
export type Stir =
  /** Another page, or the top of this one. */
  | { is: 'arrive'; stands: boolean }
  | { is: 'underBar' | 'down' }
  /** With a finger the dock answers at once, the way every other bar on a phone does. */
  | { is: 'up'; finger?: boolean }
  | { is: 'top'; stands: boolean }
  /** The page stood still for a moment after a scroll. */
  | { is: 'pause'; stands: boolean }
  /** A finger finished writing, and whatever it pressed to do so has had its click. */
  | { is: 'rest' }
  | { is: 'near' | 'far' | 'write' | 'sky' | 'call' }
  /** Writing ended, or the attention went elsewhere. */
  | { is: 'lift' | 'leave'; calm: boolean };

export const arrived = (stands: boolean): Stance => ({
  sky: true,
  dock: stands,
  underBar: false,
  near: false,
  writing: false,
});
export function stir(s: Stance, e: Stir): Stance {
  const next = move(s, e);
  // The same object when nothing changed, so a scroll does not draw the shell again.
  return next.sky === s.sky &&
    next.dock === s.dock &&
    next.underBar === s.underBar &&
    next.near === s.near &&
    next.writing === s.writing
    ? s
    : next;
}
function move(s: Stance, e: Stir): Stance {
  switch (e.is) {
    case 'arrive':
      return { ...arrived(e.stands), near: s.near };
    case 'underBar':
      return { ...s, underBar: true };
    case 'down':
      return { ...s, sky: false, dock: false };
    case 'up':
      return s.writing ? s : { ...s, sky: true, dock: s.dock || !!e.finger };
    case 'top':
      return s.writing
        ? { ...s, underBar: false }
        : { ...s, underBar: false, sky: true, dock: s.dock || e.stands };
    case 'pause':
      // Only after a move upwards. Reading on should not bring the dock back over the words.
      return s.writing || !s.sky || !e.stands ? s : { ...s, dock: true };
    case 'rest':
      return s.writing ? s : { ...s, sky: true, dock: true };
    case 'near':
      return { ...s, near: true };
    case 'far':
      return { ...s, near: false };
    case 'write':
      return { ...s, writing: true, sky: false, dock: false };
    case 'lift':
      return { ...s, writing: false, sky: s.sky || e.calm, dock: s.dock };
    case 'leave':
      return { ...s, dock: e.calm };
    case 'sky':
      return { ...s, sky: true };
    case 'call':
      return { ...s, dock: true };
  }
}

const edge = 90;
const still = 700;
/** Longer than a tap. A dock that came back sooner would catch the click meant for the page. */
const after = 400;
export const fields =
  'textarea,select,[contenteditable=true],input:not([type=checkbox],[type=radio],[type=range],[type=button],[type=submit],[type=file])';

/**
 * Listens to the page and says how much of the bars it wants to see. Only transforms and opacity
 * follow from this, never the layout, so a form does not move while someone writes in it.
 */
export function useChrome(home: boolean, finger: boolean, dock: RefObject<HTMLElement | null>) {
  const stands = home || finger;
  const [stance, turn] = useReducer(stir, stands, arrived);
  const at = useRef({ home, finger, stands });
  at.current = { home, finger, stands };
  useEffect(() => {
    let last = window.scrollY;
    let timer = 0;
    let near = false;
    let resting = 0;
    /** The last press began in the bars, and its click has yet to come. */
    let held = false;
    const calm = () => at.current.stands && window.scrollY < edge;
    const scroll = () => {
      const y = Math.max(0, window.scrollY);
      const by = y - last;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => turn({ is: 'pause', stands: at.current.stands }), still);
      if (y < 8) {
        last = y;
        turn({ is: 'top', stands: at.current.stands });
        return;
      }
      if (at.current.home && last < 8) turn({ is: 'underBar' });
      if (Math.abs(by) < 12) return;
      last = y;
      if (by > 0) {
        if (y > edge) turn({ is: 'down' });
      } else turn({ is: 'up', finger: at.current.finger });
    };
    const approach = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      if (e.clientY < 12) turn({ is: 'sky' });
      const box = dock.current?.getBoundingClientRect();
      if (!box) return;
      // Close to the whisper it opens. Once open it stays for as long as the pointer is around it.
      const room = near ? 28 : 6;
      const over =
        e.clientY > box.top - room && e.clientX > box.left - room && e.clientX < box.right + room;
      const low = dock.current?.dataset.low === 'true';
      const centre = (box.left + box.right) / 2;
      const next =
        low && !near
          ? e.clientY > window.innerHeight - 40 && Math.abs(e.clientX - centre) < 150
          : over;
      if (next === near) return;
      near = next;
      turn({ is: near ? 'near' : 'far' });
    };
    const out = (e: PointerEvent) => {
      if (e.relatedTarget || !near) return;
      near = false;
      turn({ is: 'far' });
    };
    const inPage = (node: EventTarget | null) =>
      node instanceof Element && !!node.closest('.room-pages') && node.matches(fields);
    // The dial came forward with the dock, so going from one to the other sends neither away.
    const inBars = (node: EventTarget | null) =>
      node instanceof Element && !!node.closest('.dock, .dial');
    const focus = (e: FocusEvent) => {
      // Native tabbing can stop at the viewport edge, behind an instrument. Respect the
      // page's scroll padding even if the browser considers the whole target visible.
      if (
        at.current.home &&
        e.target instanceof HTMLElement &&
        e.target.closest('.workspace') &&
        e.target.matches(':focus-visible')
      ) {
        e.target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
      if (inPage(e.target)) {
        window.clearTimeout(resting);
        turn({ is: 'write' });
      }
      // Only the keyboard calls the dock by focus. A finger that lands on the thread focuses it too,
      // and the thread would be gone before the click that follows could reach it.
      else if (
        e.target instanceof Element &&
        dock.current?.contains(e.target) &&
        e.target.matches(':focus-visible')
      )
        turn({ is: 'call' });
    };
    const blur = (e: FocusEvent) => {
      if (inPage(e.target) && !inPage(e.relatedTarget)) {
        turn({ is: 'lift', calm: window.scrollY < edge });
        if (!at.current.finger) return;
        window.clearTimeout(resting);
        resting = window.setTimeout(() => turn({ is: 'rest' }), after);
      }
      // Safari never focuses a button that is pressed. It takes the focus away from the last one
      // instead, between the press and its click. A dock that left now would not be there for it.
      else if (held && !e.relatedTarget) return;
      else if (inBars(e.target) && !inBars(e.relatedTarget)) turn({ is: 'leave', calm: calm() });
    };
    const press = (e: PointerEvent) => {
      held = inBars(e.target);
      // Under a finger the dock goes with the scroll. A tap on the page is not a reason to leave.
      if (!held && !at.current.finger) turn({ is: 'leave', calm: calm() });
    };
    const key = () => {
      held = false;
    };
    window.addEventListener('scroll', scroll, { passive: true });
    window.addEventListener('pointermove', approach, { passive: true });
    window.addEventListener('pointerdown', press, { passive: true });
    window.addEventListener('keydown', key, true);
    document.addEventListener('pointerout', out, { passive: true });
    document.addEventListener('focusin', focus);
    document.addEventListener('focusout', blur);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(resting);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('scroll', scroll);
      window.removeEventListener('pointermove', approach);
      window.removeEventListener('pointerdown', press);
      document.removeEventListener('pointerout', out);
      document.removeEventListener('focusin', focus);
      document.removeEventListener('focusout', blur);
    };
  }, [dock]);
  return [stance, turn] as const;
}
