import { Totals } from '@core/ui/Sharing';
import { addDaysLocalDate as add, formatLocalDate } from '@shared/dates/localDate';
import type { WidgetSize } from '@shared/schemas/base';
import { Action } from '../../design-system/Primitives';
import { Tick } from '../../design-system/Tick';
import { Compose } from './Compose';
import { details } from './Entry';
import { byTime, daysOf, isLate, isOpen, type Row, sheet, soon, span, upcoming } from './engine';
import { dayName } from './parse';
import { count, type Model, useTasks } from './useTasks';

function Card({ item, model }: { item: Row; model: Model }) {
  const t = item.payload;
  const note = details(t, model, { dated: t.due !== model.today });
  return (
    <div className="line one-row task-card">
      <Tick
        label={`Complete ${t.title}`}
        on={!isOpen(t)}
        disabled={!model.mayFinish(item)}
        set={(on) => void model.move(item, on ? 'Done' : 'Inbox')}
      />
      <button
        type="button"
        className="task-link"
        onClick={() => model.navigate(`/p/tasks/item/${item.id}`)}
      >
        <strong>{t.title}</strong>
        {note && <span className="quiet">{note}</span>}
      </button>
      {t.assignee && model.circle && (
        <span className="pill shared">{model.nameOf(t.assignee) ?? 'Someone who left'}</span>
      )}
    </div>
  );
}
/** Whether some came in no order, from before tasks carried the day they want to be seen. */
const mixed = ({ whole, items }: Model) =>
  !whole && items.some(({ payload }) => !payload.soon && soon(payload));
/** How many are left, honest about a dashboard that only has the next few. */
function left(n: number, model: Model) {
  const { whole, items } = model;
  return mixed(model) || (!whole && items.length >= 8 && n >= items.length)
    ? `${n} or more`
    : `${n}`;
}

export default function Widget({
  config,
  size = '2x1',
}: {
  config?: Record<string, unknown>;
  size?: WidgetSize;
} = {}) {
  const model = useTasks();
  if (model.scope === 'summary_only') return <Totals plugin="tasks" />;
  const { lowBattery } = model.context('tasks');
  const tag =
    typeof config?.filter === 'string' && config.filter
      ? config.filter.replace(/^#/, '').toLowerCase()
      : '';
  const title =
    typeof config?.label === 'string' && config.label ? config.label : 'Today’s Top Focus';
  const rows = tag ? model.items.filter((i) => i.payload.tags.includes(tag)) : model.items;
  const { now, carried, doing } = sheet(rows, model.today);
  const today = [...carried, ...now].sort(
    (a, b) =>
      Number(isLate(b.payload, model.today)) - Number(isLate(a.payload, model.today)) ||
      byTime(a, b),
  );
  const goto = () => model.navigate('/p/tasks');
  const head = (
    <>
      <span className="eyebrow">Focus</span>
      <h2>{title}</h2>
    </>
  );

  if (size === '1x1')
    return (
      <div className="widget stack">
        {head}
        <p className="task-count">
          <strong>{left(today.length, model)}</strong>
          <span className="quiet">
            {today.length ? 'left today' : 'left today. The sheet is yours.'}
          </span>
        </p>
        <Action onClick={goto}>Open tasks</Action>
      </div>
    );
  if (size === '4x1' || size === '4x2') {
    const days = Array.from({ length: 7 }, (_, i) => add(model.today, i));
    const most = size === '4x1' ? 1 : 4;
    return (
      <div className="widget stack">
        {head}
        <ul className="task-week-days">
          {days.map((day, i) => {
            // Yesterday's rest stands with today, where it has to be decided about.
            const here = i
              ? rows.filter((r) => daysOf(r.payload, day, day).length).sort(byTime)
              : today;
            const minutes = here.reduce((n, r) => n + (r.payload.estimateMins ?? 0), 0);
            return (
              <li key={day} data-today={!i}>
                <strong>
                  {i ? formatLocalDate(day, undefined, { weekday: 'short' }) : 'Today'}
                </strong>
                <small className="quiet">
                  {here.length ? count(here.length) : 'Free'}
                  {minutes > 0 && model.on('estimates') && ` · ${span(minutes)}`}
                </small>
                {here.slice(0, most).map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    className="task-link"
                    onClick={() => model.navigate(`/p/tasks/item/${r.id}`)}
                  >
                    {r.payload.title}
                  </button>
                ))}
                {here.length > most && (
                  <small className="quiet">and {here.length - most} more</small>
                )}
              </li>
            );
          })}
        </ul>
        {(mixed(model) || (!model.whole && model.items.length >= 8)) && (
          <p className="quiet">
            Made from {mixed(model) ? '' : 'the next '}
            {count(model.items.length)}. Tasks has all of them.
          </p>
        )}
        <Action onClick={goto}>Open tasks</Action>
      </div>
    );
  }
  const room = size === '2x2' ? (lowBattery ? 3 : 6) : lowBattery ? 1 : 2;
  const list = today.length ? today : doing;
  const next = list.length ? undefined : upcoming(rows, model.today)[0];
  return (
    <div className="widget stack">
      {head}
      {list.length ? (
        <div>
          {list.slice(0, room).map((i) => (
            <Card key={i.id} item={i} model={model} />
          ))}
        </div>
      ) : (
        <p className="quiet">
          Nothing due. The sheet is yours.
          {next?.payload.due &&
            ` Next is “${next.payload.title}”, ${dayName(next.payload.from ?? next.payload.due, model.today)}.`}
        </p>
      )}
      {list.length > room && (
        <p className="quiet">
          {left(list.length, model)} in all{today.length ? ' for today' : ''}.
        </p>
      )}
      <Compose model={model} />
      <Action onClick={goto}>Open tasks</Action>
    </div>
  );
}
