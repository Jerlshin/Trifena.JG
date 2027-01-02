import { Tip } from '@core/guide/Tip';
import type { LocalDateString as Day } from '@shared/dates/localDate';
import { useState } from 'react';
import { Dated } from '../../design-system/Dated';
import { Figure, Rows } from '../../design-system/Figure';
import { Meter } from '../../design-system/Figures';
import { Action } from '../../design-system/Primitives';
import { Scatter } from '../../design-system/Scatter';
import {
  calibrate,
  calibrationNeed,
  calibrationWords,
  enough,
  line,
  moods,
  moodWords,
  type Row,
} from './engine';
import type { Model } from './store';

const percent = (share: number) => `${Math.round(share)}%`;
const page = 30;

/** Every decision and look back of one year, each on its day. */
function Line({ model, open }: { model: Model; open: (id: string) => void }) {
  const { today, timezone } = model;
  const [area, choose] = useState('');
  const [year, turn] = useState(Number(today.slice(0, 4)));
  const [most, more] = useState(page);
  const rows: Row[] = area
    ? model.decisions.filter((r) => r.payload.areaId === area)
    : model.decisions;
  const all = line(rows, timezone, model.on('reviews'));
  const first = Number((all.at(-1)?.day ?? today).slice(0, 4));
  const inYear = all.filter((e) => e.day.startsWith(String(year)) && e.day <= today);
  const days = [...new Set(inYear.map((e) => e.day))];
  const areas = model.areas.filter((a) => model.decisions.some((r) => r.payload.areaId === a.id));
  const made = inYear.filter((e) => e.kind === 'Decided').length;
  const seen = inYear.filter((e) => e.kind === 'Looked back').length;
  return (
    <section className="stack" aria-label="The year in decisions">
      <div className="line">
        <h2 className="grow">The year in decisions</h2>
        {areas.length > 0 && (
          <label className="line">
            <span className="quiet">Area</span>
            <select value={area} onChange={(e) => choose(e.target.value)}>
              <option value="">All</option>
              {areas.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                </option>
              ))}
            </select>
          </label>
        )}
        <Action disabled={year <= first} onClick={() => turn(year - 1)}>
          {year - 1}
        </Action>
        {year < Number(today.slice(0, 4)) && (
          <Action onClick={() => turn(year + 1)}>{year + 1}</Action>
        )}
      </div>
      <p className="finding">
        {made || seen
          ? `${year}: ${made} ${made === 1 ? 'decision' : 'decisions'} made, ${seen} looked back on.`
          : `Nothing was decided in ${year}${area ? ' in this area' : ''}.`}
      </p>
      {days.slice(0, most).map((day: Day) => (
        <Dated key={day} day={day} today={today}>
          <ul className="entries">
            {inYear
              .filter((e) => e.day === day)
              .map((e) => (
                <li key={e.id} className="entry">
                  <button type="button" className="entry-name" onClick={() => open(e.row.id)}>
                    <strong>{e.row.payload.title}</strong>
                    <small>{[e.kind, e.note].filter(Boolean).join(' · ')}</small>
                  </button>
                </li>
              ))}
          </ul>
        </Dated>
      ))}
      {days.length > most && (
        <Action className="start" onClick={() => more(most + page)}>
          Show earlier days
        </Action>
      )}
    </section>
  );
}

/** What the reviews say together. Never about one decision, and never a score. */
export function Back({ model, open }: { model: Model; open: (id: string) => void }) {
  const reviews = model.on('reviews');
  const found = calibrate(model.decisions);
  const needed = calibrationNeed(found);
  const groups = moods(model.decisions);
  return (
    <div className="looking-back">
      {reviews && model.on('confidence') && (
        <section className="stack" aria-label="How sure, how often right">
          <Tip about="decisions.sure" name="how sure you were">
            <h2>How sure, how often it happened</h2>
          </Tip>
          {needed ? (
            <p className="quiet">{needed}</p>
          ) : (
            <Scatter
              label="How sure, how often it happened"
              finding={calibrationWords(found)}
              points={found.levels.map((l) => ({
                id: String(l.sure),
                x: l.sure,
                y: l.share * 100,
                size: l.n,
                label: `${l.n} times`,
                low: l.low * 100,
                high: l.high * 100,
              }))}
              x={{ label: 'How sure', format: percent, min: 50, max: 100 }}
              y={{ label: 'How often it happened', format: percent, min: 0, max: 100 }}
              diagonal="Said and happened alike"
            />
          )}
          {!needed && found.levels.length > 0 && <p className="quiet">“Partly” counts as half.</p>}
        </section>
      )}
      {reviews && (
        <section className="stack" aria-label="Feeling and outcome">
          <h2>How you felt, and how it went</h2>
          {groups.length ? (
            <Figure
              form="moods"
              label="How you felt, and how it went"
              finding={moodWords(groups)}
              after={
                <Rows
                  label="How you felt, and how it went"
                  head={['Feeling', 'Decisions', 'Came as hoped']}
                  rows={() => groups.map((g) => [g.feeling, g.n, percent(g.share * 100)])}
                />
              }
            >
              <div className="stack">
                {groups.map((g) => (
                  <Meter
                    key={g.feeling}
                    label={g.feeling}
                    ratio={g.share}
                    detail={`${percent(g.share * 100)} of ${g.n}`}
                  />
                ))}
              </div>
            </Figure>
          ) : (
            <p className="quiet">
              This needs {enough.feeling} decisions with the same feeling that you looked back on.
            </p>
          )}
        </section>
      )}
      <Line model={model} open={open} />
    </div>
  );
}
