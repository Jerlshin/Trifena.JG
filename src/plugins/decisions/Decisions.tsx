import { Tip } from '@core/guide/Tip';
import { useRoomVerbs } from '@core/layout/instruments';
import { ModuleMenu } from '@core/ui/ModuleMenu';
import { useOpenRecord } from '@core/ui/Record';
import { diffDaysLocalDate as diff, formatLocalDate as format } from '@shared/dates/localDate';
import { useEffect, useRef, useState } from 'react';
import { Action, Heading, Skeleton } from '../../design-system/Primitives';
import { Empty, Sheet, Tabs } from '../../design-system/Surface';
import { Back } from './Back';
import { Book, PrinciplePage } from './Book';
import {
  everything,
  isDue,
  levels,
  phaseOf,
  type Row,
  reviewDay,
  type Sieve,
  sieved,
  standing,
  states,
} from './engine';
import { Sureness } from './Marks';
import { Question } from './Question';
import { type Model, useDecisions } from './store';

type Tab = 'Decisions' | 'Looking back' | 'Principles';
const page = 40;

const inDays = (n: number) => (n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`);
/** When this one wants to be seen again, in words that never blame. */
function badge({ payload: p }: Row, model: Model) {
  const { today, on } = model;
  if (phaseOf(p) === 'weighing') {
    if (!p.decideBy) return '';
    const days = diff(today, p.decideBy);
    return days < 0 ? `Since ${model.dayOf(p.decideBy)}` : `Decide ${inDays(days)}`;
  }
  const day = on('reviews') ? reviewDay(p) : undefined;
  if (!day) return '';
  return day <= today ? 'To look back on' : `Look back ${inDays(diff(today, day))}`;
}
function Cards({
  title,
  rows,
  model,
  active,
  open,
}: {
  title: string;
  rows: Row[];
  model: Model;
  active?: string;
  open: (id: string) => void;
}) {
  const [most, more] = useState(page);
  if (!rows.length) return null;
  return (
    <section className="decision-group" aria-label={title}>
      <h2 className="eyebrow">
        {title} · {rows.length}
      </h2>
      <ul className="decision-list">
        {rows.slice(0, most).map((row) => {
          const when = badge(row, model);
          return (
            <li key={row.id}>
              <button
                type="button"
                className="decision"
                data-record={row.id}
                aria-current={row.id === active || undefined}
                onClick={() => open(row.id)}
              >
                <strong className="lead" dir="auto">
                  {row.payload.title}
                </strong>
                <span className="quiet" dir="auto">
                  {standing(row.payload)}
                </span>
                {row.payload.expect && row.payload.sure && model.on('confidence') && (
                  <span className="decision-sure quiet">
                    <Sureness sure={row.payload.sure} />
                    {row.payload.sure}%<span className="sr-only"> sure</span>
                  </span>
                )}
                {when && (
                  <span className={`pill ${isDue(row.payload, model.today) ? 'accent' : ''}`}>
                    {when}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      {rows.length > most && (
        <Action className="start" onClick={() => more(most + page)}>
          Show more
        </Action>
      )}
    </section>
  );
}
function Filters({
  model,
  sieve,
  sift,
}: {
  model: Model;
  sieve: Sieve;
  sift: (next: Sieve) => void;
}) {
  const areas = model.areas.filter((a) => model.decisions.some((r) => r.payload.areaId === a.id));
  const sures = levels.filter((l) => model.decisions.some((r) => r.payload.sure === l));
  const set = (patch: Partial<Sieve>) => sift({ ...sieve, ...patch });
  const used = [sieve.state !== 'all', sieve.area, sieve.sure].filter(Boolean).length;
  return (
    <search className="stack tight">
      <input
        type="search"
        className="input"
        aria-label="Search everything in Decisions"
        placeholder="Search questions, reasons, lessons"
        value={sieve.query}
        onChange={(e) => set({ query: e.target.value })}
      />
      <details className="disclosure">
        <summary>Filter{used ? ` · ${used}` : ''}</summary>
        <div className="controls">
          <label className="field">
            Show
            <select
              value={sieve.state}
              onChange={(e) => set({ state: e.target.value as Sieve['state'] })}
            >
              {Object.entries(states)
                .filter(([key]) => key !== 'review' || model.on('reviews'))
                .map(([key, name]) => (
                  <option key={key} value={key}>
                    {name}
                  </option>
                ))}
            </select>
          </label>
          {areas.length > 0 && (
            <label className="field">
              Area
              <select value={sieve.area} onChange={(e) => set({ area: e.target.value })}>
                <option value="">All</option>
                {areas.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {model.on('confidence') && sures.length > 0 && (
            <label className="field">
              How sure
              <select value={sieve.sure} onChange={(e) => set({ sure: e.target.value })}>
                <option value="">All</option>
                {sures.map((l) => (
                  <option key={l} value={l}>
                    {l}%
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      </details>
    </search>
  );
}
function Shelf({
  model,
  sieve,
  sift,
  active,
  open,
  ask,
}: {
  model: Model;
  sieve: Sieve;
  sift: (next: Sieve) => void;
  active?: string;
  open: (id: string) => void;
  ask: () => void;
}) {
  if (!model.decisions.length)
    return model.ready ? (
      <Empty motif="trees">
        <h2>What are you weighing up?</h2>
        <p>
          Hold a question here until it is ready. Later the page shows what you thought, next to
          what came of it.
        </p>
        {model.canAdd && (
          <Action tone="tonal" onClick={ask}>
            Hold a question
          </Action>
        )}
      </Empty>
    ) : (
      <Skeleton label="Opening your decisions…" />
    );
  const rows = sieved(model.decisions, sieve);
  const has = new Set(rows.map((r) => r.id));
  const kept = (list: Row[]) => list.filter((r) => has.has(r.id));
  const due = new Set(model.due.map((r) => r.id));
  const list = { model, active, open };
  return (
    <div className="decision-shelf">
      <Filters model={model} sieve={sieve} sift={sift} />
      {!rows.length && (
        <div className="stack" role="status">
          <p className="quiet">Nothing here fits what you are looking for.</p>
          <Action className="start" onClick={() => sift(everything)}>
            Show everything
          </Action>
        </div>
      )}
      <Cards {...list} title="Open questions" rows={kept(model.open)} />
      <Cards {...list} title="To look back on" rows={kept(model.due)} />
      <Cards
        {...list}
        title="Decided"
        rows={rows.filter((r) => phaseOf(r.payload) === 'decided' && !due.has(r.id))}
      />
      <Cards {...list} title="Let go" rows={rows.filter((r) => phaseOf(r.payload) === 'let_go')} />
    </div>
  );
}
function Principles({
  model,
  open,
  write,
}: {
  model: Model;
  open: (id: string) => void;
  write: () => void;
}) {
  if (!model.principles.length)
    return (
      <Empty motif="trees">
        <h2>Keep the rules you earned.</h2>
        <p>A lesson from a decision can become a sentence you read before the next one.</p>
        {model.canAdd && (
          <Action tone="tonal" onClick={write}>
            Write a principle
          </Action>
        )}
      </Empty>
    );
  return (
    <ol className="principles">
      {model.principles.map(({ id, payload }) => (
        <li key={id}>
          <button type="button" dir="auto" onClick={() => open(id)}>
            {payload.title}
          </button>
          {payload.context && (
            <p className="quiet" dir="auto">
              {payload.context}
            </p>
          )}
        </li>
      ))}
    </ol>
  );
}

export default function Decisions() {
  const model = useDecisions();
  const { on, today } = model;
  const [chosen, view] = useState<Tab>('Decisions');
  const [sieve, sift] = useState<Sieve>(everything);
  const [asking, ask] = useState<'question' | 'principle'>();
  const { active, open: turnTo, missing } = useOpenRecord(model, 'decisions');
  const [picked, pick] = useState(false);
  const open = (id: string | undefined) => {
    pick(!!id);
    turnTo(id);
  };
  const tabs: Tab[] = [
    'Decisions',
    'Looking back',
    ...(on('principles') ? (['Principles'] as const) : []),
  ];
  const tab = tabs.includes(chosen) ? chosen : 'Decisions';
  const book = active?.payload.kind === 'decision' ? active : undefined;
  const principle = active?.payload.kind === 'principle' ? active : undefined;
  const opened = active?.id;
  const last = useRef('');
  useEffect(() => {
    if (!active) return;
    // A link may lead to a decision or to a principle. Each has its own place.
    if (active.payload.kind === 'decision') {
      view('Decisions');
      last.current = active.id;
    } else if (on('principles')) view('Principles');
  }, [opened]);
  function close() {
    open(undefined);
    // Back in the list, the keyboard goes on where it left.
    requestAnimationFrame(() =>
      document.querySelector<HTMLElement>(`[data-record="${last.current}"]`)?.focus(),
    );
  }
  const show = (next: Tab) => {
    open(undefined);
    view(next);
  };
  useRoomVerbs([
    model.canAdd && ['New question', () => ask('question')],
    on('reviews') && [
      'Reviews due',
      () => {
        show('Decisions');
        sift(everything);
        open(model.due[0]?.id);
      },
    ],
    on('principles') && ['Principles', () => show('Principles')],
  ]);
  return (
    <div className="page broad showcase">
      <Heading
        room="decisions"
        title="Decisions"
        kicker={`${model.space.title} · ${format(today)}`}
        tip={<Tip about="decisions.room" name="Decisions" />}
      >
        <ModuleMenu pluginId="decisions" />
        {model.canAdd && (
          <Action
            tone="primary"
            onClick={() => ask(tab === 'Principles' ? 'principle' : 'question')}
          >
            {tab === 'Principles' ? 'New principle' : 'New question'}
          </Action>
        )}
      </Heading>
      <div className="page-stock">
        <Tabs values={tabs} value={tab} set={show} />
        {missing && (
          <p className="quiet" role="status">
            What this link led to is not here any more. It may be in Trash.
          </p>
        )}
        {tab === 'Decisions' ? (
          <div className="decision-desk" data-open={!!book}>
            <Shelf
              model={model}
              sieve={sieve}
              sift={sift}
              active={book?.id}
              open={open}
              ask={() => ask('question')}
            />
            {book && <Book key={book.id} item={book} model={model} picked={picked} close={close} />}
          </div>
        ) : tab === 'Looking back' ? (
          <Back model={model} open={open} />
        ) : (
          <Principles model={model} open={open} write={() => ask('principle')} />
        )}
      </div>
      {asking && (
        <Sheet
          stowable
          title={asking === 'principle' ? 'New principle' : 'New question'}
          close={() => ask(undefined)}
        >
          <Question
            model={model}
            principle={asking === 'principle'}
            done={(id) => {
              ask(undefined);
              open(id);
            }}
          />
        </Sheet>
      )}
      {principle && on('principles') && (
        <Sheet stowable title={principle.payload.title} close={() => open(undefined)}>
          <PrinciplePage
            key={principle.id}
            item={principle}
            model={model}
            close={() => open(undefined)}
            open={open}
          />
        </Sheet>
      )}
    </div>
  );
}
