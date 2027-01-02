import type { Item } from '@core/data/items';
import { Tip } from '@core/guide/Tip';
import { useRoomVerbs } from '@core/layout/instruments';
import { ModuleMenu } from '@core/ui/ModuleMenu';
import { useOpenRecord } from '@core/ui/Record';
import { formatLocalDate as format } from '@shared/dates/localDate';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Action, Heading } from '../../design-system/Primitives';
import { Sheet, Tabs } from '../../design-system/Surface';
import {
  isPlan,
  isPrayer,
  isVerse,
  type Passage,
  type Prayer,
  parsePassage,
  type Verse,
} from './engine';
import { KeepVerse } from './Keep';
import { Memory, PracticePage } from './Memory';
import { Options } from './Options';
import { PassagePage } from './Passage';
import { Prayers } from './Prayers';
import { Reading, Today } from './Reading';
import { season } from './season';
import { useScripture } from './store';
import { everything, type Sieve, Verses } from './Verses';

type Tab = 'Reading' | 'Verses' | 'Memory' | 'Prayers';

/** Any passage, whether something is kept there or not. */
function Find({ read }: { read: (p: Passage) => void }) {
  const [typed, type] = useState('');
  const passage = parsePassage(typed);
  function go(e: FormEvent) {
    e.preventDefault();
    if (!passage) return;
    type('');
    read(passage);
  }
  return (
    <form className="line one-row find-passage" onSubmit={go}>
      <input
        className="input grow"
        aria-label="Open a passage"
        placeholder="Open a passage: Rom 8"
        autoComplete="off"
        maxLength={40}
        value={typed}
        onChange={(e) => type(e.target.value)}
      />
      {typed.trim() && (
        <Action type="submit" tone="tonal" disabled={!passage}>
          Open
        </Action>
      )}
    </form>
  );
}

export default function Scripture() {
  const [chosen, view] = useState<Tab>();
  const [sieve, sift] = useState<Sieve>(everything);
  const [browsing, browse] = useState(false);
  const [adding, add] = useState<{ start?: Passage }>();
  const [passage, turn] = useState<Passage>();
  const [practising, practise] = useState<{ only?: string }>();
  const wantsShelf = !passage && !practising && (!chosen || chosen === 'Reading');
  const model = useScripture(wantsShelf);
  const { on, own, ready } = model;
  const tabs = [
    ...(on('plans') || on('record') ? (['Reading'] as const) : []),
    'Verses',
    ...(on('memory') && own ? (['Memory'] as const) : []),
    ...(on('prayers') ? (['Prayers'] as const) : []),
  ] as Tab[];
  // Where the room begins is decided once, so finishing a plan does not turn the page.
  const start = useRef<Tab>(undefined);
  const usual: Tab = model.current && on('plans') ? 'Reading' : 'Verses';
  if (ready) start.current ??= usual;
  const wanted = chosen ?? start.current ?? usual;
  const tab = tabs.includes(wanted) ? wanted : 'Verses';

  const { active, open, missing } = useOpenRecord(model, 'scripture');
  const opened = active?.id;
  useEffect(() => {
    if (!active) return;
    // A link may lead to a verse, a plan or a prayer. Each has its own page.
    turn(undefined);
    practise(undefined);
    view(isVerse(active) ? 'Verses' : isPrayer(active) ? 'Prayers' : 'Reading');
    browse(false);
  }, [opened]);
  const read = (p: Passage) => {
    turn(p);
    practise(undefined);
    window.scrollTo({ top: 0 });
  };
  const show = (next: Tab) => {
    turn(undefined);
    practise(undefined);
    view(next);
  };
  const openVerse = (id: string | undefined) => {
    open(id);
    show('Verses');
    browse(false);
  };
  useRoomVerbs([
    on('plans') && own && ['Continue reading', () => show('Reading')],
    on('memory') &&
      own && [
        'Review verses',
        () => {
          show('Memory');
          if (model.due.length) practise({});
        },
      ],
    model.canAdd && ['Keep a verse', () => add({})],
  ]);
  const verse = active && isVerse(active) ? (active as Item<Verse>) : undefined;
  const prayer = active && isPrayer(active) ? (active as Item<Prayer>) : undefined;
  const plan = active && isPlan(active) ? active : undefined;
  const kicker = [
    model.space.title,
    format(model.today),
    ...(on('seasons') ? [season(model.today)] : []),
  ].join(' · ');
  const body = passage ? (
    <PassagePage
      passage={passage}
      model={model}
      go={read}
      back={() => turn(undefined)}
      keep={() => add({ start: passage })}
      open={openVerse}
      plans={() => show('Reading')}
    />
  ) : practising ? (
    <PracticePage
      key={practising.only ?? 'due'}
      model={model}
      only={practising.only}
      close={() => practise(undefined)}
    />
  ) : (
    <>
      {tab === 'Reading' && <Today model={model} open={openVerse} />}
      <div className="codex-bar line">
        <Tabs values={tabs} value={tab} set={show} />
        {tab === 'Verses' && model.verses.length > 0 && (
          <Action
            className="mobile-only"
            aria-expanded={browsing}
            onClick={() => browse(!browsing)}
          >
            {browsing ? 'Close verses' : `Browse verses · ${model.verses.length}`}
          </Action>
        )}
        {(tab === 'Reading' || tab === 'Verses') && <Find read={read} />}
      </div>
      {missing && (
        <p className="quiet" role="status">
          What this link led to is not here any more. It may be in Trash, or somebody stopped
          sharing it.
        </p>
      )}
      {tab === 'Verses' ? (
        <Verses
          model={model}
          sieve={sieve}
          sift={(next) => {
            sift(next);
            open(undefined);
          }}
          active={verse}
          open={openVerse}
          browsing={browsing}
          read={read}
          add={() => add({})}
        />
      ) : (
        <div className="page-stock">
          {tab === 'Reading' ? (
            <Reading model={model} read={read} named={plan?.id} />
          ) : tab === 'Memory' ? (
            <Memory model={model} practise={(only) => practise({ only })} />
          ) : (
            <Prayers model={model} active={prayer} open={(id) => open(id)} />
          )}
        </div>
      )}
    </>
  );
  return (
    <div className="page broad codex showcase">
      <Heading
        room="scripture"
        title="Scripture"
        kicker={kicker}
        tip={
          tab === 'Memory' ? (
            <Tip about="scripture.memory" name="learning by heart" />
          ) : tab === 'Prayers' ? (
            <Tip about="scripture.prayers" name="prayers" />
          ) : tab === 'Reading' ? (
            <Tip about="scripture.plans" name="reading at your own pace" />
          ) : (
            <Tip about="scripture.room" name="Scripture" />
          )
        }
      >
        <ModuleMenu pluginId="scripture">
          {model.mine ? <Options model={model} /> : undefined}
        </ModuleMenu>
        {model.canAdd && (
          <Action tone="primary" onClick={() => add({})}>
            Keep a verse
          </Action>
        )}
      </Heading>
      {body}
      {adding && (
        <Sheet stowable title="Keep a verse" close={() => add(undefined)}>
          <KeepVerse
            model={model}
            start={adding.start}
            done={(id) => {
              const { start: from } = adding;
              add(undefined);
              // Someone in the middle of a passage stays there and sees the new verse in its place.
              if (from) return;
              sift(everything);
              openVerse(id);
            }}
          />
        </Sheet>
      )}
    </div>
  );
}
