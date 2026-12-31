import { entryId } from '@core/data/documents';
import type { LocalDateString as Day } from '@shared/dates/localDate';
import { useState } from 'react';
import { SettledInput } from '../../design-system/Fields';
import { Action } from '../../design-system/Primitives';
import { asPack, lineOf, packingOf, type Row, shortDay, withLine } from './engine';
import type { Travel } from './store';

const longest = 280;
/** What everybody wrote about a day. In a circle each line is signed. */
export function Lines({ model, row, day }: { model: Travel; row: Row; day: Day }) {
  const lines = (row.payload.lines ?? []).filter((l) => l.day === day);
  if (!lines.length) return null;
  return (
    <ul className="stack tight diary-lines">
      {lines.map((l) => (
        <li key={l.id} className="memory">
          {l.text}
          {(model.space.circle || l.by !== model.uid) && (
            <small className="quiet">{model.nameOf(l.by)}</small>
          )}
        </li>
      ))}
    </ul>
  );
}
/** One line a day by each person. Whoever may not change the trip is pointed to its comments. */
export function DiaryLine({
  model,
  row,
  day,
  comment,
}: {
  model: Travel;
  row: Row;
  day: Day;
  comment: () => void;
}) {
  const { uid, stage } = model;
  const today = stage(row).day === day;
  if (!model.canEdit(row)) {
    if (!model.space.circle && !row.shared) return null;
    return (
      <Action className="start" onClick={comment}>
        Leave a comment on this trip
      </Action>
    );
  }
  return (
    <label className="field">
      {today ? 'A line about today' : `A line about ${shortDay(day)}`}
      <SettledInput
        maxLength={longest}
        placeholder="What do you want to remember?"
        value={lineOf(row.payload, day, uid)?.text ?? ''}
        commit={(text) => {
          if (text.trim() === (lineOf(row.payload, day, uid)?.text ?? '')) return;
          model.change(row, (t) => ({ lines: withLine(t, day, uid, text, entryId) }));
        }}
      />
    </label>
  );
}

/** The question for the way home. Its answer waits at the list it belongs to. */
export function NextTime({ model, row }: { model: Travel; row: Row }) {
  const { after = '', title } = row.payload;
  const things = packingOf(row.payload);
  const [target, choose] = useState('');
  const editable = model.canEdit(row);
  if (!editable && !after) return null;
  const pack = model.packs.find((p) => p.id === target);
  return (
    <section className="leaf plain" aria-label="For next time">
      <h3 className="eyebrow">For next time</h3>
      {editable ? (
        <label className="field">
          What would you pack differently?
          <SettledInput
            maxLength={400}
            placeholder="Fewer shoes, a warmer jacket"
            value={after}
            commit={(text) => {
              if (text.trim() !== after) model.change(row, { after: text.trim() || undefined });
            }}
          />
        </label>
      ) : (
        <p>{after}</p>
      )}
      {editable && (after || things.length > 0) && (
        <div className="line">
          <label className="field grow">
            Keep it with
            <select value={target} onChange={(e) => choose(e.target.value)}>
              <option value="">a new list from this trip</option>
              {model.packs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <Action
            tone="tonal"
            disabled={!pack && !things.length}
            onClick={() =>
              model.keepPack(
                pack
                  ? { ...pack, note: after || undefined }
                  : { name: title, things: asPack(things), note: after || undefined },
              )
            }
          >
            Keep for next time
          </Action>
        </div>
      )}
    </section>
  );
}
