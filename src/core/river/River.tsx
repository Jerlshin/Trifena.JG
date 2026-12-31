import { useSpace } from '@core/connections/Spaces';
import { turns, useRoomVerbs } from '@core/layout/instruments';
import { parseEntityUri } from '@core/links/types';
import type { TimelineEvent } from '@core/plugins/types';
import { useShellStore } from '@core/state/shellStore';
import { resolveLifeAreas } from '@core/taxonomy/areas';
import { PluginIcon } from '@core/ui/Icon';
import {
  addDaysLocalDate as addDays,
  formatLocalDate as format,
  getTodayLocalDate,
} from '@shared/dates/localDate';
import { Printer } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Current } from '../../design-system/Current';
import { Dated } from '../../design-system/Dated';
import { Action, Heading, Skeleton } from '../../design-system/Primitives';
import { Empty, Tabs } from '../../design-system/Surface';
import { byDay, Story } from './Story';

const spans = [14, 30, 90] as const;

/** Every dated moment from the modules that are on, newest first. */
export default function River() {
  const session = useSpace();
  const { configs, registry, context, profile, preferences, space, navigate } = session;
  const setInspectorItem = useShellStore((s) => s.setInspectorItem);
  const today = getTodayLocalDate(profile.timezone);
  const [view, setView] = useState<'Stream' | 'Story Mode'>('Stream');
  const [span, setSpan] = useState<(typeof spans)[number]>(30);
  const [back, scrub] = useState(0);
  const [pluginFilter, setPluginFilter] = useState('');
  const [areaFilter, setAreaFilter] = useState('');
  const [tagFilter, setTagFilter] = useState('');
  const [events, setEvents] = useState<TimelineEvent[] | null>(null);

  const startDate = addDays(today, 1 - span);
  const endDate = addDays(today, 14); // What is coming up belongs here too.

  const enabledKey = configs
    .filter((c) => c.enabled)
    .map((c) => c.pluginId)
    .join(',');

  useEffect(() => {
    let live = true;
    setEvents(null);
    scrub(0);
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

  const days = useMemo(() => byDay(filtered), [filtered]);
  // Moving back lifts later days off the top, so the chosen day is always the first one shown.
  const skip = Math.min(back, Math.max(0, days.length - 1));

  const past = useMemo(() => filtered.filter((e) => e.date <= today), [filtered, today]);

  function openEvent(ev: TimelineEvent) {
    const { pluginId, id } = parseEntityUri(ev.uri) ?? ev;
    const found = session.index.find((i) => i.id === id && i.pluginId === pluginId);
    if (found) {
      setInspectorItem(found);
      return;
    }
    navigate(ev.routePath);
  }

  useRoomVerbs([
    ...turns(['Stream', 'Story Mode'] as const, setView),
    [
      'Latest',
      () => {
        scrub(0);
        setView('Stream');
        setTagFilter('');
        setAreaFilter('');
        setPluginFilter('');
      },
    ],
  ]);
  const lens = tagFilter
    ? `#${tagFilter}`
    : areaFilter
      ? (areas.find((a) => a.id === areaFilter)?.label ?? areaFilter)
      : '';
  return (
    <div className="page broad showcase river">
      <Heading title="The River" kicker={`${space.title} · ${format(today)}`}>
        {view === 'Story Mode' && past.length > 0 && (
          <Action tone="tonal" onClick={() => window.print()}>
            <Printer size={16} aria-hidden="true" />
            Print chapter
          </Action>
        )}
      </Heading>
      <div className="page-stock">
        <Tabs values={['Stream', 'Story Mode'] as const} value={view} set={setView} />
        <div className="river-tools">
          <fieldset className="filters">
            <legend className="sr-only">How far back</legend>
            {spans.map((n) => (
              <Action key={n} aria-pressed={span === n} onClick={() => setSpan(n)}>
                {n} days
              </Action>
            ))}
          </fieldset>
          <details className="river-filters">
            <summary>
              Filter moments
              {pluginFilter || areaFilter || tagFilter
                ? ` · ${[pluginFilter, areaFilter, tagFilter].filter(Boolean).length} active`
                : ''}
            </summary>
            <div className="controls">
              <label className="field">
                Module
                <select
                  value={pluginFilter}
                  onChange={(e) => {
                    scrub(0);
                    setPluginFilter(e.target.value);
                  }}
                >
                  <option value="">Everything</option>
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
                <select
                  value={areaFilter}
                  onChange={(e) => {
                    scrub(0);
                    setAreaFilter(e.target.value);
                  }}
                >
                  <option value="">All areas</option>
                  {areas.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.label}
                    </option>
                  ))}
                </select>
              </label>
              {allTags.length > 0 && (
                <label className="field">
                  Tag
                  <select
                    value={tagFilter}
                    onChange={(e) => {
                      scrub(0);
                      setTagFilter(e.target.value);
                    }}
                  >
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
            {(pluginFilter || areaFilter || tagFilter) && (
              <Action
                onClick={() => {
                  setPluginFilter('');
                  setAreaFilter('');
                  setTagFilter('');
                  scrub(0);
                }}
              >
                Clear filters
              </Action>
            )}
          </details>
        </div>
        {events === null ? (
          <Skeleton label="Gathering your days…" shape="ledger" />
        ) : (view === 'Stream' ? days : past).length === 0 ? (
          <Empty>
            <h2>
              {pluginFilter || areaFilter || tagFilter
                ? 'No moments match this view.'
                : 'A quiet stretch of water.'}
            </h2>
            <p>
              Nothing in these days yet. A habit, a check-in, a note or an expense shows up here on
              the day it belongs to.
            </p>
          </Empty>
        ) : view === 'Story Mode' ? (
          <Story
            title={lens || (space.circle ? space.title : `${profile.displayName}’s recent days`)}
            from={startDate}
            to={today}
            events={past}
          />
        ) : (
          <>
            <Current
              values={days.map(([day, items]) => ({ label: format(day), count: items.length }))}
              index={skip}
              choose={scrub}
            />
            <div className="river-days">
              {days.slice(skip).map(([day, items]) => (
                <Dated key={day} day={day} today={today}>
                  {items.map((ev) => {
                    const manifest = registry.getById(ev.pluginId);
                    return (
                      <div key={`${ev.pluginId}:${ev.id}`} className="entry moment">
                        {manifest && <PluginIcon name={manifest.icon} />}
                        <button type="button" className="entry-name" onClick={() => openEvent(ev)}>
                          <strong>{ev.title}</strong>
                          <small>
                            {[
                              manifest?.displayName,
                              ev.subtitle,
                              ...(ev.tags ?? []).slice(0, 2).map((t) => `#${t}`),
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </small>
                        </button>
                      </div>
                    );
                  })}
                </Dated>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
