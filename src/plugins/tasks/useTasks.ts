import { useItems } from '@core/data/items';
import { featureEnabled } from '@core/plugins/live';
import { useShellStore } from '@core/state/shellStore';
import { resolveLifeAreas } from '@core/taxonomy/areas';
import { type LocalDateString as Day, getTodayLocalDate } from '@shared/dates/localDate';
import { useMemo } from 'react';
import {
  changes,
  helped,
  isOpen,
  projects,
  type Row,
  reschedule,
  ruleOf,
  type Stage,
  type Task,
  transition,
} from './engine';
import { dayName, type Knowing, parse } from './parse';

/** Fifty records are the most one action changes, so one tap never costs a day's writes. */
export const most = 50;
export const count = (n: number) => `${n} ${n === 1 ? 'task' : 'tasks'}`;

export function useTasks() {
  const model = useItems<Task>('tasks');
  const { settings, lifeAreas } = model.context('tasks');
  const { pushToast } = useShellStore.getState();
  const today = getTodayLocalDate(model.profile.timezone);
  const { uid, items } = model;
  const circle = !!model.space.circle;
  const on = (key: string) => featureEnabled(settings, key, true);
  const kept = useMemo(() => projects(items), [items]);
  const known: Knowing = {
    weekStart: model.weekStart,
    areas: resolveLifeAreas(lifeAreas),
    people: circle ? model.people : [],
    projects: kept.map((p) => p.name),
    off: ['projects', 'estimates'].filter((key) => !on(key)),
  };
  /** Whether this person may make this change to a task, also to one that was given to them. */
  const real = ({ payload }: Row, patch: Partial<Task>) =>
    changes(payload, { ...payload, ...patch });
  const may = (row: Row, patch: Partial<Task>) =>
    model.canHelp(row, Object.keys(real(row, patch)) as (keyof Task & string)[]);
  const mayFinish = (row: Row) => model.canHelp(row, ['stage', 'activity', 'due']);

  function move(row: Row, stage: Stage, quiet = false) {
    const next = transition(row.payload, stage, today, circle ? uid : undefined);
    const patch = changes(row.payload, next, model.canEdit(row) ? undefined : helped);
    if (!Object.keys(patch).length) return undefined;
    const { title } = row.payload;
    const again = stage === 'Done' && isOpen(next) && next.due;
    const say = quiet
      ? undefined
      : again
        ? `Finished “${title}”. Next on ${dayName(again, today)}.`
        : stage === 'Done'
          ? `Finished “${title}”.`
          : `“${title}” is in ${stage} again.`;
    return model.update(
      row,
      patch,
      row.payload.stage === 'Done' || stage === 'Done' ? say : undefined,
    );
  }
  /** Another day for one task. Of a repeating one only the coming occurrence moves. */
  function put(row: Row, day: Day | null) {
    const only = ruleOf(row.payload) ? 'This once: ' : '';
    return model.update(
      row,
      reschedule(row.payload, day),
      day ? `${only}moved to ${dayName(day, today)}.`.replace(/^m/, 'M') : 'The day is taken off.',
    );
  }
  /** The same change to several tasks, with one way back for all of them. */
  function many(rows: Row[], make: (t: Task) => Partial<Task>, say: (n: number) => string) {
    const done = rows.slice(0, most).flatMap((row) => {
      const patch = real(row, make(row.payload));
      const names = Object.keys(patch) as (keyof Task)[];
      if (!names.length || !may(row, patch) || !model.update(row, patch)) return [];
      const back = Object.fromEntries(names.map((n) => [n, row.payload[n]])) as Partial<Task>;
      return [{ row: { ...row, payload: { ...row.payload, ...patch } }, back }];
    });
    const left = rows.length - Math.min(rows.length, most);
    const missed = rows.length - left - done.length;
    pushToast({
      message: [
        say(done.length),
        left ? `${count(left)} left, because ${most} is the most at once.` : '',
        missed ? `${count(missed)} stayed as before.` : '',
      ]
        .filter(Boolean)
        .join(' '),
      undoLabel: done.length ? 'Undo' : undefined,
      onUndo: () => {
        for (const { row, back } of done) void model.update(row, back);
      },
    });
    return done.length;
  }
  return {
    ...model,
    today,
    circle,
    settings,
    on,
    known,
    projects: kept,
    parse: (text: string) => parse(text, today, model.index, known),
    nameOf: (id: string | undefined) => model.people.find((p) => p.uid === id)?.label,
    may,
    mayFinish,
    move,
    put,
    many,
  };
}
export type Model = ReturnType<typeof useTasks>;
