import { Tip } from '@core/guide/Tip';
import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  diffDaysLocalDate as diff,
  formatLocalDate as format,
  isValidLocalDate,
  listDaysLocalDate as listDays,
} from '@shared/dates/localDate';
import { median } from '@shared/stats';
import { useState } from 'react';
import { type Column, Ledger } from '../../design-system/Ledger';
import { Action } from '../../design-system/Primitives';
import { careOf, type Items } from './Care';
import { type Noted, planned } from './engine';
import { measures as catalog, type Feature, type Prefs } from './prefs';
import { useBody } from './useBody';
import { clock, flows, kilos, length, nightWords, plain, pressed, title, water } from './words';

const strength = ['', 'a little', 'clearly', 'strongly'];
interface Part {
  id: string;
  label: string;
  need?: Feature;
  /** One cell for a day, empty when nothing was noted. */
  cell: (d: Noted) => string;
  /** For the line above the table. */
  value?: (d: Noted) => number | null;
  say?: (v: number) => string;
}
const partsOf = (prefs: Prefs): Part[] => [
  ...prefs.measures.map((m): Part => {
    const { label, unit, places, field } = catalog[m];
    if (m === 'pressure')
      return { id: m, label: `${label} (${unit})`, need: 'measures', cell: (d) => pressed(d.m) };
    const say = (v: number) => (m === 'weight' ? kilos(v) : `${plain(v, places)} ${unit}`);
    const value = (d: Noted) => d.m[field] ?? null;
    return {
      id: m,
      label,
      need: 'measures',
      value,
      say,
      cell: (d) => (d.m[field] === undefined ? '' : say(d.m[field])),
    };
  }),
  {
    id: 'sleep',
    label: 'Sleep',
    need: 'sleep',
    value: (d) => d.slept,
    say: length,
    cell: (d) => (d.slept === null ? '' : `${length(d.slept)}${d.bed ? `, ${nightWords(d)}` : ''}`),
  },
  {
    id: 'symptoms',
    label: 'Symptoms',
    need: 'care',
    cell: (d) =>
      Object.entries(d.sym)
        .map(([name, n]) => `${title(name)} ${strength[n] ?? ''}`.trim())
        .join(', '),
  },
  {
    id: 'movement',
    label: 'Movement',
    value: (d) => d.moved || null,
    say: length,
    cell: (d) => (d.moved ? length(d.moved) : ''),
  },
  {
    id: 'water',
    label: 'Water',
    need: 'hydration',
    value: (d) => d.ml,
    say: (v) => water(v, { ...prefs, inCups: false }),
    cell: (d) => (d.ml === null ? '' : water(d.ml, { ...prefs, inCups: false })),
  },
  {
    id: 'cycle',
    label: 'Bleeding',
    need: 'cycle',
    cell: (d) => (d.flow === null ? '' : (flows[d.flow] ?? '')),
  },
  { id: 'note', label: 'Notes', cell: (d) => d.note },
];
/** One page to take along. Nothing is on it that was not picked, and it goes nowhere by itself. */
export function DoctorPage({
  today,
  prefs,
  feature,
  model,
  close,
}: {
  today: Day;
  prefs: Prefs;
  feature: (key: Feature) => boolean;
  model: Items;
  close: () => void;
}) {
  const [from, start] = useState(add(today, -27));
  const [to, end] = useState(today);
  const [name, call] = useState('');
  const parts = partsOf(prefs).filter((p) => !p.need || feature(p.need));
  const [picked, pick] = useState<string[]>([]);
  const care = feature('care') ? careOf(model) : [];
  const { days, full } = useBody(to, { span: diff(from, to) });
  const chosen = parts.filter((p) => picked.includes(p.id));
  const range = listDays(from, to);
  const rows = range.filter((d) => {
    const noted = days.get(d);
    return noted && chosen.some((p) => p.cell(noted));
  });
  const listed = picked.includes('care') ? care : [];
  const toggle = (id: string) =>
    pick(picked.includes(id) ? picked.filter((p) => p !== id) : [...picked, id]);
  const date = (d: Day) => format(d, undefined, { dateStyle: 'medium' });
  const summary = (p: Part) => {
    const values = range.flatMap((d) => {
      const noted = days.get(d);
      const v = noted && p.value ? p.value(noted) : null;
      return v === null || v === undefined ? [] : [v];
    });
    const mid = median(values);
    if (mid === null || !p.say) return null;
    return `${p.say(Math.min(...values))} to ${p.say(Math.max(...values))}, middle ${p.say(Math.round(mid))}, on ${values.length} of ${range.length} days`;
  };
  return (
    <>
      <section className="stack no-print" aria-labelledby="doctor-title">
        <div className="line">
          <Tip about="body.doctor" name="a page for the doctor" grow>
            <h2 id="doctor-title">A page for the doctor</h2>
          </Tip>
          <Action tone="ghost" onClick={close}>
            Back
          </Action>
        </div>
        <p className="quiet">
          Pick a period and what belongs on the page. Only that is printed. It leaves this device
          only on paper or as the file you save.
        </p>
        <div className="controls">
          <label className="field">
            From
            <input
              type="date"
              max={to}
              min={add(to, -365)}
              value={from}
              onChange={(e) => {
                const { value } = e.target;
                if (isValidLocalDate(value) && value <= to && diff(value, to) <= 365) start(value);
              }}
            />
          </label>
          <label className="field">
            To
            <input
              type="date"
              min={from}
              max={today}
              value={to}
              onChange={(e) => {
                const { value } = e.target;
                if (
                  isValidLocalDate(value) &&
                  value <= today &&
                  value >= from &&
                  diff(from, value) <= 365
                )
                  end(value);
              }}
            />
          </label>
          <label className="field">
            Name on the page (optional)
            <input maxLength={80} value={name} onChange={(e) => call(e.target.value)} />
          </label>
        </div>
        <fieldset className="stack tight">
          <legend className="quiet">What to print</legend>
          <div className="chips">
            {[...parts, ...(care.length ? [{ id: 'care', label: 'Care and medicine' }] : [])].map(
              (p) => (
                <Action
                  key={p.id}
                  aria-pressed={picked.includes(p.id)}
                  onClick={() => toggle(p.id)}
                >
                  {p.label}
                </Action>
              ),
            )}
          </div>
        </fieldset>
        {!full && (
          <p className="quiet" role="status">
            Some months are still on their way.
          </p>
        )}
        <Action
          tone="primary"
          className="start"
          disabled={!full || (!rows.length && !listed.length)}
          onClick={() => window.print()}
        >
          Print or save as PDF
        </Action>
      </section>
      {picked.length === 0 ? (
        <p className="quiet no-print">Pick something above and the page appears here.</p>
      ) : (
        <article className="story-page doctor" aria-label="Page for the doctor">
          <h2>{name.trim() || 'Personal notes'}</h2>
          <p>
            {date(from)} to {date(to)}. Noted by the person themselves.
          </p>
          {chosen.some(summary) && (
            <section>
              <h3>In short</h3>
              <dl className="facts">
                {chosen.map((p) => {
                  const words = summary(p);
                  return words ? (
                    <div key={p.id}>
                      <dt>{p.label}</dt>
                      <dd>{words}</dd>
                    </div>
                  ) : null;
                })}
              </dl>
            </section>
          )}
          {listed.length > 0 && (
            <section>
              <h3>Care and medicine</h3>
              <ul>
                {listed.map((i) => {
                  const due = range.filter((d) => d <= today && planned(i.payload, d));
                  const on = range.filter((d) => days.get(d)?.meds[i.id]?.length).length;
                  return (
                    <li key={i.id}>
                      <strong>{i.payload.title}</strong>
                      {i.payload.times?.length ? `, ${i.payload.times.map(clock).join(', ')}` : ''}:
                      noted on {on} of {due.length} planned days
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
          {rows.length > 0 && (
            <section>
              <h3>Day by day</h3>
              <Ledger
                caption="Notes day by day"
                rows={rows}
                rowKey={(d) => d}
                columns={[
                  { label: 'Day', role: 'lead', cell: (d) => format(d) },
                  ...chosen.map(
                    (p): Column<Day> => ({
                      label: p.label,
                      cell: (d) => {
                        const noted = days.get(d);
                        return (noted && p.cell(noted)) || '–';
                      },
                    }),
                  ),
                ]}
              />
            </section>
          )}
          {!rows.length && chosen.length > 0 && <p>Nothing was noted for this in the period.</p>}
        </article>
      )}
    </>
  );
}
