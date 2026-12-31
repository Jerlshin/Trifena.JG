import type { Item } from '@core/data/items';
import { Command } from 'cmdk';
import { useState } from 'react';
import { Sheet } from '../../design-system/Surface';
import type { Found, Note } from './engine';
import { useFound } from './find';

const most = 20;
/** Any note by its title or by words in its text, without leaving the keyboard. */
export function Jump({
  notes,
  title,
  open,
  close,
}: {
  notes: readonly Item<Note>[];
  title: string;
  open: (id: string) => void;
  close: () => void;
}) {
  const [query, type] = useState('');
  const found = useFound(notes, query);
  const rows: Found[] = query.trim()
    ? (found ?? [])
    : notes.slice(0, most).map((item) => ({ item, score: 0 }));
  return (
    <Sheet title={title} close={close}>
      <Command shouldFilter={false} label={title} className="stack">
        <Command.Input
          autoFocus
          className="input"
          placeholder="A title, or words from the text"
          value={query}
          onValueChange={type}
        />
        <Command.List>
          {found && !rows.length && <Command.Empty>No note has these words.</Command.Empty>}
          {rows.slice(0, most).map(({ item, snippet }) => (
            <Command.Item key={item.id} value={item.id} onSelect={() => open(item.id)}>
              <span className="note-found">
                <strong>{item.payload.title || 'Untitled'}</strong>
                {snippet && <Snippet {...snippet} />}
              </span>
            </Command.Item>
          ))}
        </Command.List>
        {rows.length > most && (
          <p className="quiet">
            The first {most} of {rows.length}. More words narrow it down.
          </p>
        )}
      </Command>
    </Sheet>
  );
}
export function Snippet({ before, hit, after }: { before: string; hit: string; after: string }) {
  return (
    <small className="snippet">
      {before}
      <mark>{hit}</mark>
      {after}
    </small>
  );
}
