import type { Item } from '@core/data/items';
import { useItems } from '@core/data/items';
import { Tip } from '@core/guide/Tip';
import { useRoomVerbs } from '@core/layout/instruments';
import { ModuleMenu } from '@core/ui/ModuleMenu';
import { useOpenRecord } from '@core/ui/Record';
import { formatLocalDate as format, getTodayLocalDate } from '@shared/dates/localDate';
import { useEffect, useState } from 'react';
import { Action, Heading } from '../../design-system/Primitives';
import { Empty, Tabs } from '../../design-system/Surface';
import { Areas } from './Areas';
import { useAsked } from './asked';
import type { Snapshot } from './engine';
import { Findings } from './Findings';
import { useFindings } from './find';
import { Measures } from './Measures';
import { type Pair, Questions } from './Questions';
import { providers } from './rooms';
import { type Kept, type Question, usePrefs } from './store';
import { Digests } from './Week';

type Tab = 'Findings' | 'Weekly digest' | 'Measures' | 'Life areas';
const none: Pair = { a: '', b: '' };
export default function Insights() {
  const model = useItems<Kept>('analytics');
  const { mine, space, profile, navigate } = model;
  const { has } = usePrefs();
  const today = getTodayLocalDate(profile.timezone);
  const rooms = providers(model);
  const tabs: Tab[] = [
    'Findings',
    ...(mine && has('digest') ? (['Weekly digest'] as const) : []),
    'Measures',
    ...(has('areas') ? (['Life areas'] as const) : []),
  ];
  const [view, look] = useState<Tab>('Findings');
  const [pair, choose] = useState<Pair>(none);
  const [asking, ask] = useState<Pair>(none);
  const at = tabs.includes(view) ? view : 'Findings';
  const finder = useFindings(rooms.length > 0 && (at === 'Findings' || at === 'Measures'));
  const { active, open, missing } = useOpenRecord(model, 'analytics');
  const week = active?.payload.kind === 'digest' ? (active.payload as Snapshot).day : undefined;
  const question =
    active?.payload.kind === 'question' && has('questions')
      ? (active as Item<Question>)
      : undefined;
  useEffect(() => {
    if (week) look('Weekly digest');
    if (question) look('Findings');
  }, [week, question?.id]);
  // Two measures named in the capture line are looked up here, where their names are known.
  const wanted = useAsked(finder.series, !!finder.report);
  useEffect(() => {
    if (!wanted) return;
    look('Measures');
    choose(wanted);
  }, [wanted]);
  const canAsk = mine && has('questions') && rooms.length > 0;
  useRoomVerbs([
    canAsk && [
      'Ask a question',
      () => {
        look('Findings');
        requestAnimationFrame(() =>
          document.querySelector<HTMLElement>('.question-form select')?.focus(),
        );
      },
    ],
    mine && has('digest') && ['This week', () => look('Weekly digest')],
    ['Compare', () => look('Measures')],
  ]);
  return (
    <div className="page broad showcase insights">
      <Heading
        room="analytics"
        title="Insights"
        kicker={`${space.title} · ${format(today)}`}
        tip={<Tip about="analytics.room" name="Insights" />}
      >
        <ModuleMenu pluginId="analytics" />
      </Heading>
      <div className="page-stock">
        {!rooms.length ? (
          <Empty motif="sprouts">
            <h2>Nothing to compare yet.</h2>
            <p>Insights reads the modules you turn on, quietly on this device.</p>
            <Action tone="primary" onClick={() => navigate('/plugins')}>
              Choose modules
            </Action>
          </Empty>
        ) : (
          <>
            <Tabs values={tabs} value={at} set={look} />
            {missing && <p className="notice">This record is no longer here.</p>}
            {at === 'Findings' && (
              <>
                <Findings finder={finder} />
                {canAsk && (
                  <Questions
                    finder={finder}
                    opened={question}
                    open={open}
                    asking={asking}
                    ask={ask}
                  />
                )}
              </>
            )}
            {at === 'Weekly digest' && <Digests key={week} at={week} />}
            {at === 'Measures' && <Measures finder={finder} pair={pair} choose={choose} />}
            {at === 'Life areas' && <Areas />}
          </>
        )}
      </div>
    </div>
  );
}
