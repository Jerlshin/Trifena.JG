import type { Guide } from '@core/plugins/types';
import { forge, rituals, river, rooms } from './places';
import settings from './settings';
import sharing from './sharing';
import shell from './shell';
import studio from './studio';

/** What belongs to no module. A module brings its own words, and they stay away while it is off. */
export const guides: Readonly<Record<string, Guide>> = {
  sharing,
  shell,
  studio,
  river,
  rituals,
  forge,
  rooms,
  settings,
};
