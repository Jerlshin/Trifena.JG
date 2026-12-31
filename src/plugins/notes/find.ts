import type { Item } from '@core/data/items';
import { useEffect, useRef, useState } from 'react';
import { type Found, type Note, searchSlowly, wordsIn } from './engine';

/** Finds while typing. What was found before stays in view until the new answer is there. */
export function useFound(notes: readonly Item<Note>[], query: string) {
  const [found, show] = useState<Found[]>();
  const asked = wordsIn(query).join(' ');
  useEffect(() => {
    if (!asked) {
      show(undefined);
      return;
    }
    return searchSlowly(notes, asked, show);
  }, [notes, asked]);
  return asked ? found : undefined;
}

export interface Keys {
  /** Plain letters, heard only while nobody is typing. */
  plain: Record<string, (() => void) | false | undefined>;
  /** With Command, or Control elsewhere. `L` in capitals also needs Shift. */
  command: Record<string, (() => void) | false | undefined>;
}
/** Shortcuts of this room. They come before the shell's own, except after its `g`. */
export function useKeys(keys: Keys) {
  const latest = useRef(keys);
  latest.current = keys;
  useEffect(() => {
    let going = 0;
    const press = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat || e.isComposing || e.altKey) return;
      if ([...document.querySelectorAll('[role=dialog]')].some((d) => d.getClientRects().length))
        return;
      const command = e.metaKey || e.ctrlKey;
      const target = e.target as HTMLElement | null;
      const typing = target?.matches?.('input,textarea,select,[contenteditable=true]');
      const chord = Date.now() - going < 900;
      going = !command && !typing && e.key === 'g' ? Date.now() : 0;
      if (!command && (typing || chord)) return;
      const key = command && !e.shiftKey ? e.key.toLowerCase() : e.key;
      const run = latest.current[command ? 'command' : 'plain'][key];
      if (!run) return;
      e.preventDefault();
      run();
    };
    window.addEventListener('keydown', press, true);
    return () => window.removeEventListener('keydown', press, true);
  }, []);
}
