import { makeItem } from '@core/data/item';
import { keep } from '@core/data/save';
import type {
  CaptureCandidate,
  CaptureContext,
  CommitResult,
  SearchableItem,
  SpaceContext,
} from '@core/plugins/types';
import { getTodayLocalDate } from '@shared/dates/localDate';
import { chips, parse } from './parse';
import type { Task } from './task';

const asked = /^(?:task|todo|to-do)\b[\s:]+/i;
/** What someone tells about, not what is still to do. The rooms it belongs to read it. */
const told =
  /^(?:slept|spent|paid|bought|earned|received|got|ran|walked|swam|trained|met|saw|called|rang|visited|ate|cooked|drank|weighed|weight|mood|felt|finished|did|read\s+\d+|water\s+\d+)\b/i;

/**
 * Takes a line that says "task", and any other with a day, a repeat, a priority or a project. A tag
 * alone is no reason: notes and expenses have those too.
 */
export function match(raw: string, { today, index, weekStart }: CaptureContext) {
  const line = raw.trim();
  const word = asked.exec(line)?.[0];
  const task = parse(line.slice(word?.length ?? 0), today, index as SearchableItem[], {
    weekStart,
  });
  if (!task.title) return null;
  const own = task.priority !== 'normal' || !!task.project || !!task.from;
  const dated = task.due !== null || task.repeat !== 'Never';
  if (!word && (told.test(line) || !(own || dated))) return null;
  return {
    pluginId: 'tasks',
    actionId: 'add-task',
    confidence: word ? 0.97 : own ? 0.95 : 0.7,
    previewTitle: task.title,
    previewChips: chips(task, today),
    parsedPayload: { task },
  } satisfies CaptureCandidate;
}

export async function commit(
  ctx: SpaceContext,
  parsed: Record<string, unknown>,
): Promise<CommitResult> {
  const task = parsed.task as Task;
  const says = chips(task, getTodayLocalDate(ctx.timezone)).map((c) => c.label);
  return keep(ctx, 'tasks', makeItem(ctx.viewerUid, task, ctx.spaceType === 'circle'), {
    label: [task.title, ...says].join(' · '),
  });
}
