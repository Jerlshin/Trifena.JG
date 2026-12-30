import { useSpace } from '@core/connections/Spaces';
import type { TimelineEvent } from '@core/plugins/types';
import { useShellStore } from '@core/state/shellStore';
import { resolveLifeAreas } from '@core/taxonomy/areas';
import { PluginIcon } from '@core/ui/Icon';
import { Empty, Tabs } from '@core/ui/Surface';
import {
  addDaysLocalDate as addDays,
  assertLocalDate,
  formatLocalDate as format,
  getTodayLocalDate,
  type LocalDateString,
} from '@shared/dates/localDate';
import { Printer } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

type WindowSpan = '14 days' | '30 days' | '90 days';
type RiverView = 'Stream' | 'Story Mode';

/**
 * The River — Unified Living Life Timeline & Story Mode.
 * Aggregates dated moments from every enabled module via `timelineProvider` with zero direct
 * plugin-to-plugin coupling.
 */
export default function River() {
  const session = useSpace();
  const { configs, registry, context, profile, preferences, space, navigate } = session;
  const setInspectorItem = useShellStore((s) => s.setInspectorItem);
  const today = getTodayLocalDate(profile.timezone);
  const [view, setView] = useState<RiverView>('Stream');
  const [span, setSpan] = useState<WindowSpan>('30 days');
  const [pluginFilter, setPluginFilter] = useState('');
  const [areaFilter, setAreaFilter] = useState('');
  const [tagFilter, setTagFilter] = useState('');
  const [events, setEvents] = useState<TimelineEvent[] | null>(null);

  const length = span === '14 days' ? 14 : span === '90 days' ? 90 : 30;
  const startDate = addDays(today, 1 - length);
  const endDate = addDays(today, 14); // Include near-upcoming milestones & trips!

  const enabledKey = configs
    .filter((c) => c.enabled)
    .map((c) => c.pluginId)
    .join(',');

  useEffect(() => {
    let live = true;
    setEvents(null);
    const activePlugins = configs
      .filter((c) => c.enabled)
      .map((c) => registry.getById(c.pluginId))
      .filter((p): p is NonNullable<typeof p> => Boolean(p?.timelineProvider));

    void Promise.all(
      activePlugins.map((p) =>
        p.timelineProvider
          ?.projectTimeline(context(p.id), { startDate, endDate })
          .catch(() => [] as TimelineEvent[]),
      ),
    ).then((groups) => {
      if (!live) return;
      const flat = groups
        .flatMap((g) => g ?? [])
        .sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
      setEvents(flat);
    });
    return () => {
      live = false;
    };
  }, [space.root, enabledKey, startDate, endDate]);

  const areas = resolveLifeAreas(preferences.lifeAreas);
  const allTags = useMemo(
    () =>
      [...new Set((events ?? []).flatMap((e) => e.tags ?? []).filter(Boolean))].sort().slice(0, 20),
    [events],
  );

  const filtered = useMemo(
    () =>
      (events ?? []).filter(
        (e) =>
          (!pluginFilter || e.pluginId === pluginFilter) &&
          (!areaFilter || e.areaId === areaFilter) &&
          (!tagFilter || e.tags?.includes(tagFilter)),
      ),
    [events, pluginFilter, areaFilter, tagFilter],
  );

  const groupedDays = useMemo(() => {
    const map = new Map<string, TimelineEvent[]>();
    for (const ev of filtered) {
      const list = map.get(ev.date) ?? [];
      list.push(ev);
      map.set(ev.date, list);
    }
    return [...map.entries()].sort(([a], [b]) => b.localeCompare(a));
  }, [filtered]);

  function openEvent(ev: TimelineEvent) {
    const found = session.index.find((i) => i.id === ev.id && i.pluginId === ev.pluginId);
    if (found) {
      setInspectorItem(found);
      return;
    }
    navigate(ev.routePath);
  }

  return (
    <div className="page">
      <span className="eyebrow">{space.title} · Unified Timeline</span>
      <div className="line">
        <h1 className="grow">The River</h1>
        {view === 'Story Mode' && (
          <button type="button" className="action tonal no-print" onClick={() => window.print()}>
            <Printer size={16} aria-hidden="true" />
            Print chapter
          </button>
        )}
      </div>
      <p className="quiet">
        Every enabled module woven onto one chronological spine — scrub your days, filter by Life
        Area, or switch to Story Mode for an editorial chapter.
      </p>

      <div className="line no-print">
        <Tabs values={['Stream', 'Story Mode'] as const} value={view} set={setView} />
        <Tabs values={['14 days', '30 days', '90 days'] as const} value={span} set={setSpan} />
      </div>

      <div className="split no-print">
        <label className="field">
          Module
          <select value={pluginFilter} onChange={(e) => setPluginFilter(e.target.value)}>
            <option value="">All enabled modules</option>
            {configs
              .filter((c) => c.enabled)
              .map((c) => {
                const m = registry.getById(c.pluginId);
                return m?.timelineProvider ? (
                  <option key={m.id} value={m.id}>
                    {m.displayName}
                  </option>
                ) : null;
              })}
          </select>
        </label>
        <label className="field">
          Life Area
          <select value={areaFilter} onChange={(e) => setAreaFilter(e.target.value)}>
            <option value="">All life areas</option>
            {areas.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label}
              </option>
            ))}
          </select>
        </label>
        {allTags.length > 0 && (
          <label className="field">
            Tag lens
            <select value={tagFilter} onChange={(e) => setTagFilter(e.target.value)}>
              <option value="">Any tag</option>
              {allTags.map((t) => (
                <option key={t} value={t}>
                  #{t}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {events === null ? (
        <p className="quiet" role="status">
          Weaving your timeline…
        </p>
      ) : groupedDays.length === 0 ? (
        <Empty>
          Nothing flows through this window yet. Log a habit, journal check-in, note, verse, or
          expense and it appears here automatically.
        </Empty>
      ) : view === 'Story Mode' ? (
        <article className="panel stack">
          <span className="eyebrow">
            Editorial Chapter · {format(startDate, undefined, { month: 'short', day: 'numeric' })}{' '}
            to {format(today, undefined, { month: 'short', day: 'numeric' })}
          </span>
          <h2 className="font-editorial text-3xl">
            {tagFilter
              ? `Chapter: #${tagFilter}`
              : areaFilter
                ? `Chapter: ${areas.find((a) => a.id === areaFilter)?.label ?? areaFilter}`
                : `${profile.displayName}’s Recent Days`}
          </h2>
          <p className="quiet">
            {filtered.length} moments across {groupedDays.length}{' '}
            {groupedDays.length === 1 ? 'day' : 'days'}.
          </p>
          <hr />
          {groupedDays.map(([dateStr, items]) => (
            <section key={dateStr} className="stack tight">
              <h3 className="font-editorial text-xl">
                {format(assertLocalDate(dateStr) as LocalDateString, undefined, {
                  weekday: 'long',
                  month: 'long',
                  day: 'numeric',
                })}
              </h3>
              <ul className="stack tight">
                {items.map((ev) => {
                  const manifest = registry.getById(ev.pluginId);
                  return (
                    <li key={`${ev.pluginId}:${ev.id}:${ev.date}`} className="line">
                      <span className={`pill ${ev.tone ?? 'neutral'}`}>
                        {manifest?.displayName.split(' ')[0] ?? ev.pluginId}
                      </span>
                      <span className="grow">
                        <strong>{ev.title}</strong>
                        {ev.subtitle && <span className="quiet"> — {ev.subtitle}</span>}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </article>
      ) : (
        <div className="stack">
          {groupedDays.map(([dateStr, items]) => (
            <section key={dateStr} className="panel stack tight">
              <div className="line">
                <h2 className="grow">
                  {dateStr === today
                    ? 'Today'
                    : format(assertLocalDate(dateStr) as LocalDateString, undefined, {
                        weekday: 'short',
                        month: 'short',
                        day: 'numeric',
                      })}
                </h2>
                <span className="quiet tabular-nums">{dateStr}</span>
              </div>
              {items.map((ev) => {
                const manifest = registry.getById(ev.pluginId);
                return (
                  <button
                    key={`${ev.pluginId}:${ev.id}:${ev.date}`}
                    type="button"
                    className="list-button rule"
                    onClick={() => openEvent(ev)}
                  >
                    <span className={`pill ${ev.tone ?? 'accent'}`}>
                      {manifest && <PluginIcon name={manifest.icon} className="h-3.5 w-3.5" />}
                      {manifest?.displayName.split(' ')[0] ?? ev.pluginId}
                    </span>
                    <span className="grow min-w-0">
                      <strong>{ev.title}</strong>
                      {ev.subtitle && <span className="block quiet truncate">{ev.subtitle}</span>}
                    </span>
                    {ev.tags && ev.tags.length > 0 && <span className="quiet">#{ev.tags[0]}</span>}
                  </button>
                );
              })}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
