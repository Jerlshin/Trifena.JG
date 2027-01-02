import { entryId } from '@core/data/documents';
import { Tip } from '@core/guide/Tip';
import { isValidLocalDate } from '@shared/dates/localDate';
import { useState } from 'react';
import { Action } from '../../design-system/Primitives';
import { Sheet } from '../../design-system/Surface';
import { type Paper, paperWords, type Row } from './engine';
import type { Travel } from './store';

const usual = ['Passport', 'Identity card', 'Visa', 'Travel insurance', 'Driving licence'];
function PaperForm({
  model,
  row,
  paper,
  done,
}: {
  model: Travel;
  row: Row;
  paper?: Paper;
  done: () => void;
}) {
  const [label, setLabel] = useState(paper?.label ?? '');
  const [until, setUntil] = useState<string>(paper?.until ?? '');
  const [where, setWhere] = useState(paper?.where ?? '');
  const id = paper?.id;
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!label.trim()) return;
        const next: Paper = {
          id: id ?? entryId(),
          label: label.trim(),
          ...(isValidLocalDate(until) ? { until } : {}),
          ...(where.trim() ? { where: where.trim() } : {}),
        };
        const kept = model.change(row, ({ papers = [] }) => ({
          papers: id ? papers.map((p) => (p.id === id ? next : p)) : [...papers, next],
        }));
        if (kept) done();
      }}
    >
      <label className="field">
        Which paper
        <input
          list="paper-names"
          maxLength={60}
          value={label}
          onChange={(e) => setLabel(e.target.value)}
        />
      </label>
      <datalist id="paper-names">
        {usual.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      <label className="field">
        Valid until
        <input type="date" value={until} onChange={(e) => setUntil(e.target.value)} />
      </label>
      <label className="field">
        Where it is kept
        <input
          maxLength={120}
          placeholder="Blue folder, second drawer"
          value={where}
          onChange={(e) => setWhere(e.target.value)}
        />
      </label>
      <p className="quiet">Please leave the number of the document out. It is not needed here.</p>
      <div className="sheet-actions">
        <Action type="submit" tone="primary" disabled={!label.trim()}>
          Save paper
        </Action>
        {paper && (
          <Action
            tone="ghost"
            onClick={() => {
              model.change(
                row,
                ({ papers = [] }) => ({ papers: papers.filter((p) => p.id !== id) }),
                `${paper.label} removed`,
              );
              done();
            }}
          >
            Remove
          </Action>
        )}
      </div>
    </form>
  );
}
export function Papers({ model, row }: { model: Travel; row: Row }) {
  const papers = row.payload.papers ?? [];
  const editable = model.canEdit(row);
  const [open, set] = useState<Paper | 'new'>();
  const { day } = model.stage(row);
  if (!editable && !papers.length) return null;
  return (
    <section aria-label="Papers" className="leaf plain">
      <div className="chapter-line">
        <Tip about="travel.papers" name="papers">
          <h3 className="eyebrow">Papers</h3>
        </Tip>
        {editable && <Action onClick={() => set('new')}>Add paper</Action>}
      </div>
      {papers.length ? (
        <div className="entries">
          {papers.map((p) => {
            const { words, attention } = paperWords(p, row.payload, day);
            const said = (
              <>
                <strong>{p.label}</strong>
                {words && <small data-attention={attention}>{words}</small>}
                {p.where && <small>{p.where}</small>}
              </>
            );
            return (
              <div key={p.id} className="entry paper-line">
                {editable ? (
                  <button type="button" className="entry-name" onClick={() => set(p)}>
                    {said}
                  </button>
                ) : (
                  <span className="entry-name">{said}</span>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <p className="quiet">
          Passport, visa, insurance: when they run out and where they are kept.
        </p>
      )}
      {open && (
        <Sheet
          stowable
          title={open === 'new' ? 'Add paper' : open.label}
          close={() => set(undefined)}
        >
          <PaperForm
            model={model}
            row={row}
            paper={open === 'new' ? undefined : open}
            done={() => set(undefined)}
          />
        </Sheet>
      )}
    </section>
  );
}
