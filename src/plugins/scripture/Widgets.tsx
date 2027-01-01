import type { Item } from '@core/data/items';
import { everyItem } from '@core/plugins/live';
import { useShellStore } from '@core/state/shellStore';
import { Check, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Crest } from '../../design-system/Crest';
import { Meter } from '../../design-system/Figures';
import { Action } from '../../design-system/Primitives';
import { Sheet } from '../../design-system/Surface';
import {
  dailyCursor,
  dailyVerse,
  type Entry,
  isPlan,
  isVerse,
  label,
  type Plan,
  portionLabel,
  type Verse,
} from './engine';
import { Edition, KeepVerse } from './Keep';
import { useWidgetDesk } from './store';

type WidgetDesk = ReturnType<typeof useWidgetDesk>;

const day = 86_400_000;
interface Found {
  plan?: Item<Plan>;
  /** Null when nothing has been kept yet. */
  verse: Item<Verse> | null;
}
/**
 * What the first records do not say: a plan from before plans had a day to sort by, and a verse of
 * one's own. A short list is read once in full, and answers both. In a long one a plan costs one
 * read, and so does the verse, whose place in the list is the same all day on every device.
 */
function useFound(
  model: WidgetDesk,
  wanted: { plan: boolean; verse: 'yes' | 'no' | 'without a plan' },
): Found | undefined {
  const { repo, path, uid, today, ctx, ready } = model;
  const [found, set] = useState<Found>();
  useEffect(() => {
    if (!ready || (!wanted.plan && wanted.verse === 'no')) return;
    let live = true;
    const ask = <T extends Entry>(kind: T['kind'], size: number, after?: string) =>
      repo.page<Item<T>>(path, { 'payload.kind': kind, deletedAt: null }, after, size, day);
    const goOn = (plans: Item<Plan>[]) =>
      plans.find((p) => !p.payload.paused && !model.placeOf(p).over);
    const pick = async (): Promise<Found> => {
      // The totals of the dashboard ask for a short list too, and both share one answer.
      const all = await everyItem<Item<Entry>>(ctx, 'scripture').catch(() => undefined);
      if (all)
        return {
          plan: goOn(all.filter(isPlan)),
          verse: dailyVerse(all.filter(isVerse), today) ?? null,
        };
      const plan = wanted.plan ? goOn(await ask<Plan>('plan', 4)) : undefined;
      if (wanted.verse === 'no' || (plan && wanted.verse !== 'yes')) return { plan, verse: null };
      const [verse = (await ask<Verse>('verse', 1))[0]] = await ask<Verse>(
        'verse',
        1,
        dailyCursor(uid, today),
      );
      return { plan, verse: verse ?? null };
    };
    void pick().then(
      (answer) => live && set(answer),
      () => live && set({ verse: null }),
    );
    return () => {
      live = false;
    };
  }, [repo, path, uid, today, ready, wanted.plan, wanted.verse]);
  return found;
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
      <strong className="own-verse-name">
        {label(v)}
        <Edition name={v.translation} />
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

/** Written straight onto the sky over Home: a verse of one's own, or the blessing of the hour. */
function Sky({ blessing }: { blessing: string }) {
  const model = useWidgetDesk();
  const plans = model.on('plans');
  const first = plans ? model.current : undefined;
  const found = useFound(model, { plan: plans && !first, verse: 'yes' });
  if (!found) return <p className="sr-only">Turning the page…</p>;
  const plan = first ?? (plans ? found.plan : undefined);
  const v = found.verse?.payload;
  const words = v?.text?.trim() || v?.reflections?.at(-1)?.text.trim() || v?.body?.trim();
  const next = plan && model.placeOf(plan).next;
  const mayRead =
    plan && model.own && (model.canEdit(plan) || (model.circle && model.canAdd)) && next;
  return (
    <>
      {v ? (
        <figure className="daily-verse" data-long={(words && words.length > 150) || undefined}>
          <h2 className="sr-only">
            {model.space.circle ? 'A verse from our circle' : 'A verse you kept'}
          </h2>
          {words ? (
            <blockquote dir="auto">
              {words.slice(0, 340)}
              {words.length > 340 && '…'}
            </blockquote>
          ) : (
            <p className="blessing">{label(v)}</p>
          )}
          <figcaption>
            <span className="own-verse-name">
              {words && label(v)}
              <Edition name={v.translation} />
            </span>
            <button
              type="button"
              className="reflect-on"
              onClick={() =>
                found.verse && model.jump({ id: found.verse.id, pluginId: 'scripture' })
              }
            >
              Reflect
            </button>
          </figcaption>
        </figure>
      ) : (
        <p className="blessing">{blessing}</p>
      )}
      {!v && model.canAdd && (
        <p className="next-portion">
          <button
            type="button"
            className="portion-next"
            onClick={() => useShellStore.getState().setQuickCaptureOpen(true, 'scripture')}
          >
            <Plus size={16} aria-hidden="true" />
            <strong>Keep a verse here</strong>
          </button>
        </p>
      )}
      {plan && next && (
        <p className="next-portion">
          <button
            type="button"
            className="portion-next"
            onClick={() => model.jump({ id: plan.id, pluginId: 'scripture' })}
          >
            <small>Next to read</small>
            <strong>{portionLabel(next)}</strong>
          </button>
          {mayRead && (
            <Action aria-label={`Done: ${portionLabel(next)}`} onClick={() => model.finish(plan)}>
              <Check size={17} aria-hidden="true" />
              Done
            </Action>
          )}
        </p>
      )}
    </>
  );
}

/** Small: the portion to read. Large: a verse of one's own. Each falls back to the other. */
export function Daily({ size, config }: { size?: string; config?: Record<string, unknown> }) {
  return config?.sky ? <Sky blessing={String(config.blessing ?? '')} /> : <Card size={size} />;
}
function Card({ size = '2x1' }: { size?: string }) {
  const model = useWidgetDesk();
  const [adding, add] = useState(false);
  const large = size === '2x2' || size === '4x2';
  const first = model.on('plans') ? model.current : undefined;
  const found = useFound(model, {
    plan: model.on('plans') && !large && !first,
    verse: large ? 'yes' : first ? 'no' : 'without a plan',
  });
  const verse = found ? found.verse : undefined;
  const plan = first ?? (model.on('plans') ? found?.plan : undefined);
  const portion = !large || verse === null ? plan : undefined;
  return (
    <div className="widget stack">
      <Crest
        kicker={model.space.circle ? 'From our circle' : 'Today'}
        title={portion ? 'Your next reading' : 'A verse you kept'}
        door="Open scripture"
        go={() => model.navigate('/p/scripture')}
      />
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
  const wanted = model.on('plans');
  const found = useFound(model, { plan: wanted && !model.current, verse: 'no' });
  const plan = wanted ? (model.current ?? found?.plan) : undefined;
  return (
    <div className="widget stack">
      <Crest
        kicker="Scripture"
        title="Reading Plan"
        door="Open scripture"
        go={() => model.navigate('/p/scripture')}
      />
      {plan ? (
        <Portion model={model} item={plan} meter={size !== '1x1'} />
      ) : (
        <p className="quiet">
          {model.on('plans')
            ? 'Start a plan and its next portion waits here.'
            : 'Reading plans are switched off in Scripture.'}
        </p>
      )}
    </div>
  );
}
