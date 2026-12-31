import type { Item, useItems } from '@core/data/items';
import { useRows } from '@core/data/useRows';
import { addressOf } from '@core/links/address';
import { Related } from '@core/links/Related';
import { useShellStore } from '@core/state/shellStore';
import { useEffect, useRef, useState } from 'react';
import { Action } from '../../design-system/Primitives';
import { Comments, Sharing } from './Sharing';

type Model<T> = ReturnType<typeof useItems<T>>;

/**
 * The record a page has open, always the latest copy. Search, links and QR labels open it too. An
 * address may name a record that is not loaded yet, so that one is asked for by itself. `missing`
 * says it does not exist any more. Another record is never shown in its place.
 */
export function useOpenRecord<T>(
  {
    items,
    deleted,
    focus,
    visit,
    whole,
    repo,
    path,
  }: Pick<Model<T>, 'items' | 'deleted' | 'focus' | 'visit' | 'whole' | 'repo' | 'path'>,
  plugin: string,
) {
  const [id, choose] = useState<string>();
  const seen = useRef('');
  const wanted = focus?.pluginId === plugin ? focus.id : undefined;
  useEffect(() => {
    if (!wanted || seen.current === `${visit} ${wanted}`) return;
    seen.current = `${visit} ${wanted}`;
    choose(wanted);
  }, [wanted, visit]);
  const here = items.find((i) => i.id === id);
  const binned = deleted.some((i) => i.id === id);
  const { rows, settled } = useRows<Item<T>>(
    repo,
    id && !here && !whole && !binned ? path : '',
    { id: id ?? '' },
    1,
  );
  const alone = rows?.find((r) => r.id === id && !r.deletedAt);
  const active = id ? (here ?? alone) : undefined;
  return {
    active,
    open: choose,
    missing: !!id && !active && (binned || whole || settled),
  };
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
  const { pushToast } = useShellStore.getState();
  // Only people who can open the record see anything there, so a private one gets no such button.
  const reach = !!model.space.circle || item.shared;
  const copy = () =>
    void navigator.clipboard.writeText(addressOf(model.space, plugin, item.id)).then(
      () => pushToast({ message: 'Link copied. It opens only for people who can see this.' }),
      () => pushToast({ message: 'The link could not be copied.', tone: 'warning' }),
    );
  return (
    <>
      <Related id={item.id} pluginId={plugin} />
      {editable && sharing && <Sharing item={item} edit={(next) => void model.edit(item, next)} />}
      {(model.space.circle || item.shared) && <Comments item={item} plugin={plugin} />}
      {(editable || reach) && (
        <div className="sheet-actions">
          {editable && edit && <Action onClick={edit}>Edit</Action>}
          {reach && <Action onClick={copy}>Copy link</Action>}
          {editable && (
            <Action
              tone="ghost"
              onClick={() => {
                close();
                model.trash(item);
              }}
            >
              Move to Trash
            </Action>
          )}
        </div>
      )}
    </>
  );
}
