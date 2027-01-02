import { loadable } from '@core/ui/loadable';
import { door, type PaneProps } from './door';

/** Only the workspace and the tests load this. Without it there are no lanterns. */
export const Pane = loadable<PaneProps>(() => import('./Pane'));
door.Pane = Pane;
