import { linksOf } from '@core/capture/handoff';
import { references } from '@core/links/graph';
import type { HandoffDraft } from '@core/plugins/types';
import { TagInput } from '@core/ui/TagInput';
import { isValidLocalDate } from '@shared/dates/localDate';
import { useState } from 'react';
import { Action } from '../../design-system/Primitives';
import { Tabs } from '../../design-system/Surface';
import { type DecisionEntry, mayCorrect, phaseOf, type Row } from './engine';
import { type Model, useDecisions } from './store';

const kinds = ['Question', 'Principle'] as const;
/** The few words a question or a principle begins with, and the same words later. */
export function Question({
  model,
  item,
  draft,
  principle = false,
  done,
}: {
  model: Model;
  item?: Row;
  draft?: HandoffDraft;
  principle?: boolean;
  done: (id: string) => void;
}) {
  const [opened] = useState(item);
  const old = opened?.payload;
  const [kind, choose] = useState<DecisionEntry['kind']>(
    old?.kind ?? (principle ? 'principle' : 'decision'),
  );
  const [title, name] = useState(old?.title ?? draft?.title ?? '');
  const [context, explain] = useState(old?.context ?? draft?.body ?? '');
  const [by, until] = useState<string>(old?.decideBy ?? draft?.day ?? '');
  const [area, place] = useState(old?.areaId ?? '');
  const [tags, tag] = useState<string[]>(old?.tags ?? draft?.tags ?? []);
  const asking = kind === 'decision';
  const weighing = asking && (!old || phaseOf(old) === 'weighing');
  // The reasoning of a closed page is not offered here. Its name, area and tags still are.
  const closed = asking && opened && !weighing && !mayCorrect(opened, model.today, model.timezone);
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim()) return;
        const kept = old?.links ?? linksOf(draft);
        const found = references(context, model.index, kept, model.space.root);
        const facts: Partial<DecisionEntry> = {
          title: title.trim(),
          context: context.trim(),
          tags,
          // A link that came with a handoff stands beside the words, not in them.
          links: [
            ...found,
            ...(old ? [] : kept.filter((k) => !found.some((l) => l.targetId === k.targetId))),
          ],
          ...(area || old?.areaId ? { areaId: area || undefined } : {}),
          ...(weighing && (by || old?.decideBy)
            ? { decideBy: isValidLocalDate(by) ? by : undefined }
            : {}),
        };
        const saved = opened
          ? model.rewrite(opened, facts) && opened
          : model.add({ ...facts, kind, ...(asking ? { phase: 'weighing' } : {}) });
        if (saved) done(saved.id);
      }}
    >
      {!item && model.on('principles') && (
        <Tabs
          values={kinds}
          value={asking ? 'Question' : 'Principle'}
          set={(v) => choose(v === 'Question' ? 'decision' : 'principle')}
        />
      )}
      <label className="field">
        {asking ? 'What are you weighing up?' : 'Principle'}
        <input
          required
          maxLength={140}
          dir="auto"
          placeholder={asking ? 'Move closer to the park?' : 'Never sign anything while tired'}
          value={title}
          onChange={(e) => name(e.target.value)}
        />
      </label>
      {!closed && (
        <label className="field">
          {asking ? 'What is this about?' : 'Where does it come from?'}
          <textarea
            maxLength={3000}
            dir="auto"
            placeholder="[[Links]] to other records work here"
            value={context}
            onChange={(e) => explain(e.target.value)}
          />
        </label>
      )}
      <div className="controls">
        {weighing && (
          <label className="field">
            Decide by
            <input type="date" value={by} onChange={(e) => until(e.target.value)} />
          </label>
        )}
        <label className="field">
          Area
          <select value={area} onChange={(e) => place(e.target.value)}>
            <option value="">None</option>
            {model.areas.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <TagInput value={tags} onChange={tag} />
      <div className="sheet-actions">
        <Action type="submit" tone="primary" disabled={!title.trim()}>
          {item ? 'Save' : asking ? 'Hold this question' : 'Keep this principle'}
        </Action>
      </div>
    </form>
  );
}
export function Capture({ onComplete, draft }: { onComplete: () => void; draft?: HandoffDraft }) {
  return <Question model={useDecisions()} draft={draft} done={onComplete} />;
}
