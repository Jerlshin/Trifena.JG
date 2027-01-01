import { useThemeSync } from '@core/theme/useTheme';
import { addDaysLocalDate as add, assertLocalDate } from '@shared/dates/localDate';
import { domAnimation, LazyMotion, MotionConfig } from 'motion/react';
import { useState } from 'react';
import { Brand } from '../design-system/Brand';
import { Bars, Columns, Spark, Trend } from '../design-system/Charts';
import { Current } from '../design-system/Current';
import { token, tokenNames } from '../design-system/contract';
import { Dated } from '../design-system/Dated';
import { QuickAdd } from '../design-system/Fields';
import { Meter, Stat } from '../design-system/Figures';
import { Flow } from '../design-system/Flow';
import { Freshness } from '../design-system/Freshness';
import { Gauge } from '../design-system/Gauge';
import { likely } from '../design-system/geometry';
import { Heat } from '../design-system/Heat';
import { Landscape } from '../design-system/Landscape';
import { Ledger } from '../design-system/Ledger';
import { Month, WeekPlaces, YearMonths } from '../design-system/Month';
import { Ornaments } from '../design-system/Ornaments';
import { Action, Heading, Problem, Recover, Skeleton } from '../design-system/Primitives';
import { Print } from '../design-system/Print';
import { Radar } from '../design-system/Radar';
import { Ring } from '../design-system/Ring';
import { Runway } from '../design-system/Runway';
import { Scatter } from '../design-system/Scatter';
import { Options } from '../design-system/Setting';
import { Shelf } from '../design-system/Shelf';
import { Spans } from '../design-system/Spans';
import { Empty, Sheet, Stow, Tabs } from '../design-system/Surface';
import { SwitchRow } from '../design-system/Switch';
import { Tick, TickRow } from '../design-system/Tick';
import { accents } from '../design-system/tokens';
import { type Block, WeekGrid } from '../design-system/WeekGrid';

const amounts = [12, 6, null, 23, 9, 18, 19];
const plot = {
  labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
  series: [{ id: 'minutes', label: 'Minutes', values: amounts, slot: 1 as const }],
  format: (v: number) => `${v} min`,
};
const week = amounts.map((_, i) => assertLocalDate(`2026-06-0${i + 1}`));
const samples = ['Normal', 'One', 'None', 'Few', 'Extreme', 'Long', 'Script'] as const;
type Sample = (typeof samples)[number];
const today = assertLocalDate('2026-06-18');
/** The same series on every visit, so two pictures of one form can be compared. */
const wave = (n: number, base: number, swing: number) =>
  Array.from({ length: n }, (_, i) =>
    Math.round(base + swing * Math.sin(i * 1.7) + swing * 0.5 * Math.cos(i * 0.6)),
  );
const clock = (h: number, m = 0) => h * 60 + m;
/** Every chart form in the state chosen above it. */
function Forms({ sample }: { sample: Sample }) {
  const [month, turn] = useState('2026-06');
  const [said, tell] = useState('Nothing opened yet.');
  const [blocks, place] = useState<Block[]>([
    {
      id: 'a',
      title: 'Dentist',
      day: add(today, -3),
      from: clock(9),
      to: clock(10),
      note: 'Elm Street 4',
    },
    {
      id: 'b',
      title: 'Write the report',
      day: add(today, -3),
      from: clock(9, 30),
      to: clock(11, 30),
      kind: 'outline',
      tone: 2,
    },
    {
      id: 'c',
      title: 'Call with Sam',
      day: add(today, -3),
      from: clock(10, 15),
      to: clock(10, 45),
    },
    {
      id: 'd',
      title: 'Choir',
      day: add(today, -2),
      from: clock(19),
      to: clock(21, 15),
      note: 'Bring the folder',
    },
    {
      id: 'e',
      title: 'Night train',
      day: today,
      from: clock(22, 30),
      to: clock(6, 15),
      kind: 'hatched',
      tone: 3,
    },
    { id: 'f', title: 'Lunch with Mira', day: today, from: clock(12, 30), to: clock(13, 30) },
  ]);
  const name = (text: string) =>
    sample === 'Long'
      ? `${text} with a name that somebody typed in full because every word of it mattered`
      : sample === 'Script'
        ? `الذهاب إلى المكتبة ${text.length}`
        : text;
  const some = <T,>(all: T[]) =>
    sample === 'None' ? [] : sample === 'One' ? all.slice(0, 1) : all;
  const need = sample === 'Few' ? 'Two more weeks and this fills.' : undefined;
  const scale = sample === 'Extreme' ? 100000 : 1;
  const euros = (v: number) =>
    `${v < 0 ? '−' : ''}€${Math.abs(Math.round(v)).toLocaleString('en-GB')}`;
  const count = (v: number) => (v * 1).toLocaleString('en-GB');
  const finding = (text: string) => (sample === 'None' || need ? undefined : name(text));
  const dates = some(Array.from({ length: 30 }, (_, i) => add(today, i - 29)));
  const labels = dates.map(
    (d) => `${Number(d.slice(8))} ${d.slice(5, 7) === '06' ? 'Jun' : 'May'}`,
  );
  const weight = wave(30, 714, 4).map((v) => v * scale);
  const year = Array.from({ length: 365 }, (_, i) => add(assertLocalDate('2026-01-01'), i));
  const nights = wave(14, 1395, 50).map((from, i) => ({
    id: `n${i}`,
    label: `Night ${i + 5}`,
    from: i === 9 ? null : sample === 'Extreme' && i === 3 ? clock(4) : from,
    to:
      i === 9 ? null : sample === 'Extreme' && i === 3 ? clock(3) : clock(6, 40) + ((i * 13) % 50),
    kind: i % 5 === 4 ? ('hatched' as const) : ('solid' as const),
  }));
  const week = Array.from({ length: 7 }, (_, i) => add(today, i - 3));
  const entries = some([
    { id: '1', title: name('Kyoto'), from: add(today, -9), to: add(today, 3), tone: 3 as const },
    { id: '2', title: name('Piano lesson'), from: today, at: '14:00' },
    { id: '3', title: name('Rent'), from: today, tone: 2 as const },
    { id: '4', title: name('Birthday of Ada'), from: today, kind: 'outline' as const },
    { id: '5', title: name('Water the garden'), from: today },
    { id: '6', title: name('Flat inspection'), from: add(today, 6), kind: 'hatched' as const },
    ...(sample === 'Extreme'
      ? Array.from({ length: 24 }, (_, i) => ({
          id: `x${i}`,
          title: `Extra ${i}`,
          from: add(today, 1),
        }))
      : []),
  ]);
  const spots = some([
    { said: 50, share: 0.5, n: 4 },
    { said: 60, share: 0.71, n: 7 },
    { said: 70, share: 0.64, n: 11 },
    { said: 80, share: 0.67, n: 9 },
    { said: 90, share: sample === 'Extreme' ? 0 : 0.92, n: sample === 'Extreme' ? 400 : 13 },
  ]);
  const bills: [number, number, string?][] = [
    [0, 1240],
    [4, 1190, 'Phone'],
    [12, 390, 'Rent'],
    [16, 310, 'Insurance'],
    [25, 2510, 'Salary'],
    [43, 1710, 'Rent'],
    [55, 3830, 'Salary'],
    [74, 3030, 'Rent'],
    [90, 2820],
  ];
  const form = { need };
  return (
    <>
      <p className="quiet" aria-live="polite">
        {said}
      </p>
      <div className="split">
        <section className="panel">
          <h3>Gauge</h3>
          <Gauge
            {...form}
            label={name('Sleep last night')}
            finding={finding('7 h 10, a little more than usual.')}
            value={sample === 'None' ? null : 430 * scale}
            low={sample === 'One' ? undefined : 385}
            high={sample === 'One' ? undefined : 440}
            target={sample === 'One' ? undefined : { value: 480, label: name('Your mark') }}
            format={(v) => `${(v / 60).toFixed(1)} h`}
          />
        </section>
        <section className="panel">
          <h3>Gauge, upright</h3>
          <Gauge
            {...form}
            vertical
            label={name('Room in today')}
            finding={finding('3 h 40 planned, 2 h in the calendar, about 20 min free.')}
            value={sample === 'None' ? null : 220 * scale}
            valueLabel={name('Planned')}
            second={sample === 'One' ? undefined : { value: 120, label: name('In the calendar') }}
            target={{ value: 360, label: name('Free hours') }}
            min={0}
            max={480}
            format={(v) => `${Math.floor(v / 60)} h ${String(Math.round(v % 60)).padStart(2, '0')}`}
          />
        </section>
        <section className="panel">
          <h3>Radar</h3>
          <Radar
            {...form}
            label={name('Life balance')}
            finding={finding('More time for people this month, less for rest.')}
            max={10}
            format={(v) => count(v)}
            spokes={some(['Body', 'Work', 'People', 'Rest', 'Mind', 'Home']).map((area, i) => ({
              id: area,
              label: name(area),
              now: sample === 'Extreme' && i === 1 ? 0 : ([6, 7, 9, 3, 5, 6][i] ?? 0),
              usual: [5, 7, 6, 6, 5, 4][i],
              intent: i % 2 ? undefined : 8,
            }))}
          />
        </section>
      </div>
      <section className="panel">
        <h3>Scatter</h3>
        <div className="split">
          <Scatter
            {...form}
            label={name('How sure, how often right')}
            finding={finding('When you said 80%, it happened 6 of 9 times.')}
            points={spots.map((s) => {
              const range = likely(s.share, s.n);
              return {
                id: String(s.said),
                x: s.said,
                y: s.share * 100,
                size: s.n,
                label: `${s.n} expectations`,
                low: range.low * 100,
                high: range.high * 100,
              };
            })}
            x={{ label: name('You said'), format: (v) => `${Math.round(v)}%`, min: 40, max: 100 }}
            y={{ label: name('It happened'), format: (v) => `${Math.round(v)}%`, min: 0, max: 100 }}
            diagonal={name('As often as you said')}
          />
          <Scatter
            {...form}
            label={name('Mood and energy')}
            finding={finding('Most days: calm, medium energy.')}
            points={some(wave(40, 3, 1)).map((y, i) => ({
              id: `m${i}`,
              x: wave(40, 3, 2)[(i * 7) % 40] ?? 3,
              y: sample === 'Extreme' && i === 4 ? 5 : y,
              label: `Day ${i + 1}`,
              recent: i > 30,
            }))}
            x={{ label: name('Mood'), format: (v) => v.toFixed(0), min: 0, max: 6 }}
            y={{ label: name('Energy'), format: (v) => v.toFixed(0), min: 0, max: 6 }}
            quadrants={[name('Restless'), name('Lively'), name('Tired'), name('Calm')]}
            open={(id) => tell(`Opened ${id}`)}
          />
          <Scatter
            {...form}
            label={name('Sleep and focus')}
            finding={finding('Seen in 24 days. Not a cause.')}
            points={some(wave(24, 420, 60)).map((x, i) => ({
              id: `s${i}`,
              x,
              y: Math.round(x / 6 + 14 * Math.sin(i * 2.3)) * scale,
              label: `Day ${i + 1}`,
            }))}
            middle={some([
              { x: 350, y: 57 * scale, low: 45 * scale, high: 72 * scale },
              { x: 420, y: 70 * scale, low: 58 * scale, high: 82 * scale },
              { x: 490, y: 82 * scale, low: 70 * scale, high: 95 * scale },
            ])}
            x={{ label: name('Minutes slept'), format: count }}
            y={{ label: name('Minutes of focus'), format: count }}
          />
        </div>
      </section>
      <section className="panel">
        <h3>Trend</h3>
        <div className="split">
          <Trend
            {...form}
            label={name('Weight')}
            finding={finding('71.4 kg on average, 0.3 less than a month ago.')}
            from="data"
            labels={labels}
            series={[
              {
                id: 'w',
                label: name('Average of seven days'),
                slot: 'water',
                values: weight.slice(0, dates.length).map((v, i) => (i > 11 && i < 15 ? null : v)),
                dots: wave(30, 714, 8).map((v) => v * scale),
              },
            ]}
            band={{ low: 708 * scale, high: 720 * scale }}
            target={{ value: 700 * scale, label: name('Goal 70 kg') }}
            shade={dates.length > 1 ? [{ from: 12, to: 14, label: name('Away') }] : []}
            format={(v) => `${(v / 10).toLocaleString('en-GB', { maximumFractionDigits: 1 })} kg`}
          />
          <Trend
            {...form}
            label={name('24 books this year')}
            finding={finding('11 of 24, two ahead of an even pace.')}
            labels={labels}
            series={[
              {
                id: 'g',
                label: name('Finished'),
                slot: 'water',
                values: dates.map((_, i) => (i > 21 ? null : Math.floor(i * 0.5) * scale)),
              },
            ]}
            target={{ value: dates.map((_, i) => i * 0.42 * scale), label: name('Even pace') }}
            notes={
              dates.length > 1
                ? [
                    { index: 4, label: name('Rule changed') },
                    { index: 20, label: name('Review') },
                    { index: 10, label: name('First five'), kind: 'stone' },
                    { index: 18, label: name('No rate that day'), kind: 'open' },
                  ]
                : []
            }
            format={count}
            open={(i) => tell(`Opened ${labels[i]}`)}
          />
          <Trend
            {...form}
            label={name('Weeks')}
            finding={finding('A restless month: the range was wide.')}
            labels={labels.slice(0, 12)}
            series={[
              { id: 'm', label: name('Average mood'), slot: 1, values: some(wave(12, 6, 1)) },
            ]}
            band={wave(12, 6, 1)
              .slice(0, Math.max(1, dates.length))
              .map((v, i) => ({ low: v - 1 - (i % 3), high: v + 1 + (i % 4) }))}
            bandLabel={name('Lowest to highest')}
            format={count}
          />
          <Trend
            {...form}
            label={name('Sleep beside focus')}
            finding={finding('On days after more sleep you focused longer.')}
            scales="own"
            labels={labels}
            series={[
              {
                id: 's',
                label: name('Hours slept'),
                slot: 1,
                values: some(wave(30, 7, 1)),
                format: (v) => `${count(v)} h`,
              },
              {
                id: 'f',
                label: name('Minutes of focus'),
                slot: 2,
                values: some(wave(30, 90, 40)).map((v) => v * scale),
                format: (v) => `${count(v)} min`,
                axis: count,
              },
            ]}
            format={count}
          />
        </div>
      </section>
      <section className="panel">
        <h3>Columns</h3>
        <div className="split">
          <Columns
            {...form}
            stacked
            label={name('Movement this week')}
            finding={finding('140 minutes, most of them on foot.')}
            labels={some(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'])}
            series={[
              {
                id: 'walk',
                label: name('Walking'),
                slot: 1,
                values: some([20, 35, 0, 15, 40, 60, 25]).map((v) => v * scale),
              },
              {
                id: 'bike',
                label: name('Cycling'),
                slot: 2,
                values: some([15, 0, 30, 0, 20, 0, 45]),
              },
              {
                id: 'swim',
                label: name('Swimming'),
                slot: 3,
                values: some([0, 0, 25, 0, 10, 0, 0]),
              },
            ]}
            target={{ value: 45, label: name('Your mark') }}
            format={(v) => `${count(v)} min`}
            axis={count}
          />
          <Columns
            {...form}
            label={name('Budget history')}
            finding={finding('Four of six months inside the limit.')}
            labels={some(['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'])}
            series={[
              {
                id: 'b',
                label: name('Spent'),
                slot: 1,
                values: some([310, 280, 402, 350, -40, 420]).map((v) => v * scale),
              },
            ]}
            target={{ value: [350, 350, 350, 380, 380, 380], label: name('Limit') }}
            format={euros}
          />
        </div>
      </section>
      <section className="panel">
        <h3>Spans</h3>
        <Spans
          {...form}
          axis="minutes"
          label={name('Nights')}
          finding={finding('Usually 23:20 to 6:50. Tuesday began 1 h 10 later.')}
          rows={some(nights).map((n) => ({ ...n, label: name(n.label) }))}
          usual={
            sample === 'None'
              ? undefined
              : { from: clock(23, 20), to: clock(6, 50), label: name('Usual window') }
          }
          kinds={{ solid: 'Noted by you', hatched: 'Estimated' }}
        />
        <Spans
          {...form}
          axis="dates"
          today={today}
          label={name('Goals and journeys')}
          finding={finding('Two goals end before the summer does.')}
          kinds={{ solid: 'Under way', outline: 'Planned', hatched: 'Forecast' }}
          rows={some([
            {
              id: 'k',
              label: name('Kyoto'),
              group: 'This season',
              from: add(today, -9),
              to: add(today, 12),
              marks: [
                { id: 'f', at: add(today, -9), label: name('Flight') },
                {
                  id: 'h',
                  at: add(today, 1),
                  label: name('Ryokan'),
                  open: () => tell('Opened Ryokan'),
                },
              ],
              open: () => tell('Opened Kyoto'),
            },
            {
              id: 'b',
              label: name('24 books'),
              group: 'This season',
              from: add(today, -160),
              to: add(today, 190),
              tone: 2 as const,
            },
            {
              id: 'g',
              label: name('Half marathon'),
              group: 'Later',
              from: add(today, 30),
              to: add(today, 150),
              kind: 'outline' as const,
              tone: 3 as const,
            },
            {
              id: 'o',
              label: name('Learn to weld'),
              group: 'Later',
              from: add(today, 60),
              to: null,
              kind: 'hatched' as const,
              tone: 4 as const,
            },
            {
              id: 'x',
              label: name('House loan'),
              group: 'Later',
              from: add(today, 90),
              to: add(today, sample === 'Extreme' ? 9000 : 90),
            },
          ])}
        />
        <Spans
          {...form}
          axis="dates"
          today={today}
          near={90}
          label={name('What is coming')}
          finding={finding('Kyoto in 132 days, 19 weeks.')}
          rows={some([
            {
              id: '1',
              label: name('Exam'),
              from: add(today, 12),
              to: add(today, 12),
              words: 'in 12 days',
            },
            {
              id: '2',
              label: name('Festival'),
              from: add(today, 61),
              to: add(today, 64),
              words: 'in 61 days',
            },
            {
              id: '3',
              label: name('Kyoto'),
              from: add(today, 132),
              to: add(today, 146),
              words: 'in 132 days',
            },
            {
              id: '4',
              label: name('Ten years'),
              from: add(today, 340),
              to: add(today, 340),
              words: 'in 340 days',
            },
          ])}
        />
      </section>
      <section className="panel">
        <h3>WeekGrid</h3>
        <WeekGrid
          {...form}
          label={name('This week')}
          finding={finding('Free on Friday from nine to twelve.')}
          days={sample === 'One' ? [today] : week}
          today={today}
          now={clock(15, 20)}
          kinds={{ solid: 'Events', outline: 'Blocks', hatched: 'Travel' }}
          blocks={
            sample === 'None'
              ? []
              : [
                  ...blocks.map((b) => ({ ...b, title: name(b.title) })),
                  ...(sample === 'Extreme'
                    ? Array.from({ length: 6 }, (_, i) => ({
                        id: `y${i}`,
                        title: `Clash ${i}`,
                        day: add(today, 1),
                        from: clock(9) + i * 15,
                        to: clock(12),
                      }))
                    : []),
                ]
          }
          allDay={
            sample === 'None'
              ? []
              : [
                  {
                    id: 'k',
                    title: name('Kyoto'),
                    from: add(today, -1),
                    to: add(today, 6),
                    tone: 3,
                  },
                  { id: 'r', title: name('Rent is due'), from: today, kind: 'outline', tone: 2 },
                ]
          }
          open={(id) => tell(`Opened ${id}`)}
          create={(day, from, to) => {
            tell(`Created on ${day} from ${from} to ${to}`);
            place([
              ...blocks,
              { id: `new${blocks.length}`, title: 'Something new', day, from, to },
            ]);
          }}
          move={(id, day, from, to) => {
            tell(`Moved ${id} to ${day} from ${from} to ${to}`);
            place(blocks.map((b) => (b.id === id ? { ...b, day, from, to } : b)));
          }}
        />
      </section>
      <section className="panel">
        <h3>Month, week and year</h3>
        <Month
          {...form}
          label={name('June')}
          finding={finding('The third week is the fullest.')}
          month={month}
          turn={turn}
          today={today}
          entries={entries}
          kinds={{ solid: 'Events', outline: 'Birthdays', hatched: 'House' }}
          open={(day) => tell(`Opened ${day}`)}
          openEntry={(id) => tell(`Opened entry ${id}`)}
        />
        <WeekPlaces
          {...form}
          label={name('The table')}
          finding={finding('Two evenings are still free.')}
          days={week}
          today={today}
          slots={[
            { id: 'b', label: name('Breakfast') },
            { id: 'l', label: name('Lunch') },
            { id: 'd', label: name('Dinner'), lead: true },
          ]}
          places={some([
            { day: today, slot: 'd', title: name('Lentil soup'), note: 'Mira cooks' },
            { day: add(today, 1), slot: 'd', title: name('Leftovers'), kind: 'outline' },
            { day: add(today, -1), slot: 'd', title: name('Ramen'), note: 'Out' },
            { day: today, slot: 'b', title: name('Porridge') },
          ])}
          open={(day, slot) => tell(`Opened ${day} ${slot}`)}
        />
        <YearMonths
          {...form}
          label={name('Service year')}
          finding={finding('June is full. Two jobs could move to July.')}
          from="2026-01"
          today={today}
          entries={some(
            Array.from({ length: sample === 'Extreme' ? 80 : 19 }, (_, i) => {
              const day = add(
                assertLocalDate('2026-01-09'),
                (i * (sample === 'Extreme' ? 3 : 37)) % 350,
              );
              return { id: `u${i}`, title: name(`Service ${i + 1}`), day, done: day < today };
            }),
          )}
          openEntry={(id) => tell(`Opened ${id}`)}
        />
      </section>
      <section className="panel">
        <h3>Runway</h3>
        <Runway
          {...form}
          label={name('Money ahead')}
          finding={finding('Lowest on 4 July: about €310, between €220 and €400.')}
          today={today}
          format={euros}
          floor={{ value: 200, label: name('Keep €200') }}
          points={some(bills).map(([ahead, value, label], i) => ({
            day: add(today, ahead),
            value: sample === 'Extreme' && i === 5 ? -90000 : value,
            low: (sample === 'Extreme' && i === 5 ? -90000 : value) - ahead * 6,
            high: (sample === 'Extreme' && i === 5 ? -90000 : value) + ahead * 6,
            label: label && name(label),
          }))}
        />
        <Runway
          {...form}
          smooth
          low={false}
          label={name('Forecast for 24 books')}
          finding={finding('At this pace between 2 October and 20 November.')}
          today={today}
          format={count}
          target={{ value: 24, label: name('24 books') }}
          names={{ value: 'At your pace', range: 'Middle half of recent weeks', past: 'So far' }}
          past={some(
            Array.from({ length: 24 }, (_, i) => ({
              day: add(today, (i - 23) * 7),
              value: Math.floor(i * 0.48),
            })),
          )}
          points={some([
            { day: today, value: 11, low: 11, high: 11 },
            { day: add(today, 60), value: 16, low: 14, high: 19 },
            { day: add(today, 155), value: 24, low: 19, high: 30 },
          ])}
        />
      </section>
      <section className="panel">
        <h3>Freshness</h3>
        <Freshness
          {...form}
          label={name('Around the house')}
          finding={finding('Two things are past their rhythm.')}
          rows={some([
            {
              id: '1',
              label: name('Boiler'),
              since: 72,
              every: 60,
              open: () => tell('Opened Boiler'),
            },
            {
              id: '2',
              label: name('Windows'),
              since: sample === 'Extreme' ? 4000 : 110,
              every: 60,
            },
            { id: '3', label: name('Water filter'), since: 60, every: 60 },
            { id: '4', label: name('Coffee machine'), since: 9, every: 30 },
            { id: '5', label: name('Bed linen'), since: 0, every: 14 },
            { id: '6', label: name('Chimney'), since: null, every: 365 },
          ])}
        />
      </section>
      <section className="panel">
        <h3>Shelf</h3>
        <Shelf
          {...form}
          label={name('Finished this year')}
          finding={finding('60 works, most of them on paper.')}
          open={(id) => tell(`Opened ${id}`)}
          spines={some(
            Array.from({ length: sample === 'Extreme' ? 90 : 60 }, (_, i) => ({
              id: `b${i}`,
              title: name(
                ['Middlemarch', 'The Sea, the Sea', 'Piranesi', 'Austerlitz', 'Gilead', 'Stoner'][
                  i % 6
                ] ?? '',
              ),
              by: ['George Eliot', 'Iris Murdoch', 'Susanna Clarke'][i % 3],
              length:
                sample === 'Extreme' && i === 2
                  ? 9000
                  : i % 11 === 10
                    ? null
                    : 120 + ((i * 97) % 700),
              format: ['Paper', 'E-book', 'Audio', 'Film'][((i * 7) % 5) % 4] ?? 'Paper',
            })),
          )}
        />
        <Shelf
          {...form}
          phone="Shelf"
          unit="chapters"
          label={name('The canon')}
          finding={finding('Luke: 14 of 24 chapters read.')}
          open={(id) => tell(`Opened ${id}`)}
          spines={some([
            {
              id: 'mt',
              title: name('Matthew'),
              length: 28,
              done: 28,
              format: 'Gospel',
              group: 'Gospels',
            },
            {
              id: 'mk',
              title: name('Mark'),
              length: 16,
              done: 3,
              format: 'Gospel',
              group: 'Gospels',
            },
            {
              id: 'lk',
              title: name('Luke'),
              length: 24,
              done: 14,
              format: 'Gospel',
              group: 'Gospels',
            },
            {
              id: 'ro',
              title: name('Romans'),
              length: 16,
              done: 0,
              format: 'Letter',
              group: 'Letters',
            },
          ])}
        />
      </section>
      <section className="panel">
        <h3>Heat</h3>
        <Heat
          {...form}
          label={name('Reading, all year')}
          finding={finding('31 days this spring.')}
          layout="weeks"
          steps={3}
          range={sample === 'None' ? [] : sample === 'One' ? [today] : year}
          values={year.map((_, i) => (i % 7 === 6 ? null : ((i * 5) % 4) / 3))}
          breaks={year.slice(60, 71)}
          keys={{ breaks: name('Away') }}
          onOpen={(day) => tell(`Opened ${day}`)}
          say={(_, v) =>
            v === null ? 'Rest' : v === 0 ? 'Not yet' : `${Math.round(v * 20)} of 20 pages`
          }
        />
        <Heat
          {...form}
          label={name('Mood, all year')}
          layout="year"
          steps={5}
          range={sample === 'None' ? [] : sample === 'One' ? [today] : year}
          values={year.map((_, i) => (i > 168 ? null : (1 + ((i * 3) % 5)) / 5))}
          marks={year.filter((_, i) => i % 9 === 2 && i < 168)}
          keys={{ marks: name('A day with writing') }}
          say={(_, v) =>
            v === null
              ? 'No entry'
              : (['Tense', 'Low', 'Even', 'Calm', 'Bright'][Math.round(v * 5) - 1] ?? '')
          }
          onOpen={(day) => tell(`Opened ${day}`)}
        />
        <Heat
          {...form}
          label={name('Weeks inside the plan')}
          layout="strip"
          steps={2}
          range={some(Array.from({ length: 12 }, (_, i) => add(today, (i - 11) * 7)))}
          values={wave(12, 1, 1).map((v) => Math.max(0, Math.min(2, v)) / 2)}
          say={(_, v) => ['outside', 'partly inside', 'inside'][Math.round((v ?? 0) * 2)] ?? ''}
        />
      </section>
    </>
  );
}
export default function Workbench() {
  const [sample, vary] = useState<Sample>('Normal');
  const [day, selectDay] = useState(0);
  const [theme, set] = useState<'light' | 'dark'>('light');
  const [accent, pick] = useState<(typeof accents)[number]>('sage');
  const [density, size] = useState<'compact' | 'balanced' | 'spacious'>('balanced');
  const [sheet, open] = useState(false);
  const [atlas, unfold] = useState(false);
  const [parked, park] = useState(false);
  const [name, write] = useState('Morning walk');
  const [done, check] = useState(false);
  const [failed, retry] = useState(true);
  const [errands, note] = useState(['Bread', 'Stamps']);
  const [packed, pack] = useState<string[]>([]);
  useThemeSync(theme, accent, 'linen', density);
  return (
    <MotionConfig reducedMotion="user">
      <LazyMotion features={domAnimation}>
        <main className="page bench">
          <Brand />
          <Heading title="Field guide" kicker="Trifena · Workbench">
            <Action onClick={() => set(theme === 'dark' ? 'light' : 'dark')}>
              Switch to {theme === 'dark' ? 'light' : 'dark'}
            </Action>
          </Heading>
          <div className="chips">
            {accents.map((a) => (
              <Action key={a} aria-pressed={accent === a} onClick={() => pick(a)}>
                {a}
              </Action>
            ))}
          </div>
          <Tabs values={['compact', 'balanced', 'spacious'] as const} value={density} set={size} />
          <Current
            values={[
              { label: 'Monday', count: 3 },
              { label: 'Sunday', count: 1 },
              { label: 'Friday', count: 6 },
            ]}
            index={day}
            choose={selectDay}
          />
          <Flow order="print">
            <article className="tile tile-2x1">
              <Print motif="quill" />
              <div className="widget stack">
                <h2>In the margins</h2>
                <p>Leave a line for tomorrow.</p>
              </div>
            </article>
            <Ornaments world="letter" order="print" />
          </Flow>
          <section className="stack">
            <h2>The drawings</h2>
            <div className="line">
              {(
                [
                  ['entwined', 'hill', 'quill', 'moonbough', 'dove', 'wheat', 'rings', 'summit'],
                  ['swallows', 'lotus', 'lovebirds', 'boat', 'nest', 'book', 'cups', 'dandelion'],
                  ['swans', 'trees', 'lantern', 'wildflowers', 'sprouts', 'blossom', 'acorn'],
                  ['falling'],
                ] as const
              )
                .flat()
                .map((motif) => (
                  <Print key={motif} motif={motif} />
                ))}
            </div>
          </section>
          <div className="panorama">
            <Landscape />
            <span className="eyebrow">Type and setting</span>
            <h2>A home for the everyday.</h2>
          </div>
          <section className="stack">
            <h2>Controls and spaces</h2>
            <div className="line">
              <Action tone="primary" onClick={() => open(true)}>
                Open sheet
              </Action>
              <Action tone="tonal" onClick={() => check(!done)}>
                {done ? 'Undo' : 'Check in'}
              </Action>
              <Ring value={done ? 1 : 0.4} />
              <Action disabled>Unavailable</Action>
            </div>
            <div className="line">
              {['private', 'partner', 'circle'].map((scope) => (
                <span key={scope} data-space={scope} className="switch-space">
                  {scope}
                </span>
              ))}
            </div>
            <label className="field">
              Notebook
              <input placeholder="Try the keyboard focus ring" />
            </label>
            <label className="field period">
              Show
              <select>
                <option>Every kind</option>
                <option>Only mine</option>
              </select>
            </label>
          </section>
          <section className="stack">
            <h2>Rows and days</h2>
            <SwitchRow
              title="Share totals"
              note="Numbers only, never the words behind them."
              label="Share totals"
              checked={done}
              set={check}
            />
            <Options
              title="Share with"
              options={[
                ['off', 'Nobody'],
                ['on', 'The circle'],
              ]}
              value={done ? 'on' : 'off'}
              set={(next) => check(next === 'on')}
            />
            <Dated day={assertLocalDate('2026-06-06')} today={assertLocalDate('2026-06-06')}>
              <div className="entry">
                <Tick label="Morning walk done" on={done} set={check} />
                <div className="entry-name">
                  <strong>Morning walk</strong>
                  <small>By the river, 20 minutes</small>
                </div>
              </div>
              {errands.map((name) => (
                <TickRow
                  key={name}
                  label={name}
                  on={packed.includes(name)}
                  set={(on) => pack(on ? [...packed, name] : packed.filter((p) => p !== name))}
                />
              ))}
              <QuickAdd
                label="New errand"
                placeholder="Something to pick up"
                add={(name) => note([...errands.filter((e) => e !== name), name])}
              />
            </Dated>
          </section>
          <section className="stack">
            <h2>Reading and writing</h2>
            <div className="manuscript">
              <p className="prose">
                We walked to the edge of the river just before sunrise. Across the water the first
                kitchen light came on.
              </p>
            </div>
          </section>
          <section className="stack">
            <h2>Figures and comparisons</h2>
            <div className="split">
              <Stat label="This week" value="87 min">
                <Spark values={amounts} label="Minutes per day" />
              </Stat>
              <Meter label="Reading" ratio={0.7} expected={0.5} detail="7 of 10" />
              <Bars
                rows={[
                  { id: 'a', label: 'Walking', value: 45 },
                  { id: 'b', label: 'Cycling', value: 18 },
                ]}
                format={plot.format}
              />
            </div>
            <div className="split">
              <Trend {...plot} label="Time outdoors" />
              <Columns {...plot} label="Time by day" />
            </div>
            <Heat range={week} values={amounts.map((v) => (v === null ? null : v / 23))} />
            <Ledger
              caption="Week"
              rows={week}
              rowKey={(d) => d}
              columns={[
                { label: 'Local day', role: 'lead', cell: (d) => d },
                { label: 'Minutes', role: 'figure', cell: (d) => amounts[week.indexOf(d)] ?? '—' },
              ]}
            />
          </section>
          <section className="stack" data-sample={sample}>
            <h2>Chart forms</h2>
            <Tabs values={samples} value={sample} set={vary} />
            <Forms key={sample} sample={sample} />
          </section>
          <section className="stack">
            <h2>Feedback</h2>
            {failed ? (
              <Problem retry={() => retry(false)}>
                A sample sync error. Your draft is on this device.
              </Problem>
            ) : (
              <Action onClick={() => retry(true)}>Show error</Action>
            )}
            <Recover
              title="This part did not open"
              details="TypeError: Failed to fetch dynamically imported module"
              actions={<Action tone="primary">Reload</Action>}
            >
              The rest of the page still works. Nothing you wrote is lost.
            </Recover>
            <div className="split">
              <Empty>
                There’s room for a new ritual.
                <Action tone="primary" onClick={() => open(true)}>
                  Start here
                </Action>
              </Empty>
              <Skeleton shape="widget" />
            </div>
          </section>
          <details>
            <summary>Semantic tokens</summary>
            <dl>
              {tokenNames.map((key) => (
                <div className="line rule" key={key}>
                  <dt className="grow">{key}</dt>
                  <dd>
                    <code>{token(key)}</code>
                  </dd>
                </div>
              ))}
            </dl>
          </details>
          <div className="line">
            <Action onClick={() => unfold(true)}>Almanac</Action>
            {parked && (
              <Action
                onClick={() => {
                  park(false);
                  open(true);
                }}
              >
                Draft Shelf
              </Action>
            )}
          </div>
          {atlas && (
            <Sheet almanac title="Almanac" close={() => unfold(false)}>
              <Action onClick={() => unfold(false)}>Home</Action>
            </Sheet>
          )}
          {sheet && (
            <Stow.Provider
              value={() => {
                park(true);
                open(false);
              }}
            >
              <Sheet stowable title="A small ritual" close={() => open(false)}>
                <label className="field">
                  Name
                  <input value={name} onChange={(e) => write(e.target.value)} />
                </label>
                <Action
                  tone="primary"
                  onClick={() => {
                    check(true);
                    open(false);
                  }}
                >
                  Check in
                </Action>
              </Sheet>
            </Stow.Provider>
          )}
        </main>
      </LazyMotion>
    </MotionConfig>
  );
}
