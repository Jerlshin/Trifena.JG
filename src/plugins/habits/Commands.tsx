import { Command } from 'cmdk';
import { scheduled } from './engine';
import { tapOf } from './Row';
import { useDay, useHabits } from './useHabits';

export default function Commands({ close }: { close: () => void }) {
  const today = useDay();
  const model = useHabits(today);
  const asks = model.canLog ? model.active.filter((h) => scheduled(h.payload, today)) : [];
  if (!asks.length) return null;
  return (
    <Command.Group heading="Check in today">
      {asks.map((h) => {
        const kept = model.pointOf(h, today).credit === 1;
        const { label, adds } = tapOf(h, today);
        return (
          <Command.Item
            key={h.id}
            value={`check-in ${h.payload.title} ${h.id}`}
            onSelect={() => {
              model.press(h, today);
              close();
            }}
          >
            {kept && !adds ? `Uncheck ${h.payload.title}` : label}
          </Command.Item>
        );
      })}
    </Command.Group>
  );
}
