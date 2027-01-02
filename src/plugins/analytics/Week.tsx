import { useSpace } from '@core/connections/Spaces';
import { Tip } from '@core/guide/Tip';
import {
  addDaysLocalDate as addDays,
  type LocalDateString as Day,
  formatLocalDate as format,
  getTodayLocalDate,
} from '@shared/dates/localDate';
import { useState } from 'react';
import { Spark } from '../../design-system/Charts';
import { SettledInput } from '../../design-system/Fields';
import { Rows, useRove } from '../../design-system/Figure';
import { Action, Skeleton } from '../../design-system/Primitives';
import { Tabs } from '../../design-system/Surface';
import { Behind, type Source } from './Behind';
import { daily, daysOf, digestWeek } from './engine';
import { AsOf, CopyDigest, DigestLines } from './Glance';
import { Period } from './Period';
import { flat, providers, seriesIn, useRooms } from './rooms';
import { useWeek } from './store';
import { Turn } from './Turn';
import { say, shortDay, stretch } from './words';

/** Rooms as rows, days as columns. Each mark is filled as far as its day goes in that week. */
function Matrix({ start }: { start: Day }) {
  const session = useSpace();
  const today = getTodayLocalDate(session.profile.timezone);
  const days = daysOf({ startDate: start, endDate: addDays(start, 6) });
  const [behind, open] = useState<Source>();
  const { report } = useRooms(`matrix ${start}`, async (hand) => {
    const told = await seriesIn(hand, { startDate: start, endDate: addDays(start, 6) });
    return { ...told, value: flat(told) };
  });
  const rows = providers(session).flatMap((room) => {
    const own = (report?.value ?? []).filter((s) => s.pluginId === room.id && s.points.length);
    const [first] = own;
    if (!first) return [];
    const values = daily(first, days).map((v, i) => ((days[i] ?? today) > today ? null : v));
    const most = Math.max(...values.map((v) => v ?? 0), 0);
    return [
      {
        room,
        name: room.displayName,
        values,
        cells: days.map((day, i) => {
          const said = own.flatMap((s) => {
            const point = s.points.find((p) => p.date === day);
            return point ? [`${s.label} ${say(s, point.value)}`] : [];
          });
          const value = values[i] ?? 0;
          return {
            day,
            level: value > 0 && most > 0 ? Math.max(1, Math.ceil((value / most) * 4)) : 0,
            words: said.join(', ') || 'no entry',
          };
        }),
      },
    ];
  });
  const cells = rows.flatMap((r) => r.cells.map((c) => ({ ...c, row: r })));
  const rove = useRove(cells.length, 7);
  if (!report) return <Skeleton shape="ledger" label="Laying out the week…" />;
  if (!rows.length) return null;
  const picked = cells[rove.at];
  const weekday = (day: Day, long = false) =>
    format(day, undefined, { weekday: long ? 'long' : 'narrow' });
  return (
    <section className="chapter" aria-label="The week by day">
      <Tip about="analytics.digest" name="the week on one page">
        <h2>Day by day</h2>
      </Tip>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: arrow keys move between the buttons inside */}
      <div className="week-matrix" ref={rove.box} onKeyDown={rove.onKeyDown}>
        <div className="week-row" aria-hidden="true">
          <span />
          {days.map((day) => (
            <span key={day} className="quiet" data-today={day === today || undefined}>
              {weekday(day)}
            </span>
          ))}
          <span />
        </div>
        {rows.map((row, r) => (
          <div key={row.room.id} className="week-row">
            <span className="week-room">{row.name}</span>
            {row.cells.map((cell, i) => (
              <button
                key={cell.day}
                type="button"
                className="week-cell"
                data-level={cell.level}
                aria-label={`${row.name}, ${weekday(cell.day, true)}: ${cell.words}`}
                onClick={() =>
                  open({
                    room: row.room.id,
                    title: `${row.name}, ${weekday(cell.day, true)}`,
                    range: { startDate: cell.day, endDate: cell.day },
                  })
                }
                {...rove.stop(r * 7 + i)}
              >
                <i aria-hidden="true" />
              </button>
            ))}
            <span className="week-spark">
              <Spark values={row.values} label={`${row.name} over the week`} />
            </span>
          </div>
        ))}
      </div>
      {picked && (
        <p className="quiet" aria-hidden="true">
          {rove.touched
            ? `${picked.row.name}, ${weekday(picked.day, true)}: ${picked.words}`
            : 'Choose a day to see what is behind it.'}
        </p>
      )}
      <Rows
        label="The week by day"
        head={['Room', ...days.map(shortDay)]}
        rows={() => rows.map((r) => [r.name, ...r.cells.map((c) => c.words)])}
      />
      {behind && <Behind source={behind} close={() => open(undefined)} />}
    </section>
  );
}
export function Letter({ start, turn }: { start: Day; turn: (start: Day) => void }) {
  const { profile, mine } = useSpace();
  const today = getTodayLocalDate(profile.timezone);
  const week = useWeek(start);
  const { snapshot, busy, latest } = week;
  return (
    <>
      <article className="weekly-letter issue">
        <p className="masthead">
          <span>Your week, in print</span>
          <span>{week.over ? 'Complete' : 'Still being written'}</span>
        </p>
        <Turn
          name={stretch(start, addDays(start, 6))}
          unit="week"
          back={() => turn(addDays(start, -7))}
          on={start < latest ? () => turn(addDays(start, 7)) : undefined}
        />
        {snapshot ? (
          <>
            <DigestLines names snapshot={snapshot} count={busy ? undefined : week.count} />
            <AsOf at={week.asOf} today={week.over ? addDays(start, 7) : today} />
            {mine && (
              <label className="field issue-line">
                A line of your own
                <SettledInput
                  key={start}
                  maxLength={280}
                  placeholder="What should you remember about this week?"
                  value={snapshot.line ?? ''}
                  commit={week.write}
                />
              </label>
            )}
            <footer className="issue-foot">
              <CopyDigest snapshot={snapshot} />
              {week.canRefresh && (
                <Action disabled={busy} onClick={week.refresh}>
                  {busy ? 'Writing…' : 'Write it again'}
                </Action>
              )}
            </footer>
          </>
        ) : (
          <Skeleton label="Writing your digest…" shape="reading" />
        )}
      </article>
      <Matrix start={start} />
    </>
  );
}
const views = ['Week', 'Month', 'Year'] as const;
export function Digests({ at }: { at?: Day }) {
  const { profile, weekStart } = useSpace();
  const { start: latest } = digestWeek(getTodayLocalDate(profile.timezone), weekStart);
  const [view, look] = useState<(typeof views)[number]>('Week');
  const [start, turn] = useState<Day>(at ?? latest);
  return (
    <>
      <Tabs values={views} value={view} set={look} />
      {view === 'Week' ? (
        <Letter start={start} turn={turn} />
      ) : (
        <Period
          key={view}
          by={view === 'Month' ? 'month' : 'year'}
          latest={latest}
          open={(week) => {
            turn(week);
            look('Week');
          }}
        />
      )}
    </>
  );
}
