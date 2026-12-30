import { type Reference, references } from '@core/links/graph';
import type { SearchableItem } from '@core/plugins/types';
import {
  addDaysLocalDate as add,
  assertLocalDate,
  type LocalDateString as Day,
  isValidLocalDate,
} from '@shared/dates/localDate';
export const stages = ['Inbox', 'Doing', 'Done'] as const;
export type Stage = (typeof stages)[number];
export type Repeat = 'Never' | 'Daily' | 'Weekly' | 'Monthly';
export interface Task {
  title: string;
  tags: string[];
  due: Day | null;
  priority: string;
  stage: Stage;
  repeat: Repeat;
  assignee: string;
  links: Reference[];
  subtasks: { title: string; done: boolean }[];
  activity: Record<string, number>;
  rank: number;
}
export function parse(source: string, today: Day, index: SearchableItem[] = []): Task {
  let priority = 'normal',
    due: Day | null = null;
  const tags: string[] = [];
  const title = source
    .replace(/\[\[[^\]]+\]\]|\S+/g, (token) => {
      const lower = token.toLowerCase();
      if (/^!(high|low|normal)$/.test(lower)) priority = lower.slice(1);
      else if (/^#\S+/.test(token)) tags.push(token.slice(1));
      else if (lower === 'today') due = today;
      else if (lower === 'tomorrow') due = add(today, 1);
      else if (isValidLocalDate(token)) due = token;
      else return token;
      return '';
    })
    .trim()
    .replace(/\s+/g, ' ');
  return {
    title,
    tags,
    due,
    priority,
    repeat: 'Never',
    stage: 'Inbox',
    assignee: '',
    subtasks: [],
    links: references(title, index),
    rank: Date.now(),
    activity: {},
  };
}
export function nextDue(day: Day, repeat: Repeat) {
  if (repeat === 'Never') return null;
  if (repeat !== 'Monthly') return add(day, repeat === 'Daily' ? 1 : 7);
  const first = assertLocalDate(`${day.slice(0, 8)}01`);
  const next = assertLocalDate(`${add(first, 32).slice(0, 8)}01`);
  const last = add(assertLocalDate(`${add(next, 32).slice(0, 8)}01`), -1);
  return add(next, Math.min(Number(day.slice(-2)), Number(last.slice(-2))) - 1);
}
export function transition(t: Task, stage: Stage, today: Day): Task {
  if (stage !== 'Done' || t.stage === 'Done') return { ...t, stage };
  const due = nextDue(t.due ?? today, t.repeat);
  const activity = { ...t.activity, [today]: (t.activity[today] ?? 0) + 1 };
  return due
    ? {
        ...t,
        stage: 'Inbox',
        due,
        activity,
        subtasks: t.subtasks.map((s) => ({ ...s, done: false })),
      }
    : { ...t, activity, stage };
}
