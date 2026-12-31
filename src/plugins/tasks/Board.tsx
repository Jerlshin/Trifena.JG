import { Movable, Sort } from '@core/ui/Sort';
import { useDroppable } from '@dnd-kit/core';
import { Entry, type RowProps } from './Entry';
import { byImportance, changes, type Row, type Stage, stages, transition } from './engine';
import type { Model } from './useTasks';

type Shared = Omit<RowProps, 'item' | 'next' | 'children'>;
const newest = (a: Row, b: Row) =>
  (b.payload.doneOn ?? b.updatedAt).localeCompare(a.payload.doneOn ?? a.updatedAt);

function Lane({ stage, rows, shared }: { stage: Stage; rows: Row[]; shared: Shared }) {
  const { setNodeRef, isOver } = useDroppable({ id: stage });
  return (
    <section
      ref={setNodeRef}
      className="lane"
      data-stage={stage}
      data-over={isOver}
      aria-label={`${stage} lane`}
    >
      <h2>
        {stage} <span className="quiet">{rows.length}</span>
      </h2>
      {rows.slice(0, stage === 'Done' ? 20 : 100).map((i) => (
        <Movable enabled={shared.model.canEdit(i)} id={i.id} key={i.id} label={i.payload.title}>
          <Entry {...shared} item={i} dated next={stage === 'Inbox' ? 'Doing' : undefined} />
        </Movable>
      ))}
      {stage === 'Done' && rows.length > 20 && (
        <p className="quiet">The newest 20. The Logbook has all of them.</p>
      )}
      {rows.length === 0 && <p className="quiet">Nothing here. Drag a card in, or let it be.</p>}
    </section>
  );
}
export function Board({
  rows: found,
  model,
  shared,
}: {
  rows: Row[];
  model: Model;
  shared: Shared;
}) {
  // In the order they are seen, so that before and after mean what they look like.
  const rows = [...found].sort(byImportance);
  const ids = [...rows.map((i) => i.id), ...stages];
  const lane = (stage: Stage) =>
    rows.filter((r) => r.payload.stage === stage).sort(stage === 'Done' ? newest : byImportance);
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling region needs keyboard focus
    <section className="lanes" aria-label="Board" tabIndex={0}>
      <Sort
        ids={ids}
        drop={(from, to) => {
          const row = rows[from];
          const dest = rows[to];
          const stage = dest?.payload.stage ?? stages[to - rows.length];
          if (!row || !stage) return;
          const t = row.payload;
          const next = transition(t, stage, model.today, model.circle ? model.uid : undefined);
          if (dest && stage !== 'Done') {
            next.priority = dest.payload.priority;
            next.rank = dest.payload.rank + (from < to ? 1 : -1);
          }
          const patch = changes(t, next);
          if (Object.keys(patch).length)
            model.update(row, patch, stage !== t.stage ? `Moved to ${stage}.` : undefined);
        }}
      >
        {stages.map((stage) => (
          <Lane key={stage} stage={stage} rows={lane(stage)} shared={shared} />
        ))}
      </Sort>
    </section>
  );
}
