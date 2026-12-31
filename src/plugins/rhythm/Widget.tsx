import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  formatLocalDate as format,
  listDaysLocalDate as list,
} from '@shared/dates/localDate';
import type { WidgetSize } from '@shared/schemas/base';
import { Action } from '../../design-system/Primitives';
import {
  type Happening,
  happeningsIn,
  inWords,
  isOver,
  nextOf,
  soon,
  timeWords,
  untilWords,
} from './engine';
import { type Model, useTime } from './useTime';
import { glance } from './when';

/**
 * A dashboard holds the few records that come first. Whatever is missing begins on `sure` or later,
 * so everything before that day is known.
 */
function useGlance(filter: string) {
  const model = useTime();
  const word = filter.replace(/^#/, '').trim().toLowerCase();
  const rows = model.rows.filter(
    ({ payload: e }) => !word || e.tags.includes(word) || e.kind === word,
  );
  const known = model.rows.map((r) => r.payload.soon ?? '').sort();
  // Records from before they carried a day come in any order, so nothing is certain with them.
  const undated = model.rows.some((r) => !r.payload.soon && soon(r.payload, model.today));
  return {
    ...model,
    rows,
    sure: model.whole ? '9999' : undated ? '' : (known[glance - 1] ?? ''),
  };
}
type Glance = ReturnType<typeof useGlance>;

function Line({ model, h, day = h.day }: { model: Model; h: Happening; day?: Day }) {
  const { today, now } = model;
  return (
    <div className="entry">
      <button
        type="button"
        className="entry-name"
        onClick={() => model.jump({ id: h.id, pluginId: 'rhythm' })}
      >
        <strong>{h.entry.title}</strong>
        <small>
          {[
            day === today
              ? ''
              : format(day, undefined, { weekday: 'short', day: 'numeric', month: 'short' }),
            h.time ? timeWords(h, day) : '',
            h.entry.place,
          ]
            .filter(Boolean)
            .join(' · ') || 'All day'}
        </small>
      </button>
      <span className="pill accent">{untilWords(h, today, now)}</span>
    </div>
  );
}
/** The next few, each once: what goes on now, then what begins soonest. */
function ahead(model: Glance, count: number) {
  const { today, now, zone, rows } = model;
  return rows
    .map((r) => nextOf(r, today, zone, now))
    .filter((h) => !isOver(h, today, now))
    .sort((a, b) => a.day.localeCompare(b.day) || (a.time ?? '').localeCompare(b.time ?? ''))
    .slice(0, count);
}
function Three({ model }: { model: Glance }) {
  const { today, now, zone, rows, sure } = model;
  const days = list(today, add(today, 2));
  const all = happeningsIn(rows, today, add(today, 2), zone);
  const by = days.map((day) => ({
    day,
    own: all.filter(
      (h) => h.day <= day && h.endDay >= day && (day > today || !isOver(h, today, now)),
    ),
  }));
  const shown = by.filter((d) => d.own.length);
  if (!shown.length) return null;
  return (
    <>
      {shown.map(({ day, own }) => (
        <section key={day} aria-label={inWords(day, today)}>
          <h3 className="eyebrow">
            {inWords(day, today) === '2 days to go'
              ? format(day, undefined, { weekday: 'long' })
              : inWords(day, today)}
          </h3>
          <div className="entries">
            {own.slice(0, 3).map((h) => (
              <Line key={`${h.id} ${h.of}`} model={model} h={h} day={day} />
            ))}
          </div>
          {own.length > 3 && <p className="quiet">and {own.length - 3} more</p>}
        </section>
      ))}
      {sure <= add(today, 2) && <p className="quiet">There may be more. Time has them all.</p>}
    </>
  );
}
function Week({ model, tall }: { model: Glance; tall: boolean }) {
  const { today, zone, rows, sure } = model;
  const days = list(today, add(today, 6));
  const all = happeningsIn(rows, today, add(today, 6), zone);
  const most = tall ? 4 : 1;
  return (
    <>
      <ol className="week-glance">
        {days.map((day) => {
          const own = all.filter((h) => h.day <= day && h.endDay >= day);
          return (
            <li key={day} data-today={day === today || undefined}>
              <h3>
                <span className="sr-only">{format(day, undefined, { dateStyle: 'full' })}</span>
                <span aria-hidden="true">
                  {format(day, undefined, { weekday: 'short' })} {Number(day.slice(8))}
                </span>
              </h3>
              {own.slice(0, most).map((h) => (
                <button
                  key={`${h.id} ${h.of}`}
                  type="button"
                  onClick={() => model.jump({ id: h.id, pluginId: 'rhythm' })}
                >
                  {h.time && <small>{timeWords(h, day).replace(/–.*/, '')}</small>}
                  <span>{h.entry.title}</span>
                </button>
              ))}
              {own.length > most && <span className="quiet">+{own.length - most}</span>}
              {!own.length && <span className="quiet">{day < sure ? 'Open' : '·'}</span>}
            </li>
          );
        })}
      </ol>
      {sure <= add(today, 6) && (
        <p className="quiet">Later days may hold more. Time has them all.</p>
      )}
    </>
  );
}
export function Widget({
  size = '2x1',
  config,
}: {
  size?: WidgetSize;
  config?: Record<string, unknown>;
} = {}) {
  const text = (name: string) =>
    typeof config?.[name] === 'string' ? (config[name] as string) : '';
  const model = useGlance(text('filter'));
  const next = ahead(model, size === '1x1' ? 1 : 2);
  const three = size === '2x2' ? Three({ model }) : null;
  const week = size === '4x1' || size === '4x2';
  return (
    <div className="widget stack">
      <h2>{text('label') || 'Coming Up'}</h2>
      {week && model.rows.length > 0 ? (
        <Week model={model} tall={size === '4x2'} />
      ) : (
        (three ??
        (next.length ? (
          <div className="entries">
            {next.map((h) => (
              <Line key={h.id} model={model} h={h} />
            ))}
          </div>
        ) : (
          <p className="quiet">
            {model.whole || !model.rows.length
              ? 'Nothing ahead. The days are yours.'
              : 'What comes next is still arriving. Time has it all.'}
          </p>
        )))
      )}
      <Action onClick={() => model.navigate('/p/rhythm')}>Open Time</Action>
    </div>
  );
}
