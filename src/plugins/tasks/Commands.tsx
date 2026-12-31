import { makeItem } from '@core/data/items';
import { Command } from 'cmdk';
import { chips } from './parse';
import { useTasks } from './useTasks';

export default function Commands({ query, close }: { query: string; close: () => void }) {
  const model = useTasks();
  const task = model.parse(query);
  if (!task.title || !model.canAdd) return null;
  return (
    <Command.Item
      value={`capture-task ${query}`}
      onSelect={() => {
        if (model.save(makeItem(model.uid, task, !model.mine))) close();
      }}
    >
      Create task ·{' '}
      {[task.title, ...chips(task, model.today, model.nameOf).map((c) => c.label)].join(' · ')}
    </Command.Item>
  );
}
