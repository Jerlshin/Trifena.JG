import { addDaysLocalDate as add, type LocalDateString as Day } from '@shared/dates/localDate';
import { Bars } from '../../design-system/Charts';
import { Rows } from '../../design-system/Figure';
import { Heat } from '../../design-system/Heat';
import {
  fullness,
  happeningsIn,
  lengthWords,
  lightestWeek,
  minutesBetween,
  minutesByTag,
  quarterOf,
  spanWords,
} from './engine';
import type { Model, Row } from './useTime';
import { Turn } from './Week';

/** Two hours a step, so one quarter can be held against another. */
const full = 600;

/** How full the days of three months are, and what the hours went to. */
export function Quarter({
  model,
  rows,
  from,
  choose,
  openWeek,
  openTag,
}: {
  model: Model;
  rows: Row[];
  from: Day;
  choose: (day: Day) => void;
  openWeek: (day: Day) => void;
  openTag: (tag: string) => void;
}) {
  const { today, zone, weekStart } = model;
  const { from: first, to: last } = quarterOf(from);
  const days = fullness(rows, first, last, zone);
  const total = days.reduce((all, d) => all + d.minutes, 0);
  const minutes = new Map(days.map((d) => [d.day, d.minutes]));
  // What is over cannot be planned any more, so a running quarter looks ahead.
  const ahead = days.filter((d) => d.day >= today);
  const running = first <= today && today <= last;
  const light = lightestWeek(running ? ahead : days, weekStart);
  const words = spanWords(first, last, today);
  const own = happeningsIn(rows, first, last, zone);
  const tags = minutesByTag(own, first, last);
  const [most] = tags;
  const nameOf = (tag: string) => (tag ? `#${tag}` : 'Without a tag');
  return (
    <section className="stack" aria-label={words}>
      <Turn
        words={words}
        step="quarter"
        back={() => choose(add(first, -1))}
        on={() => choose(add(last, 1))}
        home={running ? undefined : () => choose(today)}
      />
      <div className="time-quarter">
        <Heat
          label="How full the days are"
          finding={
            light
              ? `Lightest week${running ? ' ahead' : ''}: ${spanWords(light.from, light.to, today)}, with ${light.minutes ? lengthWords(light.minutes) : 'nothing'} booked.`
              : `${lengthWords(total)} booked.`
          }
          need={
            total
              ? undefined
              : 'No hours are booked in these months. Entries with a start and an end are counted here.'
          }
          layout="weeks"
          steps={5}
          range={days.map((d) => d.day)}
          values={days.map((d) => Math.min(1, d.minutes / full))}
          say={(day) => {
            const booked = minutes.get(day);
            return booked ? `${lengthWords(booked)} booked` : 'nothing booked';
          }}
          onOpen={openWeek}
        />
        {most && (
          <figure className="figure" aria-label="Hours by tag">
            <h3 className="eyebrow">Hours by tag</h3>
            <p className="finding">
              {tags.length === 1
                ? `${nameOf(most.tag)}: ${lengthWords(most.minutes)}.`
                : `Most went to ${most.tag ? nameOf(most.tag) : 'entries without a tag'}: ${lengthWords(most.minutes)} of ${lengthWords(minutesBetween(own, first, last))}.`}
            </p>
            <Bars
              rows={tags.slice(0, 12).map((t) => ({
                id: t.tag || 'none',
                label: nameOf(t.tag),
                value: t.minutes,
                note: `${t.times} ${t.times === 1 ? 'entry' : 'entries'}`,
                ...(t.tag ? { open: () => openTag(t.tag) } : {}),
              }))}
              format={lengthWords}
            />
            <p className="quiet">
              Events and time blocks with a length. What has two tags counts for both.
            </p>
            <Rows
              label="Hours by tag"
              head={['Tag', 'Time', 'Entries']}
              rows={() => tags.map((t) => [nameOf(t.tag), lengthWords(t.minutes), t.times])}
            />
          </figure>
        )}
      </div>
    </section>
  );
}
