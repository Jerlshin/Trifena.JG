import { type Reference, references } from '@core/links/graph';
import type { SearchableItem } from '@core/plugins/types';
import type { LocalDateString } from '@shared/dates/localDate';

export interface Seal {
  unlockDate: LocalDateString;
  unlockAt: number;
  timezone: string;
  opened: boolean;
}

export interface Note {
  title: string;
  body: string;
  folder: string;
  tags: string[];
  areaId?: string;
  pinned: boolean;
  links: Reference[];
  conflictOf?: string;
  /** Present once a note has been sealed. Its text is kept apart until the day arrives. */
  capsule?: Seal;
  activity: Record<string, number>;
}

export const templates = {
  Blank: '',
  Checklist: '- [ ] ',
  Reflection:
    '## {{date}} — What stayed with me?\n\n> A moment worth remembering\n\n## Tomorrow\n- [ ] ',
  Meeting: '## {{date}} · Decisions\n\n## Next steps\n- [ ] ',
  'Book notes': '## Core thesis\n\n## Favorite quotes\n> \n\n## What changes for me\n- ',
};

export function expandTemplate(body: string, vars: { date: string; space: string }): string {
  return body.replaceAll('{{date}}', vars.date).replaceAll('{{space}}', vars.space);
}

export function note(title: string, body: string, day: string, index: SearchableItem[]): Note {
  return {
    title,
    body,
    folder: 'Notebook',
    tags: [],
    pinned: false,
    links: references(body, index),
    activity: { [day]: 1 },
  };
}

export function sealed(n: Note) {
  return !!n.capsule && !n.capsule.opened;
}

export const blocks = {
  Heading: '## ',
  Checklist: '- [ ] ',
  Callout: '> ',
  Bullet: '- ',
  Code: '```\n\n```\n',
  Divider: '---\n',
};

export function continued(line: string) {
  return /^- \[[x ]\] /.test(line) ? '\n- [ ] ' : line.startsWith('- ') ? '\n- ' : null;
}
