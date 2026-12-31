import { type LocalDateString as Day, formatLocalDate as format } from '@shared/dates/localDate';
import { Spans } from '../../design-system/Spans';
import { type Days, enough, minuteOf, usualNight } from './engine';
import { length, nightsFinding } from './words';

export type Dates = { days: Days; range: Day[]; today: Day };
export const short = (day: Day) => format(day, undefined, { weekday: 'short', day: 'numeric' });

/** Bed to waking across midnight, one line a night, over the window that is usual. */
export function Nights({ days, range, today, note = true }: Dates & { note?: boolean }) {
  const usual = usualNight(days, today);
  const rows = range.toReversed().map((day) => ({ day, night: days.get(day) }));
  return (
    <Spans
      axis="minutes"
      label="Nights"
      finding={nightsFinding(
        rows.map(({ day, night }) => [day, night] as const),
        usual,
      )}
      need={
        rows.some((r) => r.night?.slept)
          ? undefined
          : 'Your nights appear here once you note when you slept.'
      }
      table={note}
      {...(usual && usual.n >= enough
        ? { usual: { from: minuteOf(usual.bed), to: minuteOf(usual.up), label: 'Usually' } }
        : {})}
      rows={rows.map(({ day, night }) => ({
        id: day,
        label: short(day),
        from: night?.bed ? minuteOf(night.bed) : null,
        to: night?.up ? minuteOf(night.up) : null,
        ...(night?.slept
          ? night.bed
            ? {}
            : { words: `${length(night.slept)}, without times` }
          : { words: 'not noted' }),
      }))}
    />
  );
}
