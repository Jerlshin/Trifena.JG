import { LoadMoreBar } from '@core/connections/Spaces';
import { type Item, makeItem, useItems } from '@core/data/items';
import { useRoomVerbs } from '@core/layout/instruments';
import { references } from '@core/links/graph';
import type { Reference } from '@core/links/types';
import { featureEnabled } from '@core/plugins/live';
import { useShellStore } from '@core/state/shellStore';
import { ModuleMenu } from '@core/ui/ModuleMenu';
import { Prose } from '@core/ui/Prose';
import { RecordFoot, useOpenRecord } from '@core/ui/Record';
import { TagInput } from '@core/ui/TagInput';
import {
  addDaysLocalDate as addDays,
  diffDaysLocalDate as diff,
  formatLocalDate as format,
  getTodayLocalDate,
  isValidLocalDate,
  type LocalDateString,
} from '@shared/dates/localDate';
import { useState } from 'react';
import { Action, Heading } from '../../design-system/Primitives';
import { Empty, Sheet, Tabs } from '../../design-system/Surface';

export interface DecisionEntry {
  kind: 'decision' | 'principle';
  title: string;
  context: string;
  options: string[];
  chosen: string;
  assumptions: string;
  emotionalState: string;
  reviewDate?: LocalDateString;
  outcome?: string;
  lessons?: string;
  status: 'Open' | 'Reviewed';
  areaId?: string;
  tags: string[];
  links: Reference[];
  activity: Record<string, number>;
}

const STATES = ['Calm & Clear', 'Curious', 'Cautious', 'Stretched', 'Excited', 'Unsure'];

type Row = Item<DecisionEntry>;
const lines = (text: string) =>
  text
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);

function useDecisions() {
  const model = useItems<DecisionEntry>('decisions');
  const { timezone } = model.profile;
  const today = getTodayLocalDate(timezone);
  const of = (kind: DecisionEntry['kind']) =>
    model.items
      .filter((i) => i.payload.kind === kind)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const decisions = of('decision');
  const ready = ({ payload: p }: Row) =>
    p.status === 'Open' && !!p.reviewDate && p.reviewDate <= today;
  return {
    ...model,
    today,
    decisions,
    principles: of('principle'),
    ready,
    due: decisions.filter(ready),
    madeOn: (item: Row) => getTodayLocalDate(timezone, new Date(item.createdAt)),
  };
}
type Model = ReturnType<typeof useDecisions>;

function Form({ model, item, done }: { model: Model; item?: Row; done: () => void }) {
  const [opened] = useState(item);
  const old = opened?.payload;
  const [kind, setKind] = useState<DecisionEntry['kind']>(old?.kind ?? 'decision');
  const [title, setTitle] = useState(old?.title ?? '');
  const [context, setContext] = useState(old?.context ?? '');
  const [options, setOptions] = useState('');
  const [chosen, setChosen] = useState('');
  const [assumptions, setAssumptions] = useState('');
  const [emotionalState, setState] = useState('Calm & Clear');
  const [reviewDate, setReview] = useState<string>(addDays(model.today, 90));
  const [tags, setTags] = useState<string[]>(old?.tags ?? []);

  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim()) return;
        const links = references(
          `${context}\n${assumptions}`,
          model.index,
          old?.links ?? [],
          model.space.root,
        );
        const facts = { title: title.trim(), context: context.trim(), tags, links };
        if (opened && old) {
          if (!model.edit(opened, { ...opened, payload: { ...old, ...facts } })) return;
        } else
          void model.save(
            makeItem<DecisionEntry>(
              model.uid,
              {
                ...facts,
                kind,
                options: lines(options),
                chosen: chosen.trim(),
                assumptions: assumptions.trim(),
                emotionalState,
                ...(kind === 'decision' && isValidLocalDate(reviewDate) ? { reviewDate } : {}),
                status: 'Open',
                activity: { [model.today]: 1 },
              },
              !model.mine,
            ),
          );
        done();
      }}
    >
      {!item && (
        <Tabs
          values={['Decision', 'Principle'] as const}
          value={kind === 'decision' ? 'Decision' : 'Principle'}
          set={(v) => setKind(v === 'Decision' ? 'decision' : 'principle')}
        />
      )}
      <label className="field">
        {kind === 'decision' ? 'Decision title' : 'Principle'}
        <input
          required
          maxLength={140}
          placeholder={
            kind === 'decision'
              ? 'Move apartment closer to park, Take sabbatical…'
              : 'Never commit to a 1-year contract while tired'
          }
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <label className="field">
        Context &amp; why it matters (supports [[links]])
        <textarea maxLength={3000} value={context} onChange={(e) => setContext(e.target.value)} />
      </label>
      {kind === 'decision' && (
        <>
          <label className="field">
            Options considered (one per line)
            <textarea
              placeholder={'Stay put\nMove closer to the park'}
              value={options}
              onChange={(e) => setOptions(e.target.value)}
            />
          </label>
          <label className="field">
            Chosen path
            <input maxLength={160} value={chosen} onChange={(e) => setChosen(e.target.value)} />
          </label>
          <label className="field">
            Key assumptions &amp; expected outcome
            <textarea
              maxLength={2000}
              value={assumptions}
              onChange={(e) => setAssumptions(e.target.value)}
            />
          </label>
          <div className="controls">
            <label className="field">
              Emotional state
              <select value={emotionalState} onChange={(e) => setState(e.target.value)}>
                {STATES.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <label className="field">
              Review date
              <input type="date" value={reviewDate} onChange={(e) => setReview(e.target.value)} />
            </label>
          </div>
        </>
      )}
      <TagInput value={tags} onChange={setTags} />
      <div className="sheet-actions">
        <Action type="submit" tone="primary" disabled={!title.trim()}>
          Save {kind}
        </Action>
      </div>
    </form>
  );
}

export function Capture({ onComplete }: { onComplete: () => void }) {
  return <Form model={useDecisions()} done={onComplete} />;
}

export function Widget() {
  const model = useDecisions();
  const rows = (model.due.length ? model.due : model.decisions).slice(0, 3);
  return (
    <div className="widget stack">
      <span className="eyebrow">Decisions</span>
      <h2>{model.due.length ? 'Ready for Hindsight' : 'Life Ledger'}</h2>
      {rows.length ? (
        <div className="entries">
          {rows.map((item) => (
            <div key={item.id} className="entry">
              <span className="entry-name">
                <strong>{item.payload.title}</strong>
                <small>{item.payload.chosen || item.payload.emotionalState}</small>
              </span>
            </div>
          ))}
        </div>
      ) : (
        <p className="quiet">Record important choices before hindsight rewrites your reasoning.</p>
      )}
      <Action onClick={() => model.navigate('/p/decisions')}>Open decisions</Action>
    </div>
  );
}

function Review({ model, item }: { model: Model; item: Row }) {
  const p = item.payload;
  const reviewed = p.status === 'Reviewed';
  const [writing, write] = useState(!reviewed);
  const [opened, hold] = useState(item);
  const was = opened.payload;
  const [outcome, setOutcome] = useState(p.outcome ?? '');
  const [lessons, setLessons] = useState(p.lessons ?? '');
  const editable = model.canEdit(item);
  if (reviewed && !writing)
    return (
      <section className="leaf" aria-label="Outcome review">
        <h3 className="eyebrow">With hindsight</h3>
        <p className="record-text memory">{p.outcome || 'Reviewed without a note.'}</p>
        {p.lessons && (
          <>
            <h3 className="eyebrow">What it taught</h3>
            <p className="record-text">{p.lessons}</p>
          </>
        )}
        {editable && (
          <Action
            onClick={() => {
              hold(item);
              setOutcome(p.outcome ?? '');
              setLessons(p.lessons ?? '');
              write(true);
            }}
          >
            Edit review
          </Action>
        )}
      </section>
    );
  if (!editable) return null;
  return (
    <form
      className="leaf"
      aria-label="Outcome review"
      onSubmit={(e) => {
        e.preventDefault();
        const facts = {
          outcome: outcome.trim(),
          lessons: lessons.trim(),
          status: 'Reviewed' as const,
          activity: { ...was.activity, [model.today]: (was.activity[model.today] ?? 0) + 1 },
        };
        if (!model.edit(opened, { ...opened, payload: { ...was, ...facts } })) return;
        write(false);
        useShellStore
          .getState()
          .pushToast({ message: 'Decision outcome review saved', tone: 'positive' });
      }}
    >
      <h3 className="eyebrow">Outcome review</h3>
      <label className="field">
        What actually happened?
        <textarea
          maxLength={3000}
          value={outcome}
          onChange={(e) => setOutcome(e.target.value)}
          placeholder="Compare expectations against reality…"
        />
      </label>
      <label className="field">
        Lessons learned
        <textarea
          maxLength={3000}
          value={lessons}
          onChange={(e) => setLessons(e.target.value)}
          placeholder="What would you repeat or adjust next time?"
        />
      </label>
      <Action type="submit" tone="primary">
        Save review
      </Action>
    </form>
  );
}
function Detail({ model, item }: { model: Model; item: Row }) {
  const p = item.payload;
  // A chosen path that was not on the list still belongs in it.
  const options = p.chosen && !p.options.includes(p.chosen) ? [...p.options, p.chosen] : p.options;
  if (p.kind === 'principle')
    return p.context ? (
      <Prose body={p.context} />
    ) : (
      <p className="quiet">No context was written.</p>
    );
  return (
    <>
      <p className="quiet">
        Decided {format(model.madeOn(item), undefined, { dateStyle: 'long' })}, feeling{' '}
        {p.emotionalState.toLowerCase()}.
        {p.status === 'Open' &&
          p.reviewDate &&
          isValidLocalDate(p.reviewDate) &&
          ` Look back on ${format(p.reviewDate, undefined, { dateStyle: 'long' })}.`}
      </p>
      {p.context && <Prose body={p.context} />}
      {options.length > 0 && (
        <section className="record-block" aria-label="Options considered">
          <h3 className="eyebrow">Options considered</h3>
          <ul className="paths">
            {options.map((o) => (
              <li key={o} data-chosen={o === p.chosen}>
                <span>{o}</span>
                {o === p.chosen && <span className="pill accent">Chosen</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {p.assumptions && (
        <section className="record-block" aria-label="Assumptions">
          <h3 className="eyebrow">What you assumed</h3>
          <p className="record-text">{p.assumptions}</p>
        </section>
      )}
      <Review key={item.id} model={model} item={item} />
    </>
  );
}

export default function Decisions() {
  const model = useDecisions();
  const { today, due } = model;
  const { settings } = model.context('decisions');
  const showReviews = featureEnabled(settings, 'reviews', true);
  const showPrinciples = featureEnabled(settings, 'principles', true);
  const [chosen, setTab] = useState<'Decisions' | 'Principles'>('Decisions');
  const tab = showPrinciples ? chosen : 'Decisions';
  const [adding, setAdding] = useState(false);
  const [editing, edit] = useState(false);
  const { active, open } = useOpenRecord(model, 'decisions');
  const show = (id: string) => {
    edit(false);
    open(id);
  };
  function review(item: Row) {
    const { status, reviewDate } = item.payload;
    if (status === 'Reviewed') return 'Reviewed';
    if (!reviewDate) return 'No review set';
    return model.ready(item) ? 'Ready to review' : `Review in ${diff(today, reviewDate)} days`;
  }

  useRoomVerbs([
    model.canAdd && ['New decision', () => setAdding(true)],
    ['Decisions', () => setTab('Decisions')],
    showPrinciples && ['Principles', () => setTab('Principles')],
  ]);
  return (
    <div className="page broad showcase">
      <Heading title="Decisions" kicker={`${model.space.title} · ${format(today)}`}>
        <ModuleMenu pluginId="decisions" />
        {model.canAdd && (
          <Action tone="primary" onClick={() => setAdding(true)}>
            Log entry
          </Action>
        )}
      </Heading>
      <div className="page-stock">
        {showReviews && due.length > 0 && (
          <section className="leaf hindsight-due" aria-label="Ready for hindsight">
            <h2 className="eyebrow">Ready for honest hindsight</h2>
            <div className="entries">
              {due.map((item) => (
                <div key={item.id} className="entry">
                  <span className="entry-name">
                    <strong>{item.payload.title}</strong>
                    <small>{item.payload.chosen && `You chose: ${item.payload.chosen}`}</small>
                  </span>
                  <Action
                    tone="primary"
                    aria-label={`Write review: ${item.payload.title}`}
                    onClick={() => show(item.id)}
                  >
                    Write review
                  </Action>
                </div>
              ))}
            </div>
          </section>
        )}
        {showPrinciples && (
          <Tabs values={['Decisions', 'Principles'] as const} value={tab} set={setTab} />
        )}

        {tab === 'Principles' ? (
          model.principles.length ? (
            <ol className="principles">
              {model.principles.map((item) => (
                <li key={item.id}>
                  <button type="button" onClick={() => show(item.id)}>
                    {item.payload.title}
                  </button>
                  {item.payload.context && <p className="quiet">{item.payload.context}</p>}
                </li>
              ))}
            </ol>
          ) : (
            <Empty motif="quill">
              <h2>Keep the rules you earned.</h2>
              <p>Distill hard-won lessons into principles you can read in one breath.</p>
              {model.canAdd && (
                <Action tone="tonal" onClick={() => setAdding(true)}>
                  Write a principle
                </Action>
              )}
            </Empty>
          )
        ) : model.decisions.length ? (
          <div className="decision-list">
            {model.decisions.map((item) => (
              <article key={item.id} className="decision">
                <time dateTime={model.madeOn(item)}>
                  {format(model.madeOn(item), undefined, { dateStyle: 'medium' })}
                </time>
                <div>
                  <h2>
                    <button type="button" className="lead" onClick={() => show(item.id)}>
                      {item.payload.title}
                    </button>
                  </h2>
                  <p>{item.payload.chosen || item.payload.emotionalState}</p>
                </div>
                <span className={`pill ${model.ready(item) ? 'accent' : ''}`}>{review(item)}</span>
              </article>
            ))}
          </div>
        ) : (
          <Empty motif="quill">
            <h2>Write your reasoning before hindsight edits it.</h2>
            <p>
              Capture a choice, what you assumed and how you felt. Then read it back calmly, months
              later.
            </p>
            {model.canAdd && (
              <Action tone="tonal" onClick={() => setAdding(true)}>
                Record a decision
              </Action>
            )}
          </Empty>
        )}
        <LoadMoreBar pluginId="decisions" />
      </div>

      {adding && (
        <Sheet stowable title="New decision or principle" close={() => setAdding(false)}>
          <Form model={model} done={() => setAdding(false)} />
        </Sheet>
      )}
      {active && (
        <Sheet stowable title={active.payload.title} close={() => open(undefined)}>
          {editing ? (
            <Form model={model} item={active} done={() => edit(false)} />
          ) : (
            <>
              <Detail model={model} item={active} />
              <RecordFoot
                model={model}
                item={active}
                plugin="decisions"
                sharing={false}
                // A decision keeps the words it was made with. Hindsight goes in its review.
                {...(active.payload.kind === 'principle' ? { edit: () => edit(true) } : {})}
                close={() => open(undefined)}
              />
            </>
          )}
        </Sheet>
      )}
    </div>
  );
}
