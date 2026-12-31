import { useEffect, useRef } from 'react';

/** One-letter shortcuts, only while no field and no sheet has the keyboard. */
export function useKeys(keys: Record<string, (() => void) | false | undefined>) {
  const latest = useRef(keys);
  latest.current = keys;
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const at = e.target as HTMLElement | null;
      const typing =
        'input:not([type="checkbox"]), textarea, select, [contenteditable="true"], [role="dialog"]';
      if (at?.closest?.(typing)) return;
      if (document.querySelector('[role="dialog"]')?.getClientRects().length) return;
      const act = latest.current[e.key];
      if (!act) return;
      e.preventDefault();
      act();
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, []);
}
/** What can be seen. A room visited before stays in the page, hidden. */
const inView = (selector: string) =>
  [...document.querySelectorAll<HTMLElement>(selector)].filter((e) => e.getClientRects().length);
export const focusOn = (selector: string) => inView(selector)[0]?.focus();
const names = '.page .chore button.entry-name, .page .things > button';
/** Moves the keyboard to the next row, or the one before. */
export function stepRow(by: 1 | -1) {
  const rows = inView(names);
  const at = rows.indexOf(document.activeElement as HTMLElement);
  rows[at < 0 ? 0 : Math.max(0, Math.min(rows.length - 1, at + by))]?.focus();
}
/** Presses the button beside the row that has the keyboard. */
export function pressRow(selector: string) {
  const at = document.activeElement;
  if (at?.matches('.page .chore .entry-name'))
    at.closest('.chore')?.querySelector<HTMLElement>(selector)?.click();
}
