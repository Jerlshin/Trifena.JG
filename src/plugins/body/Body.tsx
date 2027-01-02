import { useSpace } from '@core/connections/Spaces';
import { type Item, useItems } from '@core/data/items';
import { Tip } from '@core/guide/Tip';
import { useRoomVerbs } from '@core/layout/instruments';
import { loadable } from '@core/ui/loadable';
import { ModuleMenu } from '@core/ui/ModuleMenu';
import { useOpenRecord } from '@core/ui/Record';
import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  formatLocalDate as format,
  getTodayLocalDate,
  isValidLocalDate,
} from '@shared/dates/localDate';
import { Lock } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Action, Heading } from '../../design-system/Primitives';
import { Empty, Sheet, Tabs } from '../../design-system/Surface';
import { CareSheet, CareTab, CareToday } from './Care';
import { Bleeding, Factors, Feeling, Line, MoveForm, Movement, Readings, Water } from './Day';
import { DoctorPage } from './Doctor';
import type { Care, Move } from './engine';
import { LookBack, type Range } from './Look';
import { LastNight } from './Night';
import { Setup } from './Setup';
import { useBody, usePrefs } from './useBody';
import { RoutineSheet, WorkoutSheet, WorkoutTab } from './Workout';

const Import = loadable(() => import('./Import'));
type Tab = 'Today' | 'Look back' | 'Care' | 'Workouts';

function DayBar({ day, today, go }: { day: Day; today: Day; go: (day: Day) => void }) {
  // Two weeks up to today, or the days around an earlier one.
  const until = day < add(today, -13) ? add(day, 6) : today;
  return (
    <div className="stack tight">
      <div className="line date-line">
        <span className="grow">{day === today ? 'Today' : format(day)}</span>
        <input
          type="date"
          className="input"
          aria-label="Another day"
          max={today}
          value={day}
          onChange={(e) => {
            const { value } = e.target;
            if (isValidLocalDate(value) && value <= today) go(value);
          }}
        />
        <Action disabled={day === today} onClick={() => go(today)}>
          Today
        </Action>
      </div>
      <div className="strip day-strip">
        {Array.from({ length: 14 }, (_, i) => add(until, -i)).map((d) => (
          <button
            type="button"
            className="day-key"
            key={d}
            aria-pressed={d === day}
            onClick={() => go(d)}
          >
            {format(d, undefined, { weekday: 'short' })}
            <strong>{d.slice(-2)}</strong>
          </button>
        ))}
      </div>
    </div>
  );
}
/** The quick entry from anywhere: the few things a day usually gets. */
export function Capture({ onComplete }: { onComplete: () => void }) {
  const { profile } = useSpace();
  const today = getTodayLocalDate(profile.timezone);
  const { prefs, feature, set } = usePrefs();
  const diary = useBody(today);
  const [changing, change] = useState(false);
  const [moving, move] = useState<{ move?: Move }>();
  if (!diary.mine)
    return <p className="quiet">Body &amp; health records stay private to your own space.</p>;
  if (moving)
    return (
      <MoveForm
        diary={diary}
        prefs={prefs}
        move={moving.move}
        keepKind={(name) => set({ kinds: [...prefs.kinds, name] })}
        done={() => move(undefined)}
      />
    );
  return (
    <div className="stack vital-list">
      {feature('sleep') && (
        <LastNight diary={diary} prefs={prefs} today={today} changing={changing} change={change} />
      )}
      {feature('hydration') && <Water diary={diary} prefs={prefs} />}
      <Movement diary={diary} prefs={prefs} add={(m) => move({ move: m })} />
      <Feeling diary={diary} />
      <Action tone="primary" onClick={onComplete}>
        Done
      </Action>
    </div>
  );
}
export default function Body() {
  const { profile, mine } = useSpace();
  const settings = usePrefs();
  const { prefs, feature, set } = settings;
  const today = getTodayLocalDate(profile.timezone);
  const [day, turn] = useState(today);
  const [wish, view] = useState<Tab>('Today');
  const [range, choose] = useState<Range>('14 days');
  const [changing, change] = useState(false);
  const [moving, move] = useState<{ move?: Move }>();
  const [training, begin] = useState<Item<Care>>();
  const [sheet, show] = useState<'setup' | 'import' | 'doctor'>();
  const [wanted, ask] = useState(0);
  const model = useItems<Care>('body');
  const { active, open } = useOpenRecord<Care>(model, 'body');
  const diary = useBody(day);
  const page = useRef<HTMLDivElement>(null);
  const go = (next: Day) => {
    change(false);
    turn(next);
  };
  const [sleep, thirst, care, workouts] = (['sleep', 'hydration', 'care', 'workouts'] as const).map(
    feature,
  );
  const tabs: readonly Tab[] = [
    'Today',
    'Look back',
    ...(care ? (['Care'] as const) : []),
    ...(workouts ? (['Workouts'] as const) : []),
  ];
  // A part that was just turned off must not leave an empty page.
  const tab = tabs.includes(wish) ? wish : 'Today';
  // Only after someone asked for it, so nothing is taken away from a hand that is typing.
  useEffect(() => {
    if (wanted)
      page.current
        ?.querySelector<HTMLElement>('.night-form :is([role="spinbutton"], input)')
        ?.focus();
  }, [wanted]);
  const [cup = 250] = prefs.cups;
  const importable = sleep || feature('measures');
  useRoomVerbs(
    mine
      ? [
          thirst && ['Add water', () => diary.drink(cup)],
          sleep && [
            'Log sleep',
            () => {
              view('Today');
              change(true);
              ask((n) => n + 1);
            },
          ],
          ['Log movement', () => move({})],
          [
            'Today',
            () => {
              go(today);
              view('Today');
            },
          ],
          [
            'Yesterday',
            () => {
              go(add(today, -1));
              view('Today');
            },
          ],
          ['Look back', () => view('Look back')],
          care && ['Care', () => view('Care')],
          workouts && ['Workouts', () => view('Workouts')],
        ]
      : [],
  );
  if (!mine)
    return (
      <Empty motif="blossom">
        <h1>Body stays with its owner</h1>
        <p>Body &amp; health logs are private to each person’s own space.</p>
      </Empty>
    );
  const part = { model, diary, today };
  const record = active && (active.payload.kind === 'care' ? care : workouts) ? active : undefined;
  return (
    <div className="page broad showcase body-page" ref={page}>
      <Heading
        room="body"
        title="Body"
        kicker={`Private to you · ${format(day)}`}
        tip={<Tip about="body.room" name="Body" />}
      >
        <span className="only-you">
          <Lock size={14} aria-hidden="true" />
          Only you can see this
        </span>
        <ModuleMenu pluginId="body">
          <div className="option">
            <div className="grow">
              <strong>Your own names and sizes</strong>
              <p className="quiet">Cups, kinds of movement, factors, symptoms and measurements.</p>
            </div>
            <Action onClick={() => show('setup')}>Edit</Action>
          </div>
        </ModuleMenu>
      </Heading>
      <div className="page-stock">
        {sheet === 'doctor' ? (
          <DoctorPage
            today={today}
            prefs={prefs}
            feature={feature}
            model={model}
            close={() => show(undefined)}
          />
        ) : (
          <>
            <Tabs values={tabs} value={tab} set={view} />
            {tab !== 'Look back' && <DayBar day={day} today={today} go={go} />}
            {tab === 'Today' && (
              <div className="body-day" key={day}>
                {sleep && (
                  <div className="night-hero">
                    <LastNight
                      diary={diary}
                      prefs={prefs}
                      today={today}
                      changing={changing}
                      change={change}
                    />
                  </div>
                )}
                <div className="vital-list">
                  {thirst && <Water diary={diary} prefs={prefs} />}
                  <Movement diary={diary} prefs={prefs} add={(m) => move({ move: m })} />
                  <Feeling diary={diary} />
                </div>
                <div className="vital-list">
                  {care && <CareToday {...part} open={open} />}
                  {feature('measures') && <Readings diary={diary} prefs={prefs} />}
                  {care && <Factors diary={diary} prefs={prefs} />}
                  {feature('cycle') && <Bleeding diary={diary} />}
                  <Line diary={diary} today={today} />
                </div>
              </div>
            )}
            {tab === 'Look back' && (
              <>
                <LookBack today={today} settings={settings} range={range} choose={choose} />
                <div className="line">
                  <Action onClick={() => show('doctor')}>A page for the doctor</Action>
                  {importable && <Action onClick={() => show('import')}>Import from CSV</Action>}
                </div>
              </>
            )}
            {tab === 'Care' && <CareTab key={day} {...part} open={open} />}
            {tab === 'Workouts' && (
              <WorkoutTab model={model} diary={diary} prefs={prefs} open={open} begin={begin} />
            )}
          </>
        )}
      </div>
      {moving && (
        <Sheet
          stowable
          title={moving.move ? 'Change movement' : 'Add movement'}
          close={() => move(undefined)}
        >
          <MoveForm
            diary={diary}
            prefs={prefs}
            move={moving.move}
            keepKind={(name) => set({ kinds: [...prefs.kinds, name] })}
            done={() => move(undefined)}
          />
        </Sheet>
      )}
      {sheet === 'setup' && (
        <Setup prefs={prefs} feature={feature} save={set} close={() => show(undefined)} />
      )}
      {sheet === 'import' && (
        <Sheet title="Import weight or sleep" close={() => show(undefined)}>
          <Import today={today} feature={feature} close={() => show(undefined)} />
        </Sheet>
      )}
      {record &&
        (record.payload.kind === 'care' ? (
          <CareSheet key={record.id} {...part} item={record} close={() => open(undefined)} />
        ) : (
          <RoutineSheet
            key={record.id}
            model={model}
            prefs={prefs}
            item={record}
            begin={() => {
              open(undefined);
              begin(record);
            }}
            close={() => open(undefined)}
          />
        ))}
      {training && (
        <WorkoutSheet
          key={training.id}
          item={training}
          day={day}
          prefs={prefs}
          save={diary.save}
          close={() => begin(undefined)}
        />
      )}
    </div>
  );
}
