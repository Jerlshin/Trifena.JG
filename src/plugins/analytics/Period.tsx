import { useSpace } from '@core/connections/Spaces';
import { type Item, useItems } from '@core/data/items';
import {
  addDaysLocalDate as addDays,
  assertLocalDate,
  type LocalDateString as Day,
  formatLocalDate as format,
  shiftMonth,
} from '@shared/dates/localDate';
import { useState } from 'react';
import { Columns, Trend } from '../../design-system/Charts';
import { Stat } from '../../design-system/Figures';
import { Action } from '../../design-system/Primitives';
import { type Figure, periodOf, rolled, type Snapshot } from './engine';
import { flat, handOf, past, seriesIn, useRooms } from './rooms';
import { idOfWeek, type Kept, useOwn, usePrefs, weekIn, weekOf } from './store';
import { Turn } from './Turn';
import { days, say, sayFigure, shortDay, stretch } from './words';

/**
 * A month or a year, made from the weeks that were kept. Nothing else is read, so it says how many
 * weeks it rests on.
 */
export function Period({
  by,
  latest,
  open,
}: {
  by: 'month' | 'year';
  latest: Day;
  open: (week: Day) => void;
}) {
  const model = useItems<Kept>('analytics');
  const session = useSpace();
  const { prefs } = usePrefs();
  const [name, turn] = useState(periodOf(latest, by));
  const [chosen, choose] = useState('');
  const [filling, fill] = useState(false);
  const own = useOwn<Snapshot>('');
  // Only for the names of measures. A kept week holds ids and figures.
  const { report } = useRooms(`names ${latest}`, async (hand) => {
    const told = await seriesIn(hand, past(addDays(latest, 8), 84));
    return { ...told, value: flat(told) };
  });
  const names = new Map((report?.value ?? []).map((s) => [s.seriesId, s]));
  const kept = model.items
    .filter((i): i is Item<Snapshot> => i.payload.kind === 'digest')
    .map((i) => i.payload)
    .filter((w) => periodOf(w.day, by) === name)
    .sort((a, b) => a.day.localeCompare(b.day));
  const first = assertLocalDate(by === 'month' ? `${name}-01` : `${name}-01-01`);
  const weeks: Day[] = [];
  for (let w = addDays(latest, -7 * 60); w <= latest; w = addDays(w, 7))
    if (periodOf(w, by) === name) weeks.push(w);
  const lacking = weeks.filter((w) => !kept.some((k) => k.day === w && k.figures));
  const figured = kept.filter((w) => w.figures);
  const all = rolled(figured.map((w) => w.figures ?? []))
    .filter((f) => names.has(f.id))
    .sort((a, b) => Number(prefs.pins.includes(b.id)) - Number(prefs.pins.includes(a.id)));
  const gone = rolled(figured.map((w) => w.figures ?? [])).length - all.length;
  const figure = all.find((f) => keyOf(f) === chosen) ?? all[0];
  const values = figured.map(
    (w) => w.figures?.find((f) => figure && keyOf(f) === keyOf(figure))?.value ?? null,
  );
  const step = (n: number) => turn(by === 'month' ? shiftMonth(name, n) : String(Number(name) + n));
  const label =
    by === 'month' ? format(first, undefined, { month: 'long', year: 'numeric' }) : name;
  async function add() {
    fill(true);
    try {
      const hand = handOf(session, 40);
      for (const week of lacking) {
        const told = await weekIn(hand, session, week);
        const old = model.items.find((i) => i.id === idOfWeek(week))?.payload;
        const line = old?.kind === 'digest' ? old.line : undefined;
        if (told.value.lines.length || told.value.figures.length)
          own.keepAs(idOfWeek(week), { ...weekOf(week, true, told), ...(line ? { line } : {}) });
      }
    } finally {
      fill(false);
    }
  }
  const [begin, end] = [weeks[0], weeks.at(-1)];
  const Chart = figure?.avg ? Trend : Columns;
  return (
    <article className="weekly-letter">
      <Turn
        name={label}
        unit={by}
        back={() => step(-1)}
        on={name < periodOf(latest, by) ? () => step(1) : undefined}
      />
      <p className="quiet">
        {weeks.length
          ? `From ${figured.length} of ${weeks.length} ${weeks.length === 1 ? 'week' : 'weeks'}${
              begin && end ? `, ${stretch(begin, addDays(end, 6))}` : ''
            }.`
          : figured.length
            ? `From ${figured.length} kept ${figured.length === 1 ? 'week' : 'weeks'}.`
            : 'No week of this time was kept.'}
      </p>
      {all.length > 0 && figure && (
        <>
          <div className="stats">
            {all.slice(0, 12).map((f) => (
              <Stat
                key={keyOf(f)}
                label={names.get(f.id)?.label ?? f.id}
                value={sayFigure(f)}
                note={`${days(f.days)} with a note`}
              />
            ))}
          </div>
          {figured.length > 1 && (
            <>
              {all.length > 1 && (
                <label className="field">
                  Week by week
                  <select value={keyOf(figure)} onChange={(e) => choose(e.target.value)}>
                    {all.map((f) => (
                      <option key={keyOf(f)} value={keyOf(f)}>
                        {names.get(f.id)?.label} {f.currency}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <Chart
                label={`${names.get(figure.id)?.label} by week`}
                finding={spread(figured, values, figure, names.get(figure.id)?.label ?? '')}
                by="Week from"
                labels={figured.map((w) => shortDay(w.day))}
                series={[
                  {
                    id: figure.id,
                    label: names.get(figure.id)?.label ?? '',
                    values,
                    slot: 'water',
                  },
                ]}
                format={(v) => say(figure, v)}
                axis={(v) => say(figure, v, true)}
                open={(i) => {
                  const week = figured[i];
                  if (week) open(week.day);
                }}
              />
            </>
          )}
        </>
      )}
      {gone > 0 && report && (
        <p className="quiet">
          {gone} more {gone === 1 ? 'figure belongs' : 'figures belong'} to measures that are off or
          no longer there.
        </p>
      )}
      {kept.some((w) => w.line) && (
        <section aria-label="Your own lines">
          <h3 className="eyebrow">Your own lines</h3>
          <ul className="entries">
            {kept
              .filter((w) => w.line)
              .map((w) => (
                <li key={w.day} className="entry">
                  <button type="button" className="entry-name" onClick={() => open(w.day)}>
                    <strong>{w.line}</strong>
                    <small>Week of {shortDay(w.day)}</small>
                  </button>
                </li>
              ))}
          </ul>
        </section>
      )}
      {lacking.length > 0 && model.mine && (
        <Action className="start" disabled={filling} onClick={() => void add()}>
          {filling
            ? 'Writing…'
            : `Write the ${lacking.length} missing ${lacking.length === 1 ? 'week' : 'weeks'}`}
        </Action>
      )}
    </article>
  );
}
const keyOf = (f: Figure) => `${f.id} ${f.currency ?? ''}`;
/** Names the fullest and the quietest week, without calling either good. */
function spread(weeks: Snapshot[], values: (number | null)[], f: Figure, label: string) {
  const known = values.flatMap((v, i) => {
    const week = weeks[i];
    return v === null || !week ? [] : [{ v, day: week.day }];
  });
  const sorted = [...known].sort((a, b) => a.v - b.v);
  const [low, high] = [sorted[0], sorted.at(-1)];
  if (!low || !high || low.v === high.v) return undefined;
  return `${label} went from ${say(f, low.v)} in the week of ${shortDay(low.day)} to ${say(f, high.v)} in the week of ${shortDay(high.day)}.`;
}
