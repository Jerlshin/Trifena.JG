import { useRouterState } from '@tanstack/react-router';
import { useReducer } from 'react';

const names = [
  'view',
  'q',
  'who',
  'only',
  'project',
  'tag',
  'area',
  'priority',
  'day',
  'span',
] as const;
export type Name = (typeof names)[number];

/**
 * The view and its filters live in the address, so a filter can be a bookmark. The address bar is
 * the only place they are kept: reading it here can never disagree with what it says.
 */
export function useAddress() {
  // Draws again when someone goes back, or opens the module anew from the dock.
  useRouterState({ select: (s) => s.location.searchStr });
  const [, again] = useReducer((n: number) => n + 1, 0);
  const params = new URLSearchParams(location.search);
  const get = (name: Name) => params.get(name) ?? '';
  function set(patch: Partial<Record<Name, string>>) {
    const next = new URLSearchParams(location.search);
    for (const [name, value] of Object.entries(patch))
      if (value) next.set(name, value);
      else next.delete(name);
    const query = next.toString();
    history.replaceState(history.state, '', location.pathname + (query ? `?${query}` : ''));
    again();
  }
  /** Everything of this module gone but the view. Whose space it is stays. */
  const clear = (patch: Partial<Record<Name, string>> = {}) =>
    set({ ...Object.fromEntries(names.slice(1).map((n) => [n, ''])), ...patch });
  return { get, set, clear };
}
export type Address = ReturnType<typeof useAddress>;
