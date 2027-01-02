import type { Loadable } from '@core/ui/loadable';

export interface PaneProps {
  /** The room or the part of the app, and the tip: `habits.rest`. */
  about: string;
  /** What the lantern stands beside. It becomes the title. */
  name: string;
  /** The module whose access counts, where the tip is not named after it. */
  of?: string;
  anchor: HTMLElement;
  close: () => void;
}
/**
 * Where the lanterns find what they open. They stand on every page, and a page must not mention a
 * file that changes with the words of a tip, or every new word would rename all of them. So the
 * workspace, which mentions everything anyway, puts the pane here. See `vite.parts.ts`.
 */
export const door: { Pane?: Loadable<PaneProps> } = {};
