import { type Reference, references } from '@core/links/graph';
import type { SearchableItem } from '@core/plugins/types';
export interface Note {
  title: string;
  body: string;
  folder: string;
  tags: string[];
  pinned: boolean;
  links: Reference[];
  conflictOf?: string;
  activity: Record<string, number>;
}
export const templates = {
  Blank: '',
  Checklist: '- [ ] ',
  Reflection: '## What stayed with me?\n\n> A moment worth remembering\n\n## Tomorrow\n- [ ] ',
  Meeting: '## Decisions\n\n## Next steps\n- [ ] ',
};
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
export const blocks = {
  Heading: '## ',
  Checklist: '- [ ] ',
  Callout: '> ',
  Bullet: '- ',
  Divider: '---\n',
};
export function continued(line: string) {
  return /^- \[[x ]\] /.test(line) ? '\n- [ ] ' : line.startsWith('- ') ? '\n- ' : null;
}
