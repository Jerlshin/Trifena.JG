import { useSpace } from '@core/connections/Spaces';
import { Tip } from '@core/guide/Tip';
import { resolveLifeAreas } from '@core/taxonomy/areas';
import { getTodayLocalDate } from '@shared/dates/localDate';
import { useState } from 'react';
import { Action, Skeleton } from '../../design-system/Primitives';
import { Radar } from '../../design-system/Radar';
import { Empty, Sheet } from '../../design-system/Surface';
import { areaDays, daysOf, intended, perWeek, type Touch, unassigned } from './engine';
import { AsOf, Uncounted } from './Glance';
import { eventsIn, past, providers, useRooms } from './rooms';
import { usePrefs } from './store';

const [lately, earlier] = [28, 84];
const words = ['A little', 'Some', 'Regular', 'A lot', 'Every day'];
const perWeekWords = (v: number) =>
  `${v.toLocaleString(undefined, { maximumFractionDigits: 1 })} days a week`;
export function Areas() {
  const session = useSpace();
  const { registry, preferences, profile, mine } = session;
  const { prefs, canChange, change } = usePrefs();
  const [asking, ask] = useState(false);
  const today = getTodayLocalDate(profile.timezone);
  const areas = resolveLifeAreas(preferences.lifeAreas);
  const { report, busy, count } = useRooms(`areas ${today}`, async (hand) => {
    const told = await eventsIn(hand, past(today, lately + earlier));
    const touches: Touch[] = told.rooms.flatMap(({ id, value }) =>
      value.map((e) => ({
        day: e.date,
        // What the record says goes before what its room stands for.
        area: e.areaId ?? registry.getById(id)?.defaultAreaId ?? unassigned,
      })),
    );
    return { ...told, value: touches };
  });
  if (!report) return <Skeleton shape="reading" label="Counting days…" />;
  const all = daysOf(past(today, lately + earlier));
  const [before, now] = [all.slice(0, earlier), all.slice(earlier)];
  const [usual, current] = [before, now].map((days) => areaDays(report.value, areas, days));
  // The twelve weeks before count from the first day anything was noted, not from emptiness.
  const first = report.value.map((t) => t.day).sort()[0] ?? today;
  const known = before.filter((d) => d >= first).length;
  const spokes = areas.map(({ id, label }) => ({
    id,
    label,
    now: perWeek(current?.get(id) ?? 0, lately),
    usual: known >= lately ? perWeek(usual?.get(id) ?? 0, known) : null,
    intent: mine && prefs.intent[id] ? intended(prefs.intent[id]) : null,
  }));
  const loose = current?.get(unassigned) ?? 0;
  const furthest = [...spokes].sort((a, b) => b.now - a.now)[0];
  if (!report.value.length && !report.missing.length)
    return (
      <Empty motif="sprouts">
        <h2>No days to place yet.</h2>
        <p>
          {providers(session).length
            ? 'Once something is noted in a room, its day appears under a life area.'
            : 'Turn on a module, and its days appear here.'}
        </p>
      </Empty>
    );
  return (
    <section className="chapter" aria-label="Life areas">
      <Tip about="analytics.areas" name="where your days went">
        <h2>Where your days went</h2>
      </Tip>
      <div className="area-spread">
        <Radar
          label="Life areas"
          finding={
            furthest?.now
              ? `${furthest.label} was touched on ${perWeekWords(furthest.now)} in the last four weeks.`
              : undefined
          }
          spokes={spokes}
          max={7}
          format={perWeekWords}
          names={{ now: 'Last four weeks', usual: 'Your usual', intent: 'Your intention' }}
        />
        <ul className="area-list" aria-label="Days a week, by life area">
          {[...spokes]
            .sort((a, b) => b.now - a.now)
            .map((s) => (
              <li key={s.id}>
                <span>
                  <strong>{s.label}</strong>
                  <small>{s.now ? perWeekWords(s.now) : 'no day yet'}</small>
                </span>
                <div className="area-week" aria-hidden="true">
                  <i style={{ width: `${(s.now / 7) * 100}%` }} />
                  {s.usual !== null && <b style={{ left: `${(s.usual / 7) * 100}%` }} />}
                </div>
              </li>
            ))}
        </ul>
      </div>
      {loose > 0 && (
        <p className="quiet">
          Not assigned: {loose} {loose === 1 ? 'day' : 'days'} in the last four weeks.
        </p>
      )}
      <p className="quiet">
        A day counts once for an area, however much happened on it. Your usual is the twelve weeks
        before.
      </p>
      <Uncounted missing={report.missing} count={busy ? undefined : count} />
      <AsOf at={report.asOf} today={today} />
      {canChange && (
        <Action className="start" onClick={() => ask(true)}>
          Set your intention
        </Action>
      )}
      {asking && (
        <Sheet title="Your intention" close={() => ask(false)}>
          <p className="quiet">
            How much attention should each area get? It is a mark on the picture, not a target.
          </p>
          {areas.map(({ id, label }) => (
            <fieldset key={id} className="intent">
              <legend>{label}</legend>
              <div className="filters">
                {words.map((word, i) => {
                  const on = prefs.intent[id] === i + 1;
                  return (
                    <Action
                      key={word}
                      aria-pressed={on}
                      onClick={() => {
                        const { [id]: _, ...rest } = prefs.intent;
                        change({ intent: on ? rest : { ...rest, [id]: i + 1 } });
                      }}
                    >
                      {word}
                    </Action>
                  );
                })}
              </div>
            </fieldset>
          ))}
        </Sheet>
      )}
    </section>
  );
}
