import { Tip } from '@core/guide/Tip';
import { useRoomVerbs } from '@core/layout/instruments';
import type { HandoffDraft } from '@core/plugins/types';
import { ModuleMenu } from '@core/ui/ModuleMenu';
import { useOpenRecord } from '@core/ui/Record';
import { Totals } from '@core/ui/Sharing';
import { formatLocalDate as format } from '@shared/dates/localDate';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Action, Heading } from '../../design-system/Primitives';
import { Empty, Sheet, Tabs } from '../../design-system/Surface';
import { type Horizon, named, reachedOn } from './engine';
import { GoalForm } from './Form';
import { addStep, canNote, GoalPage, useSwipe } from './Goal';
import { byDate, List, Overview } from './Horizons';
import { tick } from './Milestones';
import { askable, isDue, Review } from './Review';
import type { Row } from './reading';
import { useDailyLook, useGoals, useHistory, useKeeping, useKeys, useStandings } from './useGoals';

export { Widget } from './Widget';

export function Capture({ onComplete, draft }: { onComplete: () => void; draft?: HandoffDraft }) {
  return <GoalForm model={useGoals()} draft={draft} done={onComplete} />;
}

const tabs = ['Active', 'Resting', 'Reached', 'Overview'] as const;
type Tab = (typeof tabs)[number];
const nothing = {
  Resting: ['Nothing resting right now.', 'Goals you set down for a while wait here.'],
  Reached: ['Milestones reached stay here.', 'What you reach stays here to look back on.'],
} as const;
const page = 20;

/** The focus goes from one row to the next, as in the other rooms. */
function stepFocus(by: 1 | -1) {
  const rows = [...document.querySelectorAll<HTMLElement>('[data-row]')];
  const at = rows.indexOf(document.activeElement as HTMLElement);
  const next = rows[at < 0 ? (by > 0 ? 0 : rows.length - 1) : at + by];
  next?.focus();
}

/** One question and one field. What is typed becomes the name in the form. */
function First({ begin }: { begin: (title: string) => void }) {
  const [title, name] = useState('');
  return (
    <Empty motif="sprouts">
      <form
        className="stack goal-first"
        onSubmit={(e) => {
          e.preventDefault();
          begin(title.trim());
        }}
      >
        <label className="field">
          <span className="lead">What would you like to be true by the end of the year?</span>
          <input maxLength={140} value={title} onChange={(e) => name(e.target.value)} />
        </label>
        <div className="line">
          <Action type="submit" tone="tonal">
            Set your first goal
          </Action>
        </div>
        <p className="quiet">
          A goal can follow your habits, savings or finished tasks and keep count for you.
        </p>
      </form>
    </Empty>
  );
}

function Turn({
  rows,
  at,
  open,
  back,
}: {
  rows: readonly Row[];
  at: number;
  open: (id: string) => void;
  back?: ReactNode;
}) {
  const [before, here, after] = [rows[at - 1], rows[at], rows[at + 1]];
  if (rows.length < 2 && !back) return null;
  return (
    <nav className="goal-turn" aria-label="From goal to goal">
      {back}
      {rows.length > 1 && here && (
        <>
          <Action
            tone="ghost"
            aria-label="Goal before"
            disabled={!before}
            onClick={() => before && open(before.id)}
          >
            <ChevronLeft size={18} aria-hidden="true" />
          </Action>
          <span className="quiet" aria-live="polite">
            {at + 1} of {rows.length}
            <span className="sr-only">: {here.payload.title}</span>
          </span>
          <Action
            tone="ghost"
            aria-label="Next goal"
            disabled={!after}
            onClick={() => after && open(after.id)}
          >
            <ChevronRight size={18} aria-hidden="true" />
          </Action>
        </>
      )}
    </nav>
  );
}

export default function Goals() {
  const model = useGoals();
  const { items, today, parts, canAdd, space, visit, focus, scope } = model;
  const [adding, add] = useState<{ title?: string }>();
  const [tab, view] = useState<Tab>('Active');
  const [horizon, only] = useState<Horizon>();
  const [find, look] = useState('');
  const [most, more] = useState(page);
  const [editing, edit] = useState(false);
  const [noting, note] = useState(false);
  const [asking, ask] = useState<string[]>();
  const [left, leave] = useState(-1);
  const field = useRef<HTMLInputElement>(null);
  const seeking = useRef(false);
  // The field is there only after the page has turned, and takes the cursor in that same step.
  useLayoutEffect(() => {
    if (!seeking.current) return;
    seeking.current = false;
    field.current?.focus();
  }, [tab]);

  const { active: chosen, open: show, missing } = useOpenRecord(model, 'goals');
  const found = chosen?.payload.state;
  // An address leads to one goal, and its tab comes along.
  useEffect(() => {
    if (found) view(found);
  }, [chosen?.id, visit]);

  const readable = scope !== 'summary_only';
  const word = find.trim().toLocaleLowerCase();
  const fits = ({ payload: g }: Row) => !parts.horizons || !horizon || g.horizon === horizon;
  const matches = ({ payload: g }: Row) =>
    !word ||
    g.title.toLocaleLowerCase().includes(word) ||
    g.tags.some((t) => t.toLocaleLowerCase().includes(word.replace(/^#/, '')));
  const latest = ({ payload: g }: Row) =>
    (g.state === 'Resting' ? g.restedOn : undefined) ?? reachedOn(g) ?? '';
  const inTab = items.filter(({ payload: g }) =>
    tab === 'Overview' ? word || g.state !== 'Reached' : g.state === tab,
  );
  const shown = inTab
    .filter((r) => fits(r) && (tab !== 'Overview' || matches(r)))
    .sort((a, b) =>
      tab === 'Active' || tab === 'Overview'
        ? byDate(a, b)
        : latest(b).localeCompare(latest(a)) || byDate(a, b),
    );
  const actives = items.filter((r) => r.payload.state === 'Active');

  // Where an address leads is never replaced by another goal, not while it is looked for either.
  const wanted = focus?.pluginId === 'goals' && left !== visit && !chosen;
  const row = missing || wanted ? undefined : (chosen ?? (tab === 'Active' ? shown[0] : undefined));
  const current = tab === 'Overview' ? undefined : row;
  const at = current ? shown.findIndex((r) => r.id === current.id) : -1;

  const history = useHistory(
    model,
    readable ? [...items.filter((r) => r.payload.state !== 'Reached'), ...(row ? [row] : [])] : [],
  );
  const daily = useDailyLook(model, actives);
  const asked =
    tab === 'Overview'
      ? shown
      : [...actives.filter((r) => daily.ask || !r.payload.metric), ...(row ? [row] : [])];
  const lookup = useStandings(
    model,
    readable ? asked.filter((r, i) => asked.findIndex((o) => o.id === r.id) === i) : [],
    history.open && history.ready ? history.of : undefined,
  );
  useKeeping(model, history, readable ? actives : [], current, lookup);
  useEffect(() => {
    if (readable) daily.note(lookup);
  });

  const open = (id: string | undefined) => {
    leave(visit);
    edit(false);
    note(false);
    show(id);
  };
  const turn = (by: 1 | -1) => {
    const next = shown[at + by];
    if (current && next) open(next.id);
  };
  const toTab = (next: Tab) => {
    open(undefined);
    more(page);
    view(next);
  };
  const toNearest = () => {
    only(undefined);
    toTab('Active');
    window.scrollTo({ top: 0 });
  };
  const create = canAdd && readable ? (title?: string) => add({ title }) : undefined;
  const notable = current && canNote(model, history, current) ? current : undefined;
  const editable = current && model.canEdit(current) ? current : undefined;
  const ready = parts.reviews && readable ? askable(model, items) : [];
  const due = ready.filter((r) => isDue(r, today));
  const review = () => ask((due.length ? due : ready).map((r) => r.id));
  const tickNext = () => {
    if (!editable || !parts.milestones) return;
    const m = named(editable.payload.milestones).find((x) => !x.done);
    if (m?.id) tick(model, editable, m.id, true, `${m.title} is done`);
  };

  useRoomVerbs(
    asking
      ? []
      : [
          notable && ['Add progress', () => note(true)],
          create && ['New goal', () => create()],
          ready.length > 0 && ['Review', review],
        ],
  );
  const swipe = useSwipe(turn);
  const list = !current;
  useKeys(
    asking || !readable
      ? {}
      : {
          n: create && (() => create()),
          t: toNearest,
          j: () => (list ? stepFocus(1) : turn(1)),
          k: () => (list ? stepFocus(-1) : turn(-1)),
          arrowright: current && (() => turn(1)),
          arrowleft: current && (() => turn(-1)),
          a: notable && (() => note(true)),
          '+': notable && (() => void addStep(history, notable)),
          x: tickNext,
          e: editable && (() => edit(true)),
          r: ready.length > 0 && review,
          escape: chosen && tab !== 'Active' && (() => open(undefined)),
          '/': () => {
            if (tab === 'Overview' && field.current) field.current.focus();
            else {
              seeking.current = true;
              toTab('Overview');
            }
          },
        },
  );
  if (!readable) return <Totals plugin="goals" />;

  const horizons = [...new Set(inTab.map((r) => r.payload.horizon))].filter((h) => h !== undefined);
  const head = (
    <Heading
      room="goals"
      title="Goals"
      kicker={`${space.title} · ${format(today)}`}
      tip={<Tip about="goals.room" name="Goals" />}
    >
      {!asking && (
        <>
          <ModuleMenu pluginId="goals">
            <Totals plugin="goals" />
          </ModuleMenu>
          {ready.length > 0 && (
            <Action onClick={review}>{due.length ? `Review · ${due.length}` : 'Review'}</Action>
          )}
          {create && (
            <Action tone="primary" onClick={() => create()}>
              New goal
            </Action>
          )}
        </>
      )}
    </Heading>
  );
  if (asking)
    return (
      <div className="page broad showcase">
        {head}
        <div className="page-stock">
          <Review
            key={asking.join()}
            model={model}
            history={history}
            lookup={lookup}
            ids={asking}
            rest={ready.map((r) => r.id).filter((id) => !asking.includes(id))}
            ask={ask}
            close={() => ask(undefined)}
          />
        </div>
      </div>
    );
  const none = !shown.length && (
    <Empty motif="sprouts">
      {tab !== 'Overview' && tab !== 'Active' && !horizon ? (
        <>
          <h2>{nothing[tab][0]}</h2>
          <p>{nothing[tab][1]}</p>
        </>
      ) : (
        <>
          <h2>{word ? 'No goal has this in its name.' : 'Nothing in this horizon.'}</h2>
          <Action
            tone="tonal"
            onClick={() => {
              look('');
              only(undefined);
            }}
          >
            Show all of them
          </Action>
        </>
      )}
    </Empty>
  );
  const body = () => {
    if (missing)
      return (
        <Empty motif="sprouts">
          <h2>This goal is not here any more.</h2>
          <p>It may be in the Trash, or its owner stopped sharing it.</p>
          <Action tone="tonal" onClick={toNearest}>
            Show the nearest goal
          </Action>
        </Empty>
      );
    if (wanted || (!model.ready && !items.length))
      return (
        <p className="quiet" role="status">
          {wanted ? 'Looking for this goal…' : 'Your goals are on their way…'}
        </p>
      );
    if (current)
      return (
        <div className="goal-one" {...swipe}>
          <GoalPage
            key={current.id}
            model={model}
            history={history}
            row={current}
            reading={lookup(current)}
            editing={editing}
            edit={edit}
            noting={noting}
            note={note}
            moved={(state) => {
              if (state === 'Reached' || state === 'Active') open(current.id);
              else open(undefined);
              if (state && state !== 'Resting') view(state);
            }}
          />
        </div>
      );
    // An empty room asks one question. Someone who may only read is told so instead.
    if (!actives.length && tab === 'Active' && !horizon)
      return create ? (
        <First begin={create} />
      ) : (
        <Empty motif="sprouts">
          <h2>No goals here yet.</h2>
          <p>What {space.title} shares appears here.</p>
        </Empty>
      );
    if (none) return none;
    if (tab === 'Overview')
      return <Overview model={model} rows={shown} lookup={lookup} open={open} />;
    return (
      <>
        <List model={model} rows={shown.slice(0, most)} lookup={lookup} open={open} />
        {shown.length > most && (
          <Action tone="ghost" onClick={() => more(most + page)}>
            Show {Math.min(page, shown.length - most)} more of {shown.length}
          </Action>
        )}
      </>
    );
  };
  return (
    <div className="page broad showcase">
      {head}
      <div className="page-stock">
        <div className="goal-head">
          <Tabs values={tabs} value={tab} set={toTab} />
          {parts.horizons && (horizons.length > 1 || horizon) && !(chosen && tab !== 'Active') && (
            <label className="goal-horizon">
              <span className="sr-only">Horizon</span>
              <select
                className="input"
                value={horizon ?? ''}
                onChange={(e) => {
                  open(undefined);
                  only((e.target.value || undefined) as Horizon | undefined);
                }}
              >
                <option value="">All horizons</option>
                {(['Quarter', 'Year', 'Life'] as const)
                  .filter((h) => horizons.includes(h) || h === horizon)
                  .map((h) => (
                    <option key={h}>{h}</option>
                  ))}
              </select>
            </label>
          )}
          {current && (
            <Turn
              rows={at < 0 ? [] : shown}
              at={at}
              open={open}
              back={
                tab !== 'Active' && (
                  <Action tone="ghost" onClick={() => open(undefined)}>
                    All {tab.toLowerCase()} goals
                  </Action>
                )
              }
            />
          )}
        </div>
        {tab === 'Overview' && (
          <label className="field goal-find">
            Find a goal
            <input
              ref={field}
              type="search"
              placeholder="A name or a #tag"
              value={find}
              onChange={(e) => look(e.target.value)}
            />
          </label>
        )}
        {body()}
      </div>
      {adding && (
        <Sheet stowable title="New goal" close={() => add(undefined)}>
          <GoalForm
            model={model}
            title={adding.title}
            done={(id) => {
              add(undefined);
              only(undefined);
              view('Active');
              open(id);
            }}
          />
        </Sheet>
      )}
    </div>
  );
}
