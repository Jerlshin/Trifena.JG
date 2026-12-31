import { useEffect, useRef } from 'react';

const field =
  'input:not([type="checkbox"], [type="range"]), textarea, select, [contenteditable="true"]';
/** One-letter shortcuts, only while no field and no sheet has the keyboard. */
export function useKeys(keys: Record<string, (() => void) | false | undefined>) {
  const latest = useRef(keys);
  latest.current = keys;
  useEffect(() => {
    let going = 0;
    const press = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      if ((e.target as HTMLElement | null)?.closest?.(field)) return;
      if ([...document.querySelectorAll('[role=dialog]')].some((d) => d.getClientRects().length))
        return;
      // The letter after "g" belongs to the shell, which goes to another room with it.
      const chord = Date.now() - going < 900;
      going = e.key === 'g' ? Date.now() : 0;
      const act = chord ? undefined : latest.current[e.key];
      if (!act) return;
      e.preventDefault();
      act();
    };
    window.addEventListener('keydown', press, true);
    return () => window.removeEventListener('keydown', press, true);
  }, []);
}
/** Goes to something that is about to appear. Someone who began to type elsewhere stays there. */
export function focusSoon(selector: string) {
  const before = document.activeElement;
  let tries = 60;
  const look = () => {
    const now = document.activeElement;
    if (now !== before && now?.matches(field)) return;
    const found = [...document.querySelectorAll<HTMLElement>(selector)].find(
      (e) => e.getClientRects().length,
    );
    if (found) found.focus();
    else if (tries-- > 0) setTimeout(look, 30);
  };
  setTimeout(look);
}
