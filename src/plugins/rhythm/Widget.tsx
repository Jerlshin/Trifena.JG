import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  formatLocalDate as format,
  listDaysLocalDate as list,
} from '@shared/dates/localDate';
import type { WidgetSize } from '@shared/schemas/base';
import { Crest } from '../../design-system/Crest';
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

function Line({
  model,
  h,
  day = h.day,
  bare,
}: {
  model: Model;
  h: Happening;
  day?: Day;
  /** The dial beside it says how long it is until then. */
  bare?: boolean;
}) {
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
      {!bare && <span className="pill accent">{untilWords(h, today, now)}</span>}
    </div>
  );
}
const turn = (time: string) => {
  const [h = 0, m = 0] = time.split(':').map(Number);
  return ((h * 60 + m) / 1440) * 360;
};
/**
 * A sundial of the whole day, midnight at the foot and noon at the top. The gold mark is when the
 * next thing begins, the hand is now, and the words in the middle say how long until then.
 */
function Timepiece({ model, h }: { model: Model; h: Happening }) {
  const { today, now } = model;
  const words = untilWords(h, today, now);
  return (
    <div className="timepiece">
      <svg viewBox="0 0 200 200" aria-hidden="true">
        <circle cx="100" cy="100" r="93" className="sundial-face" />
        <path d="M22 100A78 78 0 0 0 178 100" className="sundial-night" />
        {Array.from({ length: 24 }, (_, i) => (
          <path
            key={i}
            d={i % 6 ? 'M100 15V20' : 'M100 13V25'}
            transform={`rotate(${i * 15} 100 100)`}
            className="sundial-tick"
          />
        ))}
        <path
          d="M100 30L103 46H97Z"
          transform={`rotate(${turn(now) + 180} 100 100)`}
          className="sundial-hand"
        />
        {h.time && (
          <circle
            cx="100"
            cy="22"
            r="7"
            transform={`rotate(${turn(h.time) + 180} 100 100)`}
            className="sundial-sun"
          />
        )}
      </svg>
      <span className="timepiece-words" data-long={words.length > 11 || undefined}>
        {words}
      </span>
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
      <Crest
        title={text('label') || 'Coming Up'}
        door="Open Time"
        go={() => model.navigate('/p/rhythm')}
      />
      {week && model.rows.length > 0 ? (
        <Week model={model} tall={size === '4x2'} />
      ) : (
        (three ??
        (next.length ? (
          <div className="hour-and-words">
            {next[0] && <Timepiece model={model} h={next[0]} />}
            <div className="entries">
              {next.map((h, i) => (
                <Line key={h.id} model={model} h={h} bare={!i} />
              ))}
            </div>
          </div>
        ) : (
          <p className="quiet">
            {model.whole
              ? 'Nothing ahead. The days are yours.'
              : 'What comes next is still arriving. Time has it all.'}
          </p>
        )))
      )}
    </div>
  );
}
