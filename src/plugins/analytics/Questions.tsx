import { type Item, makeItem, useItems } from '@core/data/items';
import { Tip } from '@core/guide/Tip';
import type { NormalizedTimeSeries as Series } from '@core/plugins/types';
import { RecordFoot } from '@core/ui/Record';
import { type LocalDateString as Day, diffDaysLocalDate as diff } from '@shared/dates/localDate';
import { usual } from '@shared/stats';
import { useEffect } from 'react';
import { lower } from '../../design-system/Figure';
import { Scatter } from '../../design-system/Scatter';
import { Sheet } from '../../design-system/Surface';
import { type Answer, answer, daily, enoughDays, pairKey } from './engine';
import { Proof, Together } from './Findings';
import type { Finder } from './find';
import { providers } from './rooms';
import type { Kept, Question } from './store';
import { days as count, say, sentence, shortDay, link as strength } from './words';

export interface Pair {
  a: string;
  b: string;
}
/** A measure to choose, with the measures of a room side by side. */
export function Measure({
  label,
  value,
  set,
  finder,
  except,
  none,
}: {
  label: string;
  value: string;
  set: (id: string) => void;
  finder: Pick<Finder, 'series'>;
  except?: string;
  /** The words for choosing nothing. */
  none?: string;
}) {
  const { registry, configs } = useItems<Kept>('analytics');
  return (
    <label className="field">
      {label}
      <select value={value} onChange={(e) => set(e.target.value)}>
        {none !== undefined && <option value="">{none}</option>}
        {providers({ registry, configs }).map((room) => {
          const own = finder.series.filter((s) => s.pluginId === room.id && s.seriesId !== except);
          return own.length ? (
            <optgroup key={room.id} label={room.displayName}>
              {own.map((s) => (
                <option key={s.seriesId} value={s.seriesId}>
                  {s.label}
                </option>
              ))}
            </optgroup>
          ) : null;
        })}
      </select>
    </label>
  );
}
export function verdict(a: Answer) {
  if (a.state === 'waiting')
    return a.days >= enoughDays
      ? `Not enough change yet. ${count(a.days)} known on both sides.`
      : `Not enough days yet. ${a.days} of ${enoughDays}.`;
  if (a.state === 'seen') return `Seen in ${count(a.days)}. Not a cause.`;
  return `Not seen in ${count(a.days)}.`;
}
/** One dot for each day, and what was usual on the lower and the higher half of them. */
function Dots({ a, b, days, told }: { a: Series; b: Series; days: Day[]; told: Answer }) {
  const lag = told.link?.lag ?? 0;
  const [x, y] = told.link ? [told.link.a, told.link.b] : [a, b];
  const [xs, ys] = [daily(x, days), daily(y, days)];
  const points = days.flatMap((day, i) => {
    const [p, q] = [xs[i], ys[i + lag]];
    return p == null || q == null
      ? []
      : [{ id: day, x: p, y: q, label: shortDay(day), recent: i >= days.length - 28 }];
  });
  const sorted = [...points].sort((p, q) => p.x - q.x);
  const half = Math.ceil(sorted.length / 2);
  const middle = [sorted.slice(0, half), sorted.slice(half)].flatMap((part) => {
    const range = usual(part.map((p) => p.y));
    const place = usual(part.map((p) => p.x));
    return range && place ? [{ x: place.mid, y: range.mid, low: range.low, high: range.high }] : [];
  });
  const [first, last] = middle;
  return (
    <Scatter
      label={`${x.label} and ${y.label}`}
      finding={verdict(told)}
      need={points.length ? undefined : 'No day is known on both sides yet.'}
      points={points}
      x={{ label: x.label, format: (v) => say(x, v, true) }}
      y={{
        label: lag ? `${y.label}, the day after` : y.label,
        format: (v) => say(y, v, true),
      }}
      // Two halves at the same place would be a line that says nothing.
      middle={first && last && first.x !== last.x ? middle : []}
      recentLabel="Last four weeks"
    />
  );
}
export function Compare({ pair, finder }: { pair: Pair; finder: Finder }) {
  const a = finder.series.find((s) => s.seriesId === pair.a);
  const b = finder.series.find((s) => s.seriesId === pair.b);
  if (!a || !b)
    return (
      <p className="quiet">
        One of these measures is not here just now. Its room may be off, or still arriving.
      </p>
    );
  const told = answer(a, b, finder.days);
  return (
    <>
      {told.link && (
        <>
          <p className="lead">{sentence(told.link).title}</p>
          <Proof link={told.link} />
          <p className="quiet">{strength(told.link)}</p>
        </>
      )}
      <Dots a={a} b={b} days={finder.days} told={told} />
      <Together a={a} b={b} days={finder.days} />
    </>
  );
}
/** The names of a question, from the measures as they are called now. */
const named = (q: Pair, series: readonly Series[]) => {
  const [a, b] = [q.a, q.b].map((id) => series.find((s) => s.seriesId === id)?.label);
  return a && b
    ? `Does ${lower(a)} go with ${lower(b)}?`
    : 'A question about a measure that is away';
};
export function Questions({
  finder,
  opened,
  open,
  asking,
  ask,
}: {
  finder: Finder;
  opened?: Item<Question>;
  open: (id?: string) => void;
  /** The pair in the form, which a command or a finding may fill in. */
  asking: Pair;
  ask: (pair: Pair) => void;
}) {
  const model = useItems<Kept>('analytics');
  const { series, days, today, report } = finder;
  const mine = model.items.filter((i): i is Item<Question> => i.payload.kind === 'question');
  // Once a week each question is looked at again. That is one write.
  useEffect(() => {
    if (!report || report.missing.length || finder.busy) return;
    for (const q of mine) {
      const last = q.payload.seen.at(-1)?.day ?? q.payload.from;
      const [a, b] = [q.payload.a, q.payload.b].map((id) => series.find((s) => s.seriesId === id));
      if (!a || !b || diff(last, today) < 7) continue;
      const told = answer(a, b, days);
      const seen = told.seen ? [...q.payload.seen, { day: today, ...told.seen }].slice(-60) : [];
      if (told.state !== q.payload.state || seen.length)
        model.update(q, { state: told.state, ...(seen.length ? { seen } : {}) });
    }
  }, [report, finder.busy, mine.length]);
  const ready = asking.a && asking.b && asking.a !== asking.b;
  const same = mine.find((q) => pairKey(q.payload.a, q.payload.b) === pairKey(asking.a, asking.b));
  function save() {
    const [a, b] = [asking.a, asking.b].map((id) => series.find((s) => s.seriesId === id));
    if (!a || !b) return;
    if (same) return open(same.id);
    const told = answer(a, b, days);
    const item = makeItem<Kept>(model.uid, {
      kind: 'question',
      title: 'A question',
      a: a.seriesId,
      b: b.seriesId,
      from: today,
      state: told.state,
      seen: told.seen ? [{ day: today, ...told.seen }] : [],
    });
    if (model.save(item)) {
      open(item.id);
      ask({ a: '', b: '' });
    }
  }
  return (
    <section className="chapter" aria-label="Questions">
      <Tip about="analytics.questions" name="your questions">
        <h2>Your questions</h2>
      </Tip>
      {mine.length > 0 && (
        <ul className="entries">
          {mine.map((q) => {
            const [a, b] = [q.payload.a, q.payload.b].map((id) =>
              series.find((s) => s.seriesId === id),
            );
            return (
              <li key={q.id} className="entry">
                <button type="button" className="entry-name" onClick={() => open(q.id)}>
                  <strong>{named(q.payload, series)}</strong>
                  <small>{a && b ? verdict(answer(a, b, days)) : 'Not known just now.'}</small>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <form
        className="question-form"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <Measure
          label="Does this"
          none="Choose a measure"
          value={asking.a}
          except={asking.b}
          set={(a) => ask({ ...asking, a })}
          finder={finder}
        />
        <Measure
          label="go with this?"
          none="Choose a measure"
          value={asking.b}
          except={asking.a}
          set={(b) => ask({ ...asking, b })}
          finder={finder}
        />
        <button type="submit" className="action primary" disabled={!ready}>
          {same ? 'Open question' : 'Ask'}
        </button>
      </form>
      <p className="quiet">
        One question needs far less evidence than comparing everything. It is looked at again each
        week.
      </p>
      {opened && (
        <Sheet title={named(opened.payload, series)} close={() => open(undefined)}>
          <p className="quiet">Asked {shortDay(opened.payload.from)}. Mine only.</p>
          <Compare pair={opened.payload} finder={finder} />
          {opened.payload.seen.length > 1 && (
            <ul className="entries" aria-label="Earlier looks">
              {opened.payload.seen.toReversed().map((s) => (
                <li key={s.day} className="entry">
                  <span className="grow">{shortDay(s.day)}</span>
                  <span className="quiet">
                    {s.low > 0 || s.high < 0 ? 'Seen' : 'Not seen'}, {count(s.n)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <RecordFoot
            model={model}
            item={opened}
            plugin="analytics"
            sharing={false}
            close={() => open(undefined)}
          />
        </Sheet>
      )}
    </section>
  );
}
