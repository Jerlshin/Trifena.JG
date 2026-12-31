import { useSpace } from '@core/connections/Spaces';
import type { BaseDocument } from '@shared/schemas/base';
import { useRef } from 'react';
import { Action } from '../../design-system/Primitives';

/**
 * Records this version cannot read, such as one written by a newer app. They used to vanish without
 * a word. Now they are listed plainly, untouched and still part of every backup.
 */
export function Unreadable({ records }: { records: readonly BaseDocument[] }) {
  if (!records.length) return null;
  const titleOf = (r: BaseDocument) => {
    const { title } = (Reflect.get(r, 'payload') ?? {}) as { title?: unknown };
    return typeof title === 'string' && title ? title : 'Without a title';
  };
  return (
    <details className="disclosure">
      <summary>
        {records.length === 1 ? 'One record' : `${records.length} records`} this version cannot show
      </summary>
      <p>They are safe and part of every backup. Update Trifena on this device to open them.</p>
      <ul className="entries">
        {records.map((r) => (
          <li key={r.id} className="entry">
            <span className="entry-name">
              <strong>{titleOf(r)}</strong>
              <small>Changed {new Date(r.updatedAt).toLocaleDateString()}</small>
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}

/**
 * Said once for every module when an address names a record that is not there. Quiet while the list is
 * still arriving, and about a record that was here a moment ago and has just been deleted.
 */
export function Missing({ pluginId }: { pluginId: string }) {
  const { focus, whole, records, broken, navigate } = useSpace();
  const seen = useRef('');
  const asked = focus?.pluginId === pluginId ? focus.id : undefined;
  const all = [...(records[pluginId] ?? []), ...(broken[pluginId] ?? [])];
  const here = all.some((r) => r.id === asked && !r.deletedAt);
  if (asked && here) seen.current = asked;
  if (!asked || here || !whole[pluginId] || seen.current === asked) return null;
  return (
    <div className="line notice" role="status">
      <span className="grow">
        This record is no longer here. If it was deleted in the last 30 days, it is in Trash.
      </span>
      <Action onClick={() => navigate(`/p/${pluginId}`)}>Close</Action>
    </div>
  );
}
