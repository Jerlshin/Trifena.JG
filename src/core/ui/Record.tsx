import type { Item, useItems } from '@core/data/items';
import { Related } from '@core/links/Related';
import { useEffect, useRef, useState } from 'react';
import { Action } from '../../design-system/Primitives';
import { Comments, Sharing } from './Sharing';

type Model<T> = ReturnType<typeof useItems<T>>;

/** The record a page has open, always the latest copy. Search, links and QR labels open it too. */
export function useOpenRecord<T>(
  { items, focus, visit }: Pick<Model<T>, 'items' | 'focus' | 'visit'>,
  plugin: string,
) {
  const [id, open] = useState<string>();
  const seen = useRef('');
  const wanted = focus?.pluginId === plugin ? focus.id : undefined;
  const present = items.some((i) => i.id === wanted);
  useEffect(() => {
    if (!wanted || !present || seen.current === `${visit} ${wanted}`) return;
    seen.current = `${visit} ${wanted}`;
    open(wanted);
  }, [wanted, present, visit]);
  return { active: items.find((i) => i.id === id), open };
}
/** How every record ends: what it touches, who sees it, what was said, and the way out. */
export function RecordFoot<T>({
  model,
  item,
  plugin,
  sharing = true,
  edit,
  close,
}: {
  model: Pick<Model<T>, 'canEdit' | 'edit' | 'trash' | 'space'>;
  item: Item<T>;
  plugin: string;
  sharing?: boolean;
  edit?: () => void;
  close: () => void;
}) {
  const editable = model.canEdit(item);
  return (
    <>
      <Related id={item.id} pluginId={plugin} />
      {editable && sharing && <Sharing item={item} edit={(next) => void model.edit(item, next)} />}
      {(model.space.circle || item.shared) && <Comments item={item} plugin={plugin} />}
      {editable && (
        <div className="sheet-actions">
          {edit && <Action onClick={edit}>Edit</Action>}
          <Action
            tone="ghost"
            onClick={() => {
              close();
              model.trash(item);
            }}
          >
            Move to Trash
          </Action>
        </div>
      )}
    </>
  );
}
