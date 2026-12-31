import { useThemeSync } from '@core/theme/useTheme';
import { assertLocalDate } from '@shared/dates/localDate';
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
import { Heat } from '../design-system/Heat';
import { Landscape } from '../design-system/Landscape';
import { Ledger } from '../design-system/Ledger';
import { Action, Heading, Problem, Recover, Skeleton } from '../design-system/Primitives';
import { Print } from '../design-system/Print';
import { Ring } from '../design-system/Ring';
import { Empty, Sheet, Stow, Tabs } from '../design-system/Surface';
import { SwitchRow } from '../design-system/Switch';
import { Tick, TickRow } from '../design-system/Tick';
import { accents } from '../design-system/tokens';

const amounts = [12, 6, null, 23, 9, 18, 19];
const plot = {
  labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
  series: [{ id: 'minutes', label: 'Minutes', values: amounts, slot: 1 as const }],
  format: (v: number) => `${v} min`,
};
const week = amounts.map((_, i) => assertLocalDate(`2026-06-0${i + 1}`));
export default function Workbench() {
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
          </Flow>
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
