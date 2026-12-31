import type { DashboardWidgetDefinition } from '@core/plugins/types';
import { formatLocalDate as format } from '@shared/dates/localDate';
import { Crest } from '../../design-system/Crest';
import { weekDays } from './engine';
import { GroceryRow } from './Groceries';
import { type Model, useHearth, useMeals } from './model';

/** How many rows are still open. A dashboard holds only the first few, and then says so. */
function toBuyWords({
  toBuy,
  whole,
  manifestSize,
}: Pick<Model, 'toBuy' | 'whole'> & { manifestSize: number }) {
  const n = toBuy.length;
  if (!n) return 'Nothing to buy';
  return `${n}${!whole && n >= manifestSize ? ' or more' : ''} to buy`;
}
/** As many as `dashboardQuery` in the manifest asks for. */
const brief = 6;

export function Widget({ size = '2x1' }: { size?: DashboardWidgetDefinition['defaultSize'] }) {
  const model = useHearth();
  const list = model.on('groceries');
  const table = model.on('meals');
  if (!list && !table)
    return (
      <div className="widget stack">
        <Head model={model} title="The kitchen table" />
      </div>
    );
  const words = toBuyWords({ ...model, manifestSize: brief });
  if (size === '1x1')
    return (
      <div className="widget stack">
        <Head model={model} title={list ? words : 'The table'} />
      </div>
    );
  const wide = size === '4x1' || size === '4x2';
  // A week costs one more read, so only the sizes that show it ask for it.
  if (table && (wide || size === '2x2'))
    return (
      <Laid model={model} words={list ? words : undefined} wide={wide} rows={size !== '4x1'} />
    );
  return (
    <div className="widget stack">
      <Head model={model} title={list ? words : 'The table'} />
      {list && <Few model={model} most={size === '2x1' ? 4 : brief} />}
    </div>
  );
}
const Head = ({ model, title }: { model: Model; title: string }) => (
  <Crest kicker="Hearth" title={title} door="Open hearth" go={() => model.navigate('/p/hearth')} />
);
function Few({ model, most }: { model: Model; most: number }) {
  if (!model.toBuy.length)
    return <p className="quiet">The list is clear. Add what the kitchen needs from anywhere.</p>;
  return (
    <div className="linen-list">
      {model.toBuy.slice(0, most).map((item) => (
        <GroceryRow key={item.id} model={model} item={item} />
      ))}
    </div>
  );
}
/** With what stands on the table: tonight, or the evenings of the week. */
function Laid({
  model,
  words,
  wide,
  rows,
}: {
  model: Model;
  words?: string;
  wide: boolean;
  rows: boolean;
}) {
  const { today, weekStart } = model;
  const meals = useMeals(model);
  const [tonight] = meals.on(today, 'dinner');
  const week = weekDays(today, weekStart);
  return (
    <div className="widget stack">
      <Head
        model={model}
        title={tonight ? `Tonight: ${tonight.title}` : 'Nothing planned for tonight'}
      />
      {wide && (
        <ol className="evenings">
          {week.map((day) => {
            const there = meals.on(day, 'dinner');
            return (
              <li key={day} aria-current={day === today ? 'date' : undefined}>
                <small>{format(day, undefined, { weekday: 'short' })}</small>
                <span dir="auto">{there.map((m) => m.title).join(', ') || '–'}</span>
              </li>
            );
          })}
        </ol>
      )}
      {words && <p className="quiet">{words}</p>}
      {words && rows && <Few model={model} most={wide ? 6 : 3} />}
    </div>
  );
}
