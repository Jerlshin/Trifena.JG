import { Totals } from '@core/ui/Sharing';
import type { WidgetSize } from '@shared/schemas/base';
import { Crest } from '../../design-system/Crest';
import { Meter } from '../../design-system/Figures';
import {
  isCounted,
  isKept,
  pace,
  percent,
  ratio,
  remaining,
  soon,
  stampedOn,
  standing,
} from './engine';
import { Hill, shareOf } from './Hill';
import { Line } from './Horizons';
import { short } from './Path';
import { isPast, type Reading, type Row } from './reading';
import { type Model, useGoals, useStandings } from './useGoals';

/** What a goal wants next: a milestone or its own date. A review waits until the page is open. */
function nextWords(row: Row, model: Model) {
  const { payload: goal } = row;
  const [m] = goal.milestones
    .filter((x) => !x.done && x.due)
    .sort((a, b) => (a.due ?? '').localeCompare(b.due ?? ''));
  return model.parts.milestones && m?.due && (!goal.due || m.due < goal.due)
    ? `Next: ${m.title}, ${short(m.due)}`
    : goal.due
      ? remaining(goal, model.today)
      : '';
}
/** How far one goal is, with the day of its number where that is not today. */
function Far({
  model,
  row,
  reading,
  next,
}: {
  model: Model;
  row: Row;
  reading: Reading | undefined;
  /** Also say what comes next. */
  next?: boolean;
}) {
  const { payload: goal } = row;
  const { today, zone, c } = model;
  const on = stampedOn(goal, zone);
  const live = reading?.how === 'live';
  const value = reading?.value ?? goal.progress.value;
  // A number that was never read is not zero, and last week's says nothing about this one.
  const known = live || !goal.metric || (!!on && !isPast(c, goal, today));
  const old = !!goal.metric && !!reading && !live && on && on < today;
  return (
    <div className="ascent" data-lead={next || undefined}>
      {next && (
        <Hill
          as="tile"
          goal={goal}
          share={shareOf(goal, known ? value : undefined, today)}
          stones={model.parts.milestones}
        />
      )}
      {known ? (
        <Meter
          label={goal.title}
          ratio={ratio(goal, value)}
          expected={isCounted(goal) && !isKept(goal) ? pace(goal, today) : undefined}
          detail={isKept(goal) ? standing(goal, value) : `${percent(goal, value)}%`}
        />
      ) : (
        <p>{goal.title}</p>
      )}
      <p className="quiet">
        {[
          known
            ? !isKept(goal) && standing(goal, value)
            : reading
              ? 'No number yet'
              : 'Reading the latest number…',
          known && old && `as of ${short(on)}`,
          next && nextWords(row, model),
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
    </div>
  );
}

export function Widget({
  size = '2x1',
  config,
}: {
  size?: WidgetSize;
  config?: Record<string, unknown>;
} = {}) {
  const text = (name: string) =>
    typeof config?.[name] === 'string' ? (config[name] as string) : '';
  const model = useGoals();
  const word = text('filter').replace(/^#/, '').trim().toLowerCase();
  const line = size === '4x1' || size === '4x2';
  const most = size === '1x1' ? 1 : size === '2x1' || size === '2x2' ? 3 : size === '4x1' ? 3 : 6;
  const all = model.items
    .filter(({ payload: g }) => g.state === 'Active' && (!word || g.tags.includes(word)))
    .sort(
      (a, b) =>
        (soon(a.payload) ?? '9999').localeCompare(soon(b.payload) ?? '9999') ||
        a.payload.title.localeCompare(b.payload.title),
    );
  const shown = all.slice(0, most);
  const lookup = useStandings(model, model.scope === 'summary_only' ? [] : shown);
  if (model.scope === 'summary_only') return <Totals plugin="goals" />;
  const heading = text('label') || (size === '1x1' ? 'Next Goal' : 'Active Goals');
  return (
    <div className="widget stack">
      <Crest title={heading} door="Open goals" go={() => model.navigate('/p/goals')} />
      {!shown.length ? (
        <p className="quiet">
          {model.whole || !model.items.length
            ? 'Name one thing you are moving toward.'
            : 'Your goals are still arriving. Goals has them all.'}
        </p>
      ) : line ? (
        <Line
          model={model}
          rows={shown}
          lookup={lookup}
          open={(id) => model.jump({ id, pluginId: 'goals' })}
          table={false}
          sorted={false}
        />
      ) : (
        shown.map((row, i) => (
          <Far
            key={row.id}
            model={model}
            row={row}
            reading={lookup(row)}
            next={size === '1x1' || (size === '2x1' && !i)}
          />
        ))
      )}
    </div>
  );
}
