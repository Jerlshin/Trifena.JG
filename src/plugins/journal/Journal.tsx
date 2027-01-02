import { useSpace } from '@core/connections/Spaces';
import { Tip } from '@core/guide/Tip';
import { useRoomVerbs } from '@core/layout/instruments';
import { featureEnabled } from '@core/plugins/live';
import { ModuleMenu } from '@core/ui/ModuleMenu';
import {
  addDaysLocalDate as addDays,
  type LocalDateString as Day,
  formatLocalDate as format,
  getTodayLocalDate,
  isValidLocalDate,
  getWeekStartLocalDate as weekOf,
} from '@shared/dates/localDate';
import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Action, Heading } from '../../design-system/Primitives';
import { Print } from '../../design-system/Print';
import { Empty, Tabs } from '../../design-system/Surface';
import { Turn } from './Calendar';
import { DayView } from './Day';
import { focusSoon, useKeys } from './keys';
import { Pages } from './Pages';
import { askedFor, askFor, onAsked } from './page';
import Questions from './Questions';
import { Settings } from './Settings';
import { Week } from './Week';
import { Year } from './Year';

const quiet = 5 * 60_000;
/** Folds the page away after a while without a touch. Nothing is locked, and the button says so. */
function Cover({ on, children }: { on: boolean; children: ReactNode }) {
  const [down, cover] = useState(false);
  const touched = useRef(Date.now());
  useEffect(() => {
    if (!on) return cover(false);
    const touch = () => {
      touched.current = Date.now();
    };
    const look = () => {
      if (Date.now() - touched.current >= quiet) cover(true);
    };
    touch();
    const signs = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'] as const;
    for (const sign of signs) window.addEventListener(sign, touch, { passive: true });
    const every = setInterval(look, 10_000);
    document.addEventListener('visibilitychange', look);
    return () => {
      for (const sign of signs) window.removeEventListener(sign, touch);
      clearInterval(every);
      document.removeEventListener('visibilitychange', look);
    };
  }, [on]);
  return (
    <>
      {down && (
        <section className="journal-cover" aria-label="Covered page">
          <Print motif="hill" />
          <p>Your page is covered. Nothing is locked.</p>
          <Action
            tone="primary"
            onClick={() => {
              touched.current = Date.now();
              cover(false);
            }}
          >
            Open the page
          </Action>
        </section>
      )}
      <div className="stack" hidden={down}>
        {children}
      </div>
    </>
  );
}
type Tab = 'Day' | 'Week' | 'Year' | 'Pages';
export default function Journal() {
  const { mine, space, profile, context, focus, visit, weekStart } = useSpace();
  const today = getTodayLocalDate(profile.timezone);
  const [tab, view] = useState<Tab>('Day');
  const asked = useSyncExternalStore(onAsked, askedFor);
  const [search, look] = useState({ query: '', at: 0 });
  const [day, set] = useState<Day>(today);
  const [week, turn] = useState<Day>();
  const [year, leaf] = useState(Number(today.slice(0, 4)));
  const [missing, miss] = useState('');
  const wanted = focus?.pluginId === 'journal' ? focus.id : '';

  function open(next: Day) {
    miss('');
    set(next > today ? today : next);
    view('Day');
  }
  const openWeek = (next: Day) => {
    miss('');
    turn(weekOf(next, weekStart));
    view('Week');
  };
  useEffect(() => {
    if (!wanted) return;
    const [, monday = ''] = /^w_(.+)$/.exec(wanted) ?? [];
    if (isValidLocalDate(monday)) return openWeek(monday);
    if (isValidLocalDate(wanted) && wanted <= today) return open(wanted);
    miss(
      isValidLocalDate(wanted)
        ? 'That day has not come yet. This is today.'
        : 'There is no page at this address. This is today.',
    );
    set(today);
    view('Day');
  }, [wanted, visit]);

  useEffect(() => {
    if (!asked) return;
    look((s) => ({ query: asked, at: s.at + 1 }));
    view('Pages');
    askFor('');
  }, [asked]);

  const write = () => {
    open(today);
    focusSoon('.daybook .day-page textarea');
  };
  const add = () => {
    open(today);
    focusSoon('.daybook .scale button');
  };
  const find = () => {
    view('Pages');
    focusSoon('.journal-pages input[type=search]');
  };
  const step = (by: 1 | -1) => {
    if (tab === 'Day' && (by < 0 || day < today)) open(addDays(day, by));
    if (tab === 'Week') {
      const next = addDays(week ?? weekOf(today, weekStart), 7 * by);
      if (next <= today) turn(next);
    }
  };
  useRoomVerbs(
    mine
      ? [
          ['Add a moment', add],
          ['Write', write],
          ['Year', () => view('Year')],
        ]
      : [],
  );
  useKeys(
    mine
      ? {
          n: add,
          e: write,
          t: () => open(today),
          '/': find,
          j: () => step(-1),
          k: () => step(1),
        }
      : {},
  );
  if (space.circle) return <Questions />;
  if (!mine)
    return (
      <Empty motif="lantern">
        <h1>Journals are private</h1>
        <p>No one can open another person’s pages.</p>
      </Empty>
    );
  const title = {
    Day: day === today ? 'How is today?' : 'How was this day?',
    Week: 'Looking back',
    Year: 'Your year',
    Pages: 'Everything you wrote',
  }[tab];
  return (
    <div className="page broad showcase">
      <Heading
        room="journal"
        title={title}
        kicker={`Private to you · ${format(today)}`}
        tip={<Tip about="journal.room" name="the Journal" />}
      >
        <ModuleMenu pluginId="journal">
          <Settings />
        </ModuleMenu>
      </Heading>
      <div className="page-stock">
        <Tabs values={['Day', 'Week', 'Year', 'Pages'] as const} value={tab} set={view} />
        {missing && (
          <p className="scope" role="status">
            {missing}
          </p>
        )}
        <Cover on={featureEnabled(context('journal').settings, 'cover', false)}>
          {tab === 'Day' && (
            <>
              <Turn
                title={format(day, undefined, { weekday: 'long', month: 'long', day: 'numeric' })}
                backLabel="Day before"
                nextLabel="Day after"
                back={() => open(addDays(day, -1))}
                next={day < today ? () => open(addDays(day, 1)) : undefined}
              />
              <DayView day={day} today={today} set={open} />
            </>
          )}
          {tab === 'Week' && (
            <Week start={week ?? weekOf(today, weekStart)} today={today} set={turn} open={open} />
          )}
          {tab === 'Year' && <Year year={year} today={today} set={leaf} open={open} />}
          {tab === 'Pages' && (
            <Pages key={search.at} first={search.query} open={open} week={openWeek} />
          )}
        </Cover>
      </div>
    </div>
  );
}
