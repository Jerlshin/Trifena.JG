import type { Item } from '@core/data/items';
import { useRows } from '@core/data/useRows';
import { everyItem } from '@core/plugins/live';
import { useEffect, useState } from 'react';
import { Meter } from '../../design-system/Figures';
import { Action } from '../../design-system/Primitives';
import { Sheet } from '../../design-system/Surface';
import {
  dailyCursor,
  dailyVerse,
  type Entry,
  isVerse,
  label,
  type Plan,
  portionLabel,
  type Verse,
} from './engine';
import { KeepVerse } from './Keep';
import { useWidgetDesk } from './store';

type WidgetDesk = ReturnType<typeof useWidgetDesk>;

/** The plan to go on with. Plans from before they were dated are asked for by themselves. */
function useCurrent(model: WidgetDesk): Item<Plan> | undefined {
  const { current, whole, ready, repo, path } = model;
  const { rows } = useRows<Item<Plan>>(
    repo,
    model.on('plans') && ready && !current && !whole ? path : '',
    { 'payload.kind': 'plan', deletedAt: null },
    4,
  );
  if (!model.on('plans')) return undefined;
  return current ?? rows?.find((p) => !p.payload.paused && !model.placeOf(p).over);
}
const day = 86_400_000;
/**
 * One verse a day. With the whole collection on this device each has its turn. Otherwise one read
 * picks a place in it, and the same person sees the same verse all day on every device.
 */
function useVerse(model: WidgetDesk, wanted: boolean): Item<Verse> | null | undefined {
  const { repo, path, uid, today, ctx, ready } = model;
  const [verse, set] = useState<Item<Verse> | null>();
  useEffect(() => {
    if (!wanted || !ready) return;
    let live = true;
    const filter = { 'payload.kind': 'verse', deletedAt: null };
    const one = (after?: string) => repo.page<Item<Verse>>(path, filter, after, 1, day);
    void everyItem<Item<Entry>>(ctx, 'scripture')
      .then(
        (all) => dailyVerse(all.filter(isVerse), today),
        async () => (await one(dailyCursor(uid, today)))[0] ?? (await one())[0],
      )
      .then(
        (found) => live && set(found ?? null),
        () => live && set(null),
      );
    return () => {
      live = false;
    };
  }, [repo, path, uid, today, wanted, ready]);
  return verse;
}

function Portion({ model, item, meter }: { model: WidgetDesk; item: Item<Plan>; meter: boolean }) {
  const place = model.placeOf(item);
  const count = `${place.done} of ${place.parts.length}`;
  const mayRead = model.own && (model.canEdit(item) || (model.circle && model.canAdd));
  return (
    <>
      <strong className="widget-portion">{portionLabel(place.next)}</strong>
      {meter ? (
        <Meter
          label={item.payload.title}
          ratio={place.done / Math.max(1, place.parts.length)}
          detail={count}
        />
      ) : (
        <span className="quiet">
          {item.payload.title} · {count}
        </span>
      )}
      <div className="line">
        {mayRead && (
          <Action
            tone="tonal"
            aria-label={`Done: ${portionLabel(place.next)}`}
            onClick={() => model.finish(item)}
          >
            Done
          </Action>
        )}
        <Action onClick={() => model.navigate('/p/scripture')}>Open scripture</Action>
      </div>
    </>
  );
}
function OwnVerse({ model, verse }: { model: WidgetDesk; verse: Item<Verse> }) {
  const v = verse.payload;
  const thought = v.reflections?.at(-1)?.text || v.body;
  return (
    <>
      {v.text && (
        <blockquote className="passage" dir="auto">
          {v.text.slice(0, 420)}
          {v.text.length > 420 && '…'}
        </blockquote>
      )}
      <strong>
        {label(v)}
        {v.translation && <span className="quiet"> · {v.translation}</span>}
      </strong>
      {!v.text && thought && (
        <p className="quiet" dir="auto">
          {thought.slice(0, 240)}
        </p>
      )}
      <Action className="start" onClick={() => model.jump({ id: verse.id, pluginId: 'scripture' })}>
        Reflect
      </Action>
    </>
  );
}

/** Small: the portion to read. Large: a verse of one's own. Each falls back to the other. */
export function Daily({ size = '2x1' }: { size?: string }) {
  const model = useWidgetDesk();
  const [adding, add] = useState(false);
  const plan = useCurrent(model);
  const large = size === '2x2' || size === '4x2';
  const verse = useVerse(model, large || (model.ready && !plan));
  const portion = !large || verse === null ? plan : undefined;
  return (
    <div className="widget stack">
      <span className="eyebrow">{model.space.circle ? 'From our circle' : 'Today'}</span>
      <h2>{portion ? 'Your next reading' : 'A verse you kept'}</h2>
      {portion ? (
        <Portion model={model} item={portion} meter={size !== '1x1'} />
      ) : verse ? (
        <OwnVerse model={model} verse={verse} />
      ) : (
        <>
          <p className="quiet">
            {verse === null
              ? 'The verses you keep will take turns here, one each day.'
              : 'Turning the page…'}
          </p>
          {verse === null && model.canAdd && (
            <Action tone="primary" className="start" onClick={() => add(true)}>
              Keep a verse
            </Action>
          )}
        </>
      )}
      {adding && (
        <Sheet stowable title="Keep a verse" close={() => add(false)}>
          <KeepVerse model={model} done={() => model.navigate('/p/scripture')} />
        </Sheet>
      )}
    </div>
  );
}
export function Reading({ size = '1x1' }: { size?: string }) {
  const model = useWidgetDesk();
  const plan = useCurrent(model);
  return (
    <div className="widget stack">
      <span className="eyebrow">Scripture</span>
      <h2>Reading Plan</h2>
      {plan ? (
        <Portion model={model} item={plan} meter={size !== '1x1'} />
      ) : (
        <>
          <p className="quiet">
            {model.on('plans')
              ? 'Start a plan and its next portion waits here.'
              : 'Reading plans are switched off in Scripture.'}
          </p>
          <Action onClick={() => model.navigate('/p/scripture')}>Open scripture</Action>
        </>
      )}
    </div>
  );
}
