import { useHandoff } from '@core/capture/handoff';
import { useFacts } from '@core/facts/Facts';
import { Tip } from '@core/guide/Tip';
import type { Fact } from '@core/plugins/types';
import { cash } from '@core/ui/cash';
import { useEffect, useState } from 'react';
import { Bars } from '../../design-system/Charts';
import { Meter } from '../../design-system/Figures';
import { Action } from '../../design-system/Primitives';
import { costsOf, costWords, moneyTags, type Row } from './engine';
import type { Travel } from './store';

/** Asks Money about one tag. Whoever may not see it gets no answer, and nothing is drawn. */
function Ask({ tag, tell }: { tag: string; tell: (tag: string, facts: Fact[]) => void }) {
  const facts = useFacts({ tag }, 'travel', 'money');
  useEffect(() => tell(tag, facts), [tag, facts, tell]);
  return null;
}

export function Costs({ model, row, edit }: { model: Travel; row: Row; edit: () => void }) {
  const t = row.payload;
  const hand = useHandoff('travel');
  const stage = model.stage(row);
  const [answers, setAnswers] = useState<Record<string, Fact[]>>({});
  const [tell] = useState(
    () => (tag: string, facts: Fact[]) => setAnswers((old) => ({ ...old, [tag]: facts })),
  );
  const tags = moneyTags(t);
  const costs = costsOf(
    t,
    tags.flatMap((tag) => answers[tag] ?? []),
    model.on('bookings'),
  );
  const { budget, planned, spent, currency, others, kinds } = costs;
  const words = costWords(costs, cash);
  const inside = stage.day >= t.startDate && stage.day <= t.endDate;
  const spend = hand(
    'money',
    {
      day: inside ? stage.day : undefined,
      currency: t.currency,
      tags: [t.envelopeTag],
    },
    row,
  );
  const empty = !words && !others.length;
  // Afterwards nobody needs to be asked for a budget.
  if (empty && (stage.phase === 'Memory' || (!model.canEdit(row) && !spend)))
    return tags.map((tag) => <Ask key={tag} tag={tag} tell={tell} />);
  return (
    <section aria-label="Money" className="leaf plain">
      {tags.map((tag) => (
        <Ask key={tag} tag={tag} tell={tell} />
      ))}
      <div className="chapter-line">
        <Tip about="travel.money" name="the money of this trip">
          <h3 className="eyebrow">Money</h3>
        </Tip>
        {model.canEdit(row) && (
          <Action onClick={edit}>{budget === undefined ? 'Set a budget' : 'Change budget'}</Action>
        )}
      </div>
      {empty ? (
        <p className="quiet">
          A budget is optional. Prices you add to bookings are counted here as planned.
        </p>
      ) : (
        <p>{words}</p>
      )}
      {budget !== undefined && budget > 0 && (
        <>
          <Meter
            label={spent === undefined ? 'Planned of the budget' : 'Spent of the budget'}
            ratio={(spent ?? planned) / budget}
            expected={spent !== undefined && planned ? (spent + planned) / budget : undefined}
            tone={(spent ?? 0) + planned > budget ? 'warning' : 'accent'}
            detail={`${cash(spent ?? planned, currency)} of ${cash(budget, currency)}`}
          />
          {spent !== undefined && planned > 0 && spent + planned < budget && (
            <p className="quiet">The mark shows where you are once everything planned is paid.</p>
          )}
        </>
      )}
      {kinds.length > 0 && (
        <section className="stack tight" aria-label="Bookings by kind">
          <h4 className="eyebrow">Bookings by kind</h4>
          <Bars
            rows={kinds.map((k) => ({ id: k.kind, label: k.label, value: k.minor }))}
            format={(minor) => cash(minor, currency)}
          />
        </section>
      )}
      {others.map((o) => (
        <p key={o.currency} className="quiet">
          {[
            o.spent ? `${cash(o.spent, o.currency)} spent` : '',
            o.planned ? `${cash(o.planned, o.currency)} planned` : '',
          ]
            .filter(Boolean)
            .join(' and ')}
          {' in another currency, not counted above.'}
        </p>
      ))}
      {spend && (
        <div className="line">
          <Action tone="tonal" onClick={spend}>
            Add expense
          </Action>
          <span className="quiet envelope-note">
            It carries <span className="pill accent">#{t.envelopeTag}</span>.
          </span>
        </div>
      )}
    </section>
  );
}
