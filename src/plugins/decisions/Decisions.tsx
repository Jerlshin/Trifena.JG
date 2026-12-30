import { LoadMoreBar } from '@core/connections/Spaces';
import { type Item, makeItem, useItems } from '@core/data/items';
import { references } from '@core/links/graph';
import { Related } from '@core/links/Related';
import type { Reference } from '@core/links/types';
import { featureEnabled } from '@core/plugins/live';
import { useShellStore } from '@core/state/shellStore';
import { ModuleMenu } from '@core/ui/ModuleMenu';
import { Prose } from '@core/ui/Prose';
import { Comments } from '@core/ui/Sharing';
import { Empty, Sheet, Tabs } from '@core/ui/Surface';
import { TagInput } from '@core/ui/TagInput';
import {
  addDaysLocalDate,
  formatLocalDate as format,
  getTodayLocalDate,
  isValidLocalDate,
  type LocalDateString,
} from '@shared/dates/localDate';
import { useState } from 'react';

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

function Form({
  model,
  done,
}: {
  model: ReturnType<typeof useItems<DecisionEntry>>;
  done: () => void;
}) {
  const today = getTodayLocalDate(model.profile.timezone);
  const [kind, setKind] = useState<'decision' | 'principle'>('decision');
  const [title, setTitle] = useState('');
  const [context, setContext] = useState('');
  const [optionsText, setOptionsText] = useState('');
  const [chosen, setChosen] = useState('');
  const [assumptions, setAssumptions] = useState('');
  const [emotionalState, setEmotionalState] = useState('Calm & Clear');
  const [reviewDate, setReviewDate] = useState<string>(addDaysLocalDate(today, 90));
  const [tags, setTags] = useState<string[]>([]);

  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim()) return;
        const options = optionsText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean);
        const entry: DecisionEntry = {
          kind,
          title: title.trim(),
          context: context.trim(),
          options,
          chosen: chosen.trim(),
          assumptions: assumptions.trim(),
          emotionalState,
          ...(kind === 'decision' && isValidLocalDate(reviewDate) ? { reviewDate } : {}),
          status: 'Open',
          tags,
          links: references(`${context}\n${assumptions}`, model.index, [], model.space.root),
          activity: { [today]: 1 },
        };
        void model.save(makeItem(model.uid, entry, !model.mine));
        done();
      }}
    >
      <Tabs values={['decision', 'principle'] as const} value={kind} set={setKind} />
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
              placeholder={'Option A: Stay put\nOption B: Relocate'}
              value={optionsText}
              onChange={(e) => setOptionsText(e.target.value)}
            />
          </label>
          <div className="split">
            <label className="field">
              Chosen path
              <input maxLength={160} value={chosen} onChange={(e) => setChosen(e.target.value)} />
            </label>
            <label className="field">
              Emotional state
              <select value={emotionalState} onChange={(e) => setEmotionalState(e.target.value)}>
                {STATES.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
          </div>
          <label className="field">
            Key assumptions &amp; expected outcome
            <textarea
              maxLength={2000}
              value={assumptions}
              onChange={(e) => setAssumptions(e.target.value)}
            />
          </label>
          <label className="field">
            Review date
            <input type="date" value={reviewDate} onChange={(e) => setReviewDate(e.target.value)} />
          </label>
        </>
      )}
      <TagInput value={tags} onChange={setTags} />
      <button type="submit" className="action primary" disabled={!title.trim()}>
        Save {kind}
      </button>
    </form>
  );
}

export function Capture({ onComplete }: { onComplete: () => void }) {
  return <Form model={useItems<DecisionEntry>('decisions')} done={onComplete} />;
}

export function Widget() {
  const model = useItems<DecisionEntry>('decisions');
  const today = getTodayLocalDate(model.profile.timezone);
  const due = model.items.filter(
    (i) =>
      i.payload.kind === 'decision' &&
      i.payload.status === 'Open' &&
      i.payload.reviewDate &&
      i.payload.reviewDate <= today,
  );
  const recent = model.items.filter((i) => i.payload.kind === 'decision').slice(0, 3);

  return (
    <div className="widget stack">
      <div className="line">
        <span className="eyebrow grow">Decisions &amp; Principles</span>
        {due.length > 0 && <span className="pill warning tabular-nums">{due.length} due</span>}
      </div>
      <h2>Life Ledger</h2>
      {due.length ? (
        due.slice(0, 2).map((item) => (
          <div key={item.id} className="line rule">
            <span className="grow">
              <strong>{item.payload.title}</strong>
              <span className="block quiet">Review date reached</span>
            </span>
            <span className="pill warning">Review</span>
          </div>
        ))
      ) : recent.length ? (
        recent.map((item) => (
          <div key={item.id} className="line rule">
            <span className="grow">
              <strong>{item.payload.title}</strong>
              <span className="block quiet">
                {item.payload.chosen || item.payload.emotionalState}
              </span>
            </span>
            <span className="pill">{item.payload.status}</span>
          </div>
        ))
      ) : (
        <p className="quiet">Record important choices before hindsight rewrites your reasoning.</p>
      )}
      <button type="button" className="action" onClick={() => model.navigate('/p/decisions')}>
        Open ledger
      </button>
    </div>
  );
}

export default function Decisions() {
  const model = useItems<DecisionEntry>('decisions');
  const ctx = model.context('decisions');
  const showReviews = featureEnabled(ctx.settings, 'reviews', true);
  const showPrinciples = featureEnabled(ctx.settings, 'principles', true);
  const today = getTodayLocalDate(model.profile.timezone);
  const [tab, setTab] = useState<'Decisions' | 'Principles'>('Decisions');
  const [adding, setAdding] = useState(false);
  const [active, setActive] = useState<Item<DecisionEntry>>();
  const [outcomeDraft, setOutcomeDraft] = useState('');
  const [lessonsDraft, setLessonsDraft] = useState('');

  const decisions = model.items
    .filter((i) => i.payload.kind === 'decision')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const dueReviews = decisions.filter(
    (i) => i.payload.status === 'Open' && i.payload.reviewDate && i.payload.reviewDate <= today,
  );
  const principles = model.items
    .filter((i) => i.payload.kind === 'principle')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  function openDetail(item: Item<DecisionEntry>) {
    setActive(item);
    setOutcomeDraft(item.payload.outcome ?? '');
    setLessonsDraft(item.payload.lessons ?? '');
  }

  return (
    <div className="page">
      <span className="eyebrow">
        {model.space.title} · {model.mine ? 'Private Ledger' : 'Shared Co-Decisions'}
      </span>
      <div className="line">
        <h1 className="grow">Decisions &amp; Life Ledger</h1>
        <ModuleMenu pluginId="decisions" />
        {model.canAdd && (
          <button type="button" className="action primary" onClick={() => setAdding(true)}>
            Log entry
          </button>
        )}
      </div>

      {showReviews && dueReviews.length > 0 && (
        <section className="panel stack tight">
          <span className="eyebrow">Due for honest hindsight review</span>
          {dueReviews.map((item) => (
            <div key={item.id} className="line rule">
              <span className="grow">
                <strong>{item.payload.title}</strong>
                <span className="block quiet">
                  Chose: {item.payload.chosen || 'Recorded'} · Scheduled{' '}
                  {item.payload.reviewDate ? format(item.payload.reviewDate) : ''}
                </span>
              </span>
              <button type="button" className="action tonal" onClick={() => openDetail(item)}>
                Write review
              </button>
            </div>
          ))}
        </section>
      )}

      {showPrinciples && (
        <Tabs values={['Decisions', 'Principles'] as const} value={tab} set={setTab} />
      )}

      {tab === 'Principles' && showPrinciples ? (
        principles.length ? (
          <div className="panel">
            {principles.map((item) => (
              <button
                key={item.id}
                type="button"
                className="list-button rule"
                onClick={() => openDetail(item)}
              >
                <span className="grow">
                  <strong>{item.payload.title}</strong>
                  {item.payload.context && (
                    <span className="block quiet">{item.payload.context}</span>
                  )}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <Empty>Distill hard-won lessons into clear operating principles.</Empty>
        )
      ) : decisions.length ? (
        <div className="panel">
          {decisions.map((item) => (
            <button
              key={item.id}
              type="button"
              className="list-button rule"
              onClick={() => openDetail(item)}
            >
              <span className="grow">
                <strong>{item.payload.title}</strong>
                <span className="block quiet">
                  {item.payload.chosen || item.payload.emotionalState}
                  {item.payload.reviewDate ? ` · Review ${format(item.payload.reviewDate)}` : ''}
                </span>
              </span>
              <span
                className={`pill ${item.payload.status === 'Reviewed' ? 'positive' : 'accent'}`}
              >
                {item.payload.status}
              </span>
            </button>
          ))}
        </div>
      ) : (
        <Empty>
          Capture major choices, assumptions, and emotional state — then review them calmly months
          later.
        </Empty>
      )}

      <LoadMoreBar pluginId="decisions" />

      {adding && (
        <Sheet title="New decision or principle" close={() => setAdding(false)}>
          <Form model={model} done={() => setAdding(false)} />
        </Sheet>
      )}

      {active && (
        <Sheet title={active.payload.title} close={() => setActive(undefined)}>
          <p className="quiet">
            State: {active.payload.emotionalState}
            {active.payload.reviewDate ? ` · Review ${format(active.payload.reviewDate)}` : ''}
          </p>
          {active.payload.context && <Prose body={active.payload.context} />}
          {active.payload.options.length > 0 && (
            <div className="stack tight">
              <span className="eyebrow">Options considered</span>
              <ul className="list-disc pl-5 text-sm">
                {active.payload.options.map((opt) => (
                  <li key={opt}>{opt}</li>
                ))}
              </ul>
            </div>
          )}
          {active.payload.chosen && (
            <p>
              <strong>Chosen path:</strong> {active.payload.chosen}
            </p>
          )}
          {active.payload.assumptions && (
            <p className="quiet">
              <strong>Assumptions at the time:</strong> {active.payload.assumptions}
            </p>
          )}

          {active.payload.kind === 'decision' && model.canEdit(active) && (
            <form
              className="panel stack tight"
              onSubmit={(e) => {
                e.preventDefault();
                const next: Item<DecisionEntry> = {
                  ...active,
                  payload: {
                    ...active.payload,
                    outcome: outcomeDraft.trim(),
                    lessons: lessonsDraft.trim(),
                    status: 'Reviewed',
                    activity: {
                      ...active.payload.activity,
                      [today]: (active.payload.activity[today] ?? 0) + 1,
                    },
                  },
                };
                setActive(next);
                void model.save(next);
                useShellStore
                  .getState()
                  .pushToast({ message: 'Decision outcome review saved', tone: 'positive' });
              }}
            >
              <span className="eyebrow">Outcome Review</span>
              <label className="field">
                What actually happened?
                <textarea
                  value={outcomeDraft}
                  onChange={(e) => setOutcomeDraft(e.target.value)}
                  placeholder="Compare expectations against reality…"
                />
              </label>
              <label className="field">
                Lessons learned
                <textarea
                  value={lessonsDraft}
                  onChange={(e) => setLessonsDraft(e.target.value)}
                  placeholder="What would you repeat or adjust next time?"
                />
              </label>
              <button type="submit" className="action primary">
                Save review
              </button>
            </form>
          )}

          <Related id={active.id} pluginId="decisions" />
          {model.canEdit(active) && (
            <button
              type="button"
              className="action ghost"
              onClick={() => {
                model.trash(active);
                setActive(undefined);
              }}
            >
              Move to Trash
            </button>
          )}
          {model.space.circle && <Comments item={active} plugin="decisions" />}
        </Sheet>
      )}
    </div>
  );
}
