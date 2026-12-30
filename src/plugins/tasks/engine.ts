import { type Reference, references } from '@core/links/graph';
import type { SearchableItem } from '@core/plugins/types';
import {
  addDaysLocalDate as add,
  addMonthsLocalDate as addMonths,
  type LocalDateString as Day,
  diffDaysLocalDate as diff,
  isValidLocalDate,
  getWeekStartLocalDate as monday,
} from '@shared/dates/localDate';

export const stages = ['Inbox', 'Doing', 'Done'] as const;
export type Stage = (typeof stages)[number];
export type Repeat = 'Never' | 'Daily' | 'Weekly' | 'Monthly';

export interface Task {
  title: string;
  notes?: string;
  estimateMins?: number;
  areaId?: string;
  tags: string[];
  due: Day | null;
  priority: string;
  stage: Stage;
  repeat: Repeat;
  /** The day a monthly task started on, so the 31st returns after a short month. */
  anchor?: number;
  assignee: string;
  links: Reference[];
  subtasks: { title: string; done: boolean }[];
  activity: Record<string, number>;
  rank: number;
}

const WEEKDAY_MAP: Record<string, number> = {
  mon: 0,
  monday: 0,
  tue: 1,
  tues: 1,
  tuesday: 1,
  wed: 2,
  wednesday: 2,
  thu: 3,
  thur: 3,
  thurs: 3,
  thursday: 3,
  fri: 4,
  friday: 4,
  sat: 5,
  saturday: 5,
  sun: 6,
  sunday: 6,
};

function nextWeekday(today: Day, targetIdx: number, forceNextWeek: boolean): Day {
  const currentIdx = diff(monday(today), today);
  let delta = (targetIdx - currentIdx + 7) % 7;
  if (delta === 0 || forceNextWeek) delta += delta === 0 ? 7 : 7;
  return add(today, delta);
}

/**
 * Rich natural-language parser: supports `today`, `tomorrow`, `mon`..`sun`, `next fri`,
 * `in 3d`, `YYYY-MM-DD`, `daily`/`weekly`/`monthly`, `!high/!normal/!low`, `#tag`, `~area`, `25m`/`1h`,
 * and `[[links]]`.
 */
export function parse(source: string, today: Day, index: SearchableItem[] = []): Task {
  let priority = 'normal';
  let due: Day | null = null;
  let repeat: Repeat = 'Never';
  let estimateMins: number | undefined;
  let areaId: string | undefined;
  const tags: string[] = [];

  // Handle multi-word recurrence & relative date idioms before single-token scan
  const working = source
    .replace(/\bevery\s+(day|daily)\b/gi, () => {
      repeat = 'Daily';
      return '';
    })
    .replace(/\bevery\s+(week|weekly)\b/gi, () => {
      repeat = 'Weekly';
      return '';
    })
    .replace(/\bevery\s+(month|monthly)\b/gi, () => {
      repeat = 'Monthly';
      return '';
    })
    .replace(/\bin\s+(\d{1,3})\s*d(?:ays?)?\b/gi, (_, n: string) => {
      due = add(today, Number(n));
      return '';
    })
    .replace(
      /\bnext\s+(mon|monday|tue|tues|tuesday|wed|wednesday|thu|thur|thurs|thursday|fri|friday|sat|saturday|sun|sunday)\b/gi,
      (_, wd: string) => {
        const idx = WEEKDAY_MAP[wd.toLowerCase()];
        if (idx !== undefined) due = nextWeekday(today, idx, true);
        return '';
      },
    );

  const title = working
    .replace(/\[\[[^\]]+\]\]|\S+/g, (token) => {
      const lower = token.toLowerCase();
      if (/^!(high|low|normal)$/.test(lower)) priority = lower.slice(1);
      else if (/^#\S+/.test(token)) tags.push(token.slice(1).toLowerCase());
      else if (/^~[a-z0-9_-]+$/i.test(token)) areaId = token.slice(1).toLowerCase();
      else if (/^(\d{1,3})m$/.test(lower)) estimateMins = Number(lower.slice(0, -1));
      else if (/^(\d{1,2})h$/.test(lower)) estimateMins = Number(lower.slice(0, -1)) * 60;
      else if (lower === 'today') due = today;
      else if (lower === 'tomorrow') due = add(today, 1);
      else if (lower in WEEKDAY_MAP && due === null) {
        due = nextWeekday(today, WEEKDAY_MAP[lower] ?? 0, false);
      } else if (isValidLocalDate(token)) due = token;
      else return token;
      return '';
    })
    .trim()
    .replace(/\s+/g, ' ');

  return {
    title,
    ...(estimateMins ? { estimateMins } : {}),
    ...(areaId ? { areaId } : {}),
    tags,
    due,
    priority,
    repeat,
    stage: 'Inbox',
    assignee: '',
    subtasks: [],
    links: references(title, index),
    rank: Date.now(),
    activity: {},
  };
}

export function nextDue(day: Day, repeat: Repeat, anchor = Number(day.slice(-2))) {
  if (repeat === 'Never') return null;
  if (repeat === 'Monthly') return addMonths(day, 1, anchor);
  return add(day, repeat === 'Daily' ? 1 : 7);
}

export function transition(t: Task, stage: Stage, today: Day): Task {
  if (stage !== 'Done' || t.stage === 'Done') return { ...t, stage };
  const from = t.due ?? today;
  const anchor = t.anchor ?? Number(from.slice(-2));
  const due = nextDue(from, t.repeat, anchor);
  const activity = { ...t.activity, [today]: (t.activity[today] ?? 0) + 1 };
  return due
    ? {
        ...t,
        stage: 'Inbox',
        due,
        ...(t.repeat === 'Monthly' ? { anchor } : {}),
        activity,
        subtasks: t.subtasks.map((s) => ({ ...s, done: false })),
      }
    : { ...t, activity, stage };
}
