import { useSpace } from '@core/connections/Spaces';
import type { NormalizedTimeSeries as Series } from '@core/plugins/types';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { type TouchEvent, useMemo, useRef, useState } from 'react';
import { Trend } from '../../design-system/Charts';
import { Action, Skeleton } from '../../design-system/Primitives';
import { Empty, Sheet } from '../../design-system/Surface';
import { SwitchRow } from '../../design-system/Switch';
import { Behind, type Source } from './Behind';
import { daily, enoughDays, type Link } from './engine';
import { chosen, type Finder } from './find';
import { AsOf, Uncounted } from './Glance';
import { providers } from './rooms';
import { usePrefs } from './store';
import { days as count, proof, say, sentence, shortDay, link as strength } from './words';

/** Both measures over the same dates. Each has its own scale, because hours and money share none. */
export function Together({
  a,
  b,
  days,
  finding,
}: {
  a: Series;
  b: Series;
  days: Finder['days'];
  finding?: string;
}) {
  const [behind, open] = useState<Source>();
  return (
    <>
      <Trend
        label={`${a.label} and ${b.label}`}
        finding={finding}
        scales="own"
        labels={days.map(shortDay)}
        series={[a, b].map((s, i) => ({
          id: s.seriesId,
          label: s.label,
          values: daily(s, days),
          slot: i ? (2 as const) : ('water' as const),
          format: (v: number) => say(s, v),
          axis: (v: number) => say(s, v, true),
        }))}
        format={(v) => say(a, v)}
        open={(i) => {
          const day = days[i];
          if (day)
            open({ room: a.pluginId, title: a.label, range: { startDate: day, endDate: day } });
        }}
      />
      {behind && <Behind source={behind} close={() => open(undefined)} />}
    </>
  );
}

/** The two averages of a finding, drawn from zero, so a small difference looks small. */
export function Proof({ link }: { link: Link }) {
  const rows = proof(link);
  const most = Math.max(...rows.map((r) => Math.abs(r.value)));
  return (
    <dl className="proof-bars">
      {rows.map((r, i) => (
        <div key={r.id} data-first={!i}>
          <dt>{r.label}</dt>
          <dd>
            <i
              aria-hidden="true"
              style={{ width: `${most ? (Math.abs(r.value) / most) * 100 : 0}%` }}
            />
            <strong>{r.words}</strong>
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** How many days the second fullest room has. A comparison needs two. */
function soFar(series: readonly Series[]) {
  const rooms = new Map<string, Set<string>>();
  for (const s of series) {
    const row = rooms.get(s.pluginId) ?? new Set();
    for (const p of s.points) row.add(p.date);
    rooms.set(s.pluginId, row);
  }
  return [...rooms.values()].map((r) => r.size).sort((p, q) => q - p)[1] ?? 0;
}
function Compared({ finder, close }: { finder: Finder; close: () => void }) {
  const session = useSpace();
  const { prefs, change } = usePrefs();
  const on = new Set(chosen(finder.series, prefs.compared).map((s) => s.seriesId));
  return (
    <Sheet title="What is compared" close={close}>
      <p className="quiet">
        The more is compared, the clearer each finding has to be. Choose what you wonder about.
      </p>
      {providers(session).map((room) => {
        const own = finder.series.filter((s) => s.pluginId === room.id && s.correlatable);
        if (!own.length) return null;
        return (
          <section key={room.id} aria-label={room.displayName}>
            <h3 className="eyebrow">{room.displayName}</h3>
            {own.map((s) => (
              <SwitchRow
                key={s.seriesId}
                title={s.label}
                note={count(s.points.length)}
                label={`Compare ${s.label}`}
                checked={on.has(s.seriesId)}
                set={(next) => change({ compared: { ...prefs.compared, [s.seriesId]: next } })}
              />
            ))}
          </section>
        );
      })}
    </Sheet>
  );
}
export function Findings({ finder }: { finder: Finder }) {
  const { mine } = useSpace();
  const { canChange } = usePrefs();
  const [at, go] = useState(0);
  const [choosing, choose] = useState(false);
  const start = useRef(0);
  const { found, days, series, report } = finder;
  const links = found?.links ?? [];
  const index = Math.min(at, Math.max(0, links.length - 1));
  const link: Link | undefined = links[index];
  const known = useMemo(() => soFar(series), [series]);
  if (!report || !found)
    return <Skeleton shape="reading" label="Looking at the last twelve weeks…" />;
  const turn = (by: number) => go((index + by + links.length) % links.length);
  const swipe = {
    onTouchStart: (e: TouchEvent) => {
      // A finger on the drawing reads its values, so only the words turn the page.
      const inside = (e.target as Element).closest('figure, svg, .table-scroll');
      start.current = inside ? Number.NaN : (e.touches[0]?.clientX ?? Number.NaN);
    },
    onTouchEnd: (e: TouchEvent) => {
      const moved = (e.changedTouches[0]?.clientX ?? 0) - start.current;
      if (links.length > 1 && Math.abs(moved) > 60) turn(moved < 0 ? 1 : -1);
    },
  };
  const words = link && sentence(link);
  const fresh = links.filter((l) => finder.isNew(l.a.seriesId, l.b.seriesId)).length;
  return (
    <>
      {link && words ? (
        <section className="one-finding" aria-label="Finding" {...swipe}>
          <div className="finding-words">
            {mine && (
              <p className="eyebrow">
                {fresh ? `${fresh} new` : `Nothing new since ${shortDay(finder.since)}`}
              </p>
            )}
            <div className="stack" aria-live="polite">
              <h2 className="finding-title">{words.title}</h2>
              <p className="quiet">{words.detail}</p>
            </div>
            <Proof link={link} />
            {links.length > 1 && (
              <div className="line">
                <Action aria-label="Finding before" onClick={() => turn(-1)}>
                  <ArrowLeft size={18} aria-hidden="true" />
                </Action>
                <span className="quiet">
                  {index + 1} of {links.length}
                </span>
                <Action aria-label="Next finding" onClick={() => turn(1)}>
                  <ArrowRight size={18} aria-hidden="true" />
                </Action>
              </div>
            )}
          </div>
          <Together a={link.a} b={link.b} days={days} />
        </section>
      ) : found.compared ? (
        <section className="finding-none">
          <h2 className="finding-title">Nothing stands out.</h2>
          <p className="quiet">
            {found.compared} comparisons over twelve weeks, and none is clearer than chance would
            make it. That is an answer too.
          </p>
        </section>
      ) : (
        <Empty motif="sprouts">
          <h2>Nothing to compare yet.</h2>
          <p>After two weeks of notes from any two rooms, the first findings appear.</p>
          <p className="quiet">
            {known >= enoughDays
              ? `${count(known)} so far. Something has to change from day to day before it can be compared.`
              : `${known} of ${enoughDays} days so far.`}
          </p>
        </Empty>
      )}
      <Uncounted missing={report.missing} count={finder.busy ? undefined : finder.count} />
      <AsOf at={report.asOf} today={finder.today} />
      <div className="filters">
        {canChange && series.length > 0 && (
          <Action onClick={() => choose(true)}>What is compared</Action>
        )}
      </div>
      <details className="disclosure">
        <summary>How this is worked out</summary>
        {link && <p>{strength(link)}</p>}
        <p>
          Twelve weeks up to yesterday, {found.compared} comparisons on the same day and the day
          after. Days are ranked, so one unusual day cannot create a finding. Neighbouring days
          count for less, because they resemble each other. The more is compared, the clearer each
          finding has to be. A day without a note is unknown and never counted as nothing. It all
          happens on this device.
        </p>
        {found.waiting > 0 && (
          <p>
            {found.waiting} {found.waiting === 1 ? 'pair needs' : 'pairs need'} more days first.
          </p>
        )}
      </details>
      {choosing && <Compared finder={finder} close={() => choose(false)} />}
    </>
  );
}
