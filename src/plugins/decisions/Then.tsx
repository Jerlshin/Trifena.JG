import { useSpace } from '@core/connections/Spaces';
import { entryId } from '@core/data/documents';
import { useShellStore } from '@core/state/shellStore';
import { cash } from '@core/ui/cash';
import {
  createMoney,
  formatMinorToPlainDecimal,
  ISO_4217_CURRENCIES,
  parseAmountInput,
} from '@shared/money/minorUnits';
import { X } from 'lucide-react';
import { useState } from 'react';
import { QuickAdd, SettledInput } from '../../design-system/Fields';
import { Meter } from '../../design-system/Figures';
import { Action } from '../../design-system/Primitives';
import {
  ahead,
  type Case,
  type Criterion,
  casesOf,
  type DecisionEntry,
  levels,
  phaseOf,
  type Row,
  roomForCriteria,
  sumsOf,
  type Undo,
  undoWords,
} from './engine';
import { Door, Sureness } from './Marks';
import type { Model } from './store';

type Side = 'for' | 'against';
const sides: [Side, string][] = [
  ['for', 'For'],
  ['against', 'Against'],
];
const points = [1, 2, 3, 4, 5];

function Cost({ of, set }: { of: Case; set: (patch: Partial<Case>) => void }) {
  const { displayCurrency } = useSpace().profile;
  const [currency, choose] = useState(of.cost?.currency ?? displayCurrency);
  const [wrong, warn] = useState(false);
  return (
    <div className="controls">
      <label className="field">
        Cost
        <SettledInput
          inputMode="decimal"
          maxLength={20}
          aria-invalid={wrong}
          value={
            of.cost
              ? formatMinorToPlainDecimal(createMoney(of.cost.minorUnits, of.cost.currency))
              : ''
          }
          commit={(text) => {
            if (!text.trim()) {
              warn(false);
              set({ cost: undefined });
              return;
            }
            try {
              const { minorUnits } = parseAmountInput(text, currency);
              warn(minorUnits < 0);
              if (minorUnits >= 0) set({ cost: { minorUnits, currency } });
            } catch {
              warn(true);
            }
          }}
        />
      </label>
      <label className="field">
        Currency
        <select
          value={currency}
          onChange={(e) => {
            choose(e.target.value);
            // The figure on the page was meant in the other currency, so it is asked for again.
            if (of.cost) set({ cost: undefined });
          }}
        >
          {Object.keys(ISO_4217_CURRENCIES).map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      {wrong && (
        <p className="quiet" role="status">
          Please write an amount such as 1250.
        </p>
      )}
    </div>
  );
}
function Reasons({
  of,
  side: [side, name],
  set,
}: {
  of: Case;
  side: [Side, string];
  set?: (patch: Partial<Case>) => void;
}) {
  const list = of[side];
  if (!set && !list.length) return null;
  return (
    <div className="reasons" data-side={side}>
      <h5 className="eyebrow">{name}</h5>
      {list.length > 0 && (
        <ul>
          {list.map((reason, i) => (
            // Two reasons may read the same, and only their place tells them apart.
            <li key={`${i} ${reason}`} dir="auto">
              <span className="grow">{reason}</span>
              {set && (
                <Action
                  tone="ghost"
                  aria-label={`Remove: ${reason}`}
                  onClick={() => set({ [side]: list.filter((_, at) => at !== i) })}
                >
                  <X size={15} aria-hidden="true" />
                </Action>
              )}
            </li>
          ))}
        </ul>
      )}
      {set && (
        <QuickAdd
          label={`${name} ${of.option}`}
          placeholder={side === 'for' ? 'A reason for it' : 'A reason against it'}
          maxLength={300}
          add={(reason) => set({ [side]: [...list, reason] })}
        />
      )}
    </div>
  );
}
function Option({
  of,
  chosen,
  set,
  remove,
}: {
  of: Case;
  chosen: boolean;
  set?: (patch: Partial<Case>) => void;
  remove?: () => void;
}) {
  const facts = [
    of.cost && cash(of.cost.minorUnits, of.cost.currency),
    of.undo && undoWords[of.undo],
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <li className="path" data-chosen={chosen}>
      <div className="line">
        <h4 className="grow" dir="auto">
          {of.option}
        </h4>
        {chosen && <span className="pill accent">Chosen</span>}
      </div>
      {facts && (
        <p className="stakes">
          {of.undo && <Door undo={of.undo} />}
          {facts}
        </p>
      )}
      <div className="for-against">
        {sides.map((side) => (
          <Reasons key={side[0]} of={of} side={side} set={set} />
        ))}
      </div>
      {set && (
        <details className="disclosure">
          <summary aria-label={`Cost and undoing: ${of.option}`}>Cost and undoing</summary>
          <label className="field">
            Name
            <SettledInput
              maxLength={160}
              value={of.option}
              commit={(name) => name.trim() && set({ option: name.trim() })}
            />
          </label>
          <Cost of={of} set={set} />
          <label className="field">
            Can it be undone?
            <select
              value={of.undo ?? ''}
              onChange={(e) => set({ undo: (e.target.value || undefined) as Undo | undefined })}
            >
              <option value="">Not said</option>
              {Object.entries(undoWords).map(([key, words]) => (
                <option key={key} value={key}>
                  {words}
                </option>
              ))}
            </select>
          </label>
          {remove && (
            <Action tone="ghost" className="start" onClick={remove}>
              Remove this option
            </Action>
          )}
        </details>
      )}
    </li>
  );
}

/** Up to six things that matter, and how well each option serves them. */
function Matters({ item, model, editable }: { item: Row; model: Model; editable: boolean }) {
  const p = item.payload;
  const criteria = p.criteria ?? [];
  const cases = casesOf(p);
  if (!editable && !criteria.length) return null;
  const sums = sumsOf(p);
  const first = ahead(sums);
  const own = p.chosen || p.leaning;
  const set = (patch: Partial<DecisionEntry>) => model.change(item, patch);
  const weigh = (id: string, patch: Partial<Criterion>) =>
    set({ criteria: criteria.map((c) => (c.id === id ? { ...c, ...patch } : c)) });
  return (
    <section className="record-block" aria-label="What matters">
      <h3 className="eyebrow">What matters</h3>
      {criteria.length > 0 && (
        <section
          className="table-scroll matters"
          aria-label="Options by what matters"
          // biome-ignore lint/a11y/noNoninteractiveTabindex: a wide table has to scroll by keyboard
          tabIndex={0}
        >
          <table>
            <thead>
              <tr>
                <th scope="col">What matters</th>
                <th scope="col">Weight</th>
                {cases.map((c) => (
                  <th key={c.id} scope="col" dir="auto">
                    {c.option}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {criteria.map((c) => (
                <tr key={c.id}>
                  <th scope="row" dir="auto">
                    {c.name}
                    {editable && (
                      <Action
                        tone="ghost"
                        aria-label={`Remove: ${c.name}`}
                        onClick={() => {
                          const { [c.id]: _, ...scores } = p.scores ?? {};
                          set({ criteria: criteria.filter((x) => x.id !== c.id), scores });
                        }}
                      >
                        <X size={15} aria-hidden="true" />
                      </Action>
                    )}
                  </th>
                  <td>
                    {editable ? (
                      <select
                        aria-label={`Weight of ${c.name}`}
                        value={c.weight}
                        onChange={(e) => weigh(c.id, { weight: Number(e.target.value) })}
                      >
                        {points.map((n) => (
                          <option key={n}>{n}</option>
                        ))}
                      </select>
                    ) : (
                      c.weight
                    )}
                  </td>
                  {cases.map(({ id, option }) => {
                    const score = p.scores?.[c.id]?.[id];
                    return (
                      <td key={id}>
                        {editable ? (
                          <select
                            aria-label={`${option}, ${c.name}`}
                            value={score ?? ''}
                            onChange={(e) => {
                              const { [id]: _, ...rest } = p.scores?.[c.id] ?? {};
                              const next = Number(e.target.value);
                              set({
                                scores: {
                                  ...p.scores,
                                  [c.id]: next ? { ...rest, [id]: next } : rest,
                                },
                              });
                            }}
                          >
                            <option value="">–</option>
                            {points.map((n) => (
                              <option key={n}>{n}</option>
                            ))}
                          </select>
                        ) : (
                          (score ?? '–')
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {editable && roomForCriteria(criteria) && (
        <QuickAdd
          label="Something that matters"
          placeholder="Quiet, distance to work…"
          maxLength={80}
          add={(name) => set({ criteria: [...criteria, { id: entryId(), name, weight: 3 }] })}
        />
      )}
      {criteria.length > 0 && cases.length > 1 && (
        <div className="stack tight">
          {sums.map((s) =>
            s.value === undefined ? (
              <p key={s.id} className="quiet">
                {s.option}: some scores are missing
              </p>
            ) : (
              <Meter
                key={s.id}
                label={s.option}
                ratio={s.value / 5}
                detail={`${s.value.toFixed(1)} of 5`}
              />
            ),
          )}
          {first && (
            <p className="finding" role="status">
              {!own
                ? `By these scores ${first.option} comes first.`
                : first.option === own
                  ? `The scores and you both point to ${own}.`
                  : `The scores point to ${first.option}, and you lean to ${own}. What is missing from the list?`}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

/** One sentence that can be checked later, and how sure it is. */
function Expectation({ item, model, editable }: { item: Row; model: Model; editable: boolean }) {
  const p = item.payload;
  const asks = model.on('confidence');
  if (!editable)
    return p.expect || p.assumptions ? (
      <section className="record-block expected" aria-label="What you expected">
        <h3 className="eyebrow">{p.expect ? 'What you expected' : 'What you assumed'}</h3>
        <p className="record-text" dir="auto">
          {p.expect || p.assumptions}
        </p>
        {p.expect && p.sure && asks && (
          <p className="stakes">
            <Sureness sure={p.sure} />
            You were {p.sure}% sure.
          </p>
        )}
        {p.expect && p.assumptions && p.assumptions !== p.expect && (
          <>
            <h3 className="eyebrow">What you assumed</h3>
            <p className="record-text" dir="auto">
              {p.assumptions}
            </p>
          </>
        )}
      </section>
    ) : null;
  return (
    <section className="record-block" aria-label="What you expect">
      <h3 className="eyebrow">What you expect</h3>
      <label className="field expectation">
        One sentence you can check later
        <SettledInput
          maxLength={300}
          dir="auto"
          placeholder="By autumn I cook at home four evenings a week"
          value={p.expect ?? ''}
          commit={(text) => {
            const expect = text.trim() || undefined;
            // Earlier versions show the assumption, so one that only repeats this follows along.
            const same = !p.assumptions || p.assumptions === p.expect;
            model.change(item, {
              expect,
              ...(same ? { assumptions: expect ?? '' } : {}),
              ...(expect ? {} : { sure: undefined }),
            });
          }}
        />
      </label>
      {asks && p.expect && (
        <fieldset>
          <legend className="quiet">How sure are you?</legend>
          <div className="sureness">
            {levels.map((level) => (
              <button
                key={level}
                type="button"
                aria-pressed={p.sure === level}
                data-on={level <= (p.sure ?? 0)}
                onClick={() => model.change(item, { sure: p.sure === level ? undefined : level })}
              >
                {level}%
              </button>
            ))}
          </div>
          <p className="sureness-ends quiet" aria-hidden="true">
            <span>Even odds</span>
            <span>Nearly certain</span>
          </p>
        </fieldset>
      )}
    </section>
  );
}

/** The reasoning. It can be worked on in place while the page is open, and only read after that. */
export function Then({
  item,
  model,
  editable,
  brief = false,
}: {
  item: Row;
  model: Model;
  editable: boolean;
  /** Only the options. The rest is not worth the time for something easy to undo. */
  brief?: boolean;
}) {
  const p = item.payload;
  const cases = casesOf(p);
  const set = (id: string, patch: Partial<Case>) => {
    const { option } = patch;
    if (option && cases.some((c) => c.id !== id && c.option === option)) {
      const message = `${option} is on the page already.`;
      useShellStore.getState().pushToast({ message, tone: 'warning' });
      return;
    }
    model.setCases(
      item,
      cases.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    );
  };
  const weighing = phaseOf(p) === 'weighing';
  return (
    <>
      {(editable || cases.length > 0) && (
        <section className="record-block" aria-label="Options">
          <h3 className="eyebrow">Options</h3>
          {cases.length > 0 && (
            <ul className="paths">
              {cases.map((c) => (
                <Option
                  key={c.id}
                  of={c}
                  chosen={c.option === p.chosen}
                  set={editable ? (patch) => set(c.id, patch) : undefined}
                  remove={
                    c.option === p.chosen
                      ? undefined
                      : () =>
                          model.setCases(
                            item,
                            cases.filter((x) => x.id !== c.id),
                          )
                  }
                />
              ))}
            </ul>
          )}
          {editable && (
            <QuickAdd
              label="Add an option"
              placeholder={cases.length ? 'Another way' : 'One way this could go'}
              maxLength={160}
              add={(option) => {
                if (cases.some((c) => c.option === option)) return;
                model.setCases(item, [...cases, { id: entryId(), option, for: [], against: [] }]);
              }}
            />
          )}
        </section>
      )}
      {editable && weighing && !model.circle && cases.length > 1 && (
        <fieldset className="filters">
          <legend className="quiet">Where do you lean right now?</legend>
          {cases.map((c) => (
            <Action
              key={c.id}
              aria-pressed={p.leaning === c.option}
              onClick={() =>
                model.change(item, { leaning: p.leaning === c.option ? undefined : c.option })
              }
            >
              {c.option}
            </Action>
          ))}
        </fieldset>
      )}
      {!brief && model.on('criteria') && <Matters item={item} model={model} editable={editable} />}
      {!brief && <Expectation item={item} model={model} editable={editable} />}
    </>
  );
}
