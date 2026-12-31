import type { HandoffDraft } from '@core/plugins/types';
import { Action } from '../../design-system/Primitives';
import { Form } from './Editor';
import { groups, scheduled } from './engine';
import { Row } from './Row';
import { useDay, useHabits } from './useHabits';

/** Opened from anywhere: today's habits to tick, or a new one made from another record. */
export function Capture({ onComplete, draft }: { onComplete: () => void; draft?: HandoffDraft }) {
  const today = useDay();
  const model = useHabits(today);
  const asks = model.active.filter((h) => scheduled(h.payload, today));
  // Something named elsewhere becomes a habit. A suggestion without a name asks for a check-in,
  // and where there is nothing to check yet, the first habit begins right here.
  if (model.canAdd && (draft?.title || draft?.links?.length || !model.active.length))
    return <Form model={model} draft={draft} close={onComplete} />;
  const leave = (path: string) => {
    onComplete();
    model.navigate(path);
  };
  if (!asks.length)
    return (
      <Action onClick={() => leave('/p/habits')}>
        {model.active.length ? 'Nothing is planned today. Open habits' : 'Create your first habit'}
      </Action>
    );
  return (
    <div>
      {groups(asks, model.on('anchors') ? model.part : undefined)
        .flatMap((g) => g.rows)
        .map((h) => (
          <Row
            key={h.id}
            h={h}
            d={today}
            model={model}
            open={(x) => leave(`/p/habits/item/${x.id}`)}
            done={onComplete}
          />
        ))}
    </div>
  );
}
