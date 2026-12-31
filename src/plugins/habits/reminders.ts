import type { CalendarEvent } from '@shared/calendar';
import { addDaysLocalDate as add, type LocalDateString as Day } from '@shared/dates/localDate';
import type { Repeat } from '@shared/repeat';
import { type Entry, ruleOf, ruleWords, scheduled } from './engine';

const ahead = 366;
/** How a calendar would say it. It knows no "three times a week", so it asks on each possible day. */
function repeatOf({ payload: h }: Entry): Repeat {
  if (h.schedule === 'Every N days') return { n: h.interval, unit: 'day' };
  const days = h.schedule === 'Weekdays' ? h.days.filter((d) => d < 5) : h.days;
  return days.length === 7 ? { n: 1, unit: 'day' } : { n: 1, unit: 'week', days };
}
/** One repeating entry for each habit, from its next day on. Days on a break are left out. */
export function reminders(habits: Entry[], today: Day, time: string, tz: string): CalendarEvent[] {
  return habits.flatMap((h) => {
    const { title, cue, breaks } = h.payload;
    const days = Array.from({ length: ahead }, (_, i) => add(today, i));
    const day = days.find((d) => scheduled(h.payload, d));
    if (!day) return [];
    const repeat = repeatOf(h);
    // Days the calendar would name and the habit does not: breaks, or weekdays it leaves out.
    const unbroken = { ...h.payload, breaks: undefined, vacationUntil: undefined };
    const partly = h.payload.schedule === 'Every N days' && h.payload.days.length < 7;
    const skip = days.filter((d, i) => {
      if (d <= day || scheduled(h.payload, d)) return false;
      if (partly) return (i - days.indexOf(day)) % h.payload.interval === 0;
      return !!breaks?.length && scheduled(unbroken, d);
    });
    return [
      {
        uid: `habit-${h.id}@trifena`,
        title,
        day,
        time,
        tz,
        repeat,
        ...(skip.length ? { skip } : {}),
        note: [ruleWords(ruleOf(h.payload)), cue && `After ${cue}`].filter(Boolean).join('. '),
        alarm: 0,
      },
    ];
  });
}
