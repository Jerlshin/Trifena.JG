import { type Item, makeItem } from '@core/data/items';
import { Meter } from '@core/ui/Figures';
import { Empty, Sheet, Tabs } from '@core/ui/Surface';
import { addDaysLocalDate as addDays, formatLocalDate as format } from '@shared/dates/localDate';
import { useEffect, useMemo, useState } from 'react';
import {
  type Canon,
  canonOf,
  type Entry,
  isPlan,
  type Plan,
  portionLabel,
  portions,
} from './engine';
import { type Model, useCanon, useScripture } from './Verses';

const gospels = ['MAT', 'MRK', 'LUK', 'JHN'];
const letters = ['ACT', 'ROM', '1CO', '2CO', 'GAL', 'EPH', 'PHP', 'COL', '1TH', '2TH'].concat([
  '1TI',
  '2TI',
  'TIT',
  'PHM',
  'HEB',
  'JAS',
  '1PE',
  '2PE',
  '1JN',
  '2JN',
  '3JN',
  'JUD',
  'REV',
]);
const presets: { title: string; books: string[] | null; days: number }[] = [
  { title: 'The four Gospels', books: gospels, days: 40 },
  { title: 'Psalms in a month', books: ['PSA'], days: 30 },
  { title: 'Proverbs, one a day', books: ['PRO'], days: 31 },
  { title: 'New Testament', books: [...gospels, ...letters], days: 90 },
  { title: 'The whole Bible', books: null, days: 365 },
];
export function finish(model: Model, item: Item<Plan>) {
  const { payload } = item;
  const membersDone = model.space.circle
    ? { ...(payload.membersDone ?? {}), [model.uid]: payload.done + 1 }
    : payload.membersDone;
  return model.update(
    item as Item<Entry>,
    {
      done: payload.done + 1,
      ...(membersDone ? { membersDone } : {}),
      activity: { ...payload.activity, [model.today]: (payload.activity[model.today] ?? 0) + 1 },
    } as Partial<Entry>,
  );
}
function PlanCard({ item, model }: { item: Item<Plan>; model: Model }) {
  const plan = item.payload;
  const parts = useMemo(() => portions(plan), [plan]);
  const next = parts[plan.done];
  const read = Object.keys(plan.activity).length;
  const left = parts.length - plan.done;
  const already = (plan.activity[model.today] ?? 0) > 0;
  const editable = model.canEdit(item as Item<Entry>);
  return (
    <section className="panel">
      <Meter
        label={plan.title}
        ratio={plan.done / Math.max(1, parts.length)}
        detail={`${plan.done} of ${parts.length}`}
      />
      {model.space.circle && plan.membersDone && Object.keys(plan.membersDone).length > 0 && (
        <div className="chips">
          {Object.entries(plan.membersDone).map(([uid, count]) => {
            const label =
              uid === model.uid
                ? 'You'
                : (model.people.find((m) => m.uid === uid)?.label ?? 'Member');
            return (
              <span key={uid} className="pill shared">
                {label}: {count}/{parts.length}
              </span>
            );
          })}
        </div>
      )}
      {next ? (
        <>
          <span className="quiet">{already ? 'Next, when you are ready' : 'Today’s reading'}</span>
          <strong className="text-xl">{portionLabel(next)}</strong>
          <p className="quiet">
            One reading a day from here finishes around {format(addDays(model.today, left - 1))}.
            The plan waits for you, so there is nothing to catch up on.
          </p>
        </>
      ) : (
        <p>
          Finished, across {read} {read === 1 ? 'day' : 'days'} of reading.
        </p>
      )}
      {editable && (
        <div className="line">
          {next && (
            <button
              type="button"
              className="action primary grow"
              onClick={() => void finish(model, item)}
            >
              Mark as read
            </button>
          )}
          {plan.done > 0 && (
            <button
              type="button"
              className="action"
              onClick={() =>
                void model.update(item as Item<Entry>, { done: plan.done - 1 } as Partial<Entry>)
              }
            >
              Step back
            </button>
          )}
          <button
            type="button"
            className="action"
            aria-label={`Remove ${plan.title}`}
            onClick={() => model.trash(item as Item<Entry>)}
          >
            Remove
          </button>
        </div>
      )}
      {left > 1 && (
        <details>
          <summary>What comes after</summary>
          <ol className="stack tight">
            {parts.slice(plan.done + 1, plan.done + 8).map((p, i) => (
              <li key={portionLabel(p)}>
                {plan.done + i + 2}. {portionLabel(p)}
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}
function NewPlan({ model, done }: { model: Model; done: () => void }) {
  const [canon, choose] = useCanon();
  const all = canonOf(canon);
  const [title, name] = useState(presets[0]?.title ?? '');
  const [books, pick] = useState<string[]>(gospels);
  const [days, last] = useState(40);
  const chapters = all
    .filter((b) => books.includes(b.id))
    .reduce((total, b) => total + b.chapters.length, 0);
  const length = Math.min(days, chapters);
  const sample = useMemo(
    () => portions({ books, days: Math.max(1, days), canon }),
    [books, days, canon],
  );
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        const plan: Plan = {
          kind: 'plan',
          title: title.trim(),
          body: '',
          canon,
          books,
          days: length,
          start: model.today,
          done: 0,
          tags: [],
          links: [],
          activity: {},
        };
        void model.save(makeItem<Entry>(model.uid, plan, !model.mine));
        done();
      }}
    >
      <Tabs
        values={['73 books', '66 books'] as const}
        value={canon === 73 ? '73 books' : '66 books'}
        set={(v) => choose((v === '73 books' ? 73 : 66) as Canon)}
      />
      <div className="chips">
        {presets.map((p) => (
          <button
            type="button"
            className="action"
            key={p.title}
            aria-pressed={title === p.title}
            onClick={() => {
              name(p.title);
              last(p.days);
              pick(p.books ?? all.map((b) => b.id));
            }}
          >
            {p.title}
          </button>
        ))}
      </div>
      <label className="field">
        Plan name
        <input required maxLength={80} value={title} onChange={(e) => name(e.target.value)} />
      </label>
      <label className="field">
        Spread over how many days
        <input
          type="number"
          min={1}
          max={1200}
          value={days || ''}
          onChange={(e) => last(Math.min(1200, Math.max(0, Math.floor(Number(e.target.value)))))}
        />
      </label>
      <details>
        <summary>
          {books.length} {books.length === 1 ? 'book' : 'books'}, {chapters} chapters
        </summary>
        <div className="chips">
          {all.map((b) => (
            <button
              type="button"
              className="action"
              key={b.id}
              aria-pressed={books.includes(b.id)}
              onClick={() =>
                pick(books.includes(b.id) ? books.filter((x) => x !== b.id) : [...books, b.id])
              }
            >
              {b.name}
            </button>
          ))}
        </div>
      </details>
      {sample[0] && days > 0 && (
        <p className="quiet">
          Starts with {portionLabel(sample[0])}
          {sample[1] && `, then ${portionLabel(sample[1])}`}.
        </p>
      )}
      <button
        type="submit"
        className="action primary"
        disabled={!title.trim() || !chapters || days < 1}
      >
        Begin
      </button>
    </form>
  );
}
export function Plans({ model }: { model: Model }) {
  const [adding, add] = useState(false);
  const plans = model.items.filter(isPlan);
  return (
    <>
      {plans.length ? (
        <div className="split">
          {plans.map((p) => (
            <PlanCard key={p.id} item={p} model={model} />
          ))}
        </div>
      ) : (
        <Empty>Read at your own pace. A plan here only moves when you do.</Empty>
      )}
      {model.canAdd && (
        <button type="button" className="action primary" onClick={() => add(true)}>
          New reading plan
        </button>
      )}
      {adding && (
        <Sheet title="New reading plan" close={() => add(false)}>
          <NewPlan model={model} done={() => add(false)} />
        </Sheet>
      )}
    </>
  );
}
export function NextReading() {
  const model = useScripture();
  const { repo, path } = model;
  const [plans, set] = useState<Item<Plan>[]>();
  useEffect(
    () => repo.watch<Item<Plan>>(path, { 'payload.kind': 'plan', deletedAt: null }, set, 5),
    [repo, path],
  );
  const item = plans?.find((p) => p.payload.done < portions(p.payload).length);
  const next = item && portions(item.payload)[item.payload.done];
  return (
    <div className="widget stack">
      <span className="eyebrow">Scripture</span>
      <h2>Reading Plan</h2>
      {item && next ? (
        <>
          <strong>{portionLabel(next)}</strong>
          <span className="quiet">
            {item.payload.title}, {item.payload.done + 1} of {item.payload.days}
          </span>
          {model.canEdit(item as Item<Entry>) && (
            <button type="button" className="action" onClick={() => void finish(model, item)}>
              Mark as read
            </button>
          )}
        </>
      ) : (
        <>
          <p className="quiet">Start a plan and its next portion waits here.</p>
          <button type="button" className="action" onClick={() => model.navigate('/p/scripture')}>
            Open scripture
          </button>
        </>
      )}
    </div>
  );
}
