import { useSpace } from '@core/connections/Spaces';
import { base, change } from '@core/data/documents';
import type { Item } from '@core/data/items';
import { useRows } from '@core/data/useRows';
import { weeklyReport } from '@core/insights/digest';
import { useShellStore } from '@core/state/shellStore';
import {
  addDaysLocalDate as addDays,
  formatLocalDate as format,
  getTodayLocalDate,
  type LocalDateString,
} from '@shared/dates/localDate';
import { useEffect, useRef, useState } from 'react';
import { Stat } from '../../design-system/Figures';
import { Action } from '../../design-system/Primitives';
import { digestText, digestWeek, rangeFor, type Snapshot } from './engine';
import { asked, gather, providers } from './useSeries';

const sixHours = 6 * 3_600_000;
/** Keeps a result as a small private record. It is worked out again only when it has gone stale. */
function useSnapshot(
  id: string,
  recent: (s: Snapshot) => boolean,
  build: (all: boolean) => Promise<Snapshot>,
) {
  const { repo, profile, mine, space, settled, unseen } = useSpace();
  // What was left out joins as soon as its records are here, not when the result has gone stale.
  const fresh = (s: Snapshot) =>
    recent(s) && (s.missing ?? []).every((plugin) => unseen.includes(plugin));
  const uid = profile.uid;
  const path = `users/${uid}/modules/analytics/items`;
  const [made, set] = useState<Snapshot>();
  const [failed, fail] = useState(false);
  const kept = useRows<Item<Snapshot>>(repo, mine ? path : '', { id }, 1);
  const stored = kept.rows?.[0];
  const [busy, wait] = useState(false);
  const maker = useRef(build);
  maker.current = build;
  const check = useRef(fresh);
  check.current = fresh;
  async function refresh(all: boolean, prior?: Item<Snapshot> | null) {
    wait(true);
    try {
      const payload = await maker.current(all);
      set(payload);
      if (!mine) return;
      const old = prior ?? stored;
      const item: Item<Snapshot> = {
        ...(old ?? base(id)),
        updatedAt: new Date().toISOString(),
        revision: (old?.revision ?? 0) + 1,
        author: uid,
        shared: false,
        cap: 'full_edit',
        payload,
      };
      repo.post([change(path, item)]);
    } catch {
      fail(true);
      useShellStore.getState().pushToast({ message: 'Insights will refresh when you reconnect.' });
    } finally {
      wait(false);
    }
  }
  const run = useRef(refresh);
  run.current = refresh;
  const latest = useRef(stored);
  latest.current = stored;
  const known = settled && kept.settled;
  const stale = !!stored && !fresh(stored.payload);
  useEffect(() => {
    set(undefined);
    // Reading someone else's modules costs reads for both, so it waits to be asked.
    if (!mine || !known) return;
    const item = latest.current;
    if (!item || !check.current(item.payload)) void run.current(false, item);
  }, [path, id, mine, known, stale, space.root]);
  // Undefined while the answer is still open, null when there is none.
  const snapshot = made ?? stored?.payload ?? (mine && !failed ? undefined : null);
  return { snapshot, busy, refresh: () => refresh(true) };
}
export function Numbers() {
  const session = useSpace();
  const today = getTodayLocalDate(session.profile.timezone);
  const enabled = providers(session).map((p) => p.id);
  const { snapshot, busy, refresh } = useSnapshot(
    'numbers',
    (s) => s.day === today && Date.now() - Date.parse(s.asOf) < sixHours,
    async (all) => {
      const range = rangeFor('7 days', today);
      const { numbers, absent } = await gather(session, range, false, all);
      return {
        kind: 'numbers',
        title: 'Last seven days',
        day: today,
        asOf: new Date().toISOString(),
        final: true,
        numbers: numbers.map(({ id, pluginId, label, formattedValue }) => ({
          id,
          pluginId,
          label,
          formattedValue,
        })),
        lines: [],
        missing: absent,
      };
    },
  );
  const shown = snapshot?.numbers.filter((n) => enabled.includes(n.pluginId)) ?? [];
  return (
    <div className="widget stack">
      <div className="line">
        <h2 className="grow">Last seven days</h2>
        <Action disabled={busy} onClick={() => void refresh()}>
          {busy ? 'Adding up…' : snapshot ? 'Refresh' : 'Show numbers'}
        </Action>
        <Action onClick={() => session.navigate('/p/analytics')}>Open insights</Action>
      </div>
      {shown.length ? (
        <div className="stats">
          {shown.slice(0, 8).map((n) => (
            <Stat key={n.id} label={n.label} value={n.formattedValue} />
          ))}
        </div>
      ) : (
        <p className="quiet">
          {enabled.length
            ? 'Numbers from the modules you use will settle here.'
            : 'Turn on a module and its numbers will settle here.'}
        </p>
      )}
      <Uncounted snapshot={snapshot} />
    </div>
  );
}
/** A number that is missing without a word would look like nothing had happened. */
function Uncounted({ snapshot, count }: { snapshot?: Snapshot | null; count?: () => void }) {
  const { configs, registry } = useSpace();
  const names = (snapshot?.missing ?? []).flatMap((id) =>
    configs.some((c) => c.enabled && c.pluginId === id)
      ? (registry.getById(id)?.displayName ?? [])
      : [],
  );
  if (!names.length) return null;
  const list = new Intl.ListFormat(undefined, { type: 'conjunction' }).format(names);
  return (
    <>
      <p className="quiet">Not counted yet: {list}.</p>
      {count && <Action onClick={count}>Count {names.length === 1 ? 'it' : 'them'} too</Action>}
    </>
  );
}
export function useDigest(start: LocalDateString, final: boolean) {
  const session = useSpace();
  return useSnapshot(
    `digest_${start}`,
    (s) => s.final || (!final && Date.now() - Date.parse(s.asOf) < sixHours),
    async (all) => {
      const context = asked(session.context, all);
      const { lines, missing } = await weeklyReport({ ...session, context }, start);
      return {
        kind: 'digest',
        title: `Week of ${format(start)}`,
        day: start,
        asOf: new Date().toISOString(),
        final,
        numbers: [],
        lines: lines.filter((l) => l.pluginId !== 'analytics'),
        missing,
      };
    },
  );
}
export function DigestLines({ snapshot, count }: { snapshot: Snapshot; count?: () => void }) {
  const { configs } = useSpace();
  const lines = snapshot.lines.filter((l) =>
    configs.some((c) => c.enabled && c.pluginId === l.pluginId),
  );
  const missing = <Uncounted snapshot={snapshot} count={count} />;
  if (!lines.length && snapshot.missing?.length) return missing;
  if (!lines.length)
    return <p className="quiet">A quiet week. Nothing to report is a fine report.</p>;
  const said = lines.map((l) => (
    <div key={l.pluginId} className="digest-line">
      <strong className="digest-headline">{l.headline}</strong>
      {l.highlights.map((h) => (
        <p key={h}>{h}</p>
      ))}
    </div>
  ));
  return (
    <>
      {said}
      {missing}
    </>
  );
}
export function CopyDigest({ snapshot }: { snapshot: Snapshot }) {
  const { repo, space, profile, configs } = useSpace();
  const text = digestText(snapshot.lines, snapshot.day, snapshot.title);
  const notesEnabled = configs.some((c) => c.enabled && c.pluginId === 'notes');
  const say = (message: string, tone?: 'positive') =>
    useShellStore.getState().pushToast({ message, ...(tone ? { tone } : {}) });
  async function saveToNotes() {
    const id = `digest-${snapshot.day}`;
    const path = `${space.root}/modules/notes/items`;
    try {
      const old = await repo.read<Item<unknown>>(`${path}/${id}`);
      // A saved digest may have been written in since, so it is never replaced.
      if (old && !old.deletedAt) return say('This digest is already in Notes');
      const fresh = base(id);
      repo.post([
        change(path, {
          ...fresh,
          ...(old ? { createdAt: old.createdAt, revision: old.revision + 1 } : {}),
          author: profile.uid,
          shared: false,
          cap: 'full_edit' as const,
          payload: {
            title: `Weekly Digest · ${snapshot.title}`,
            body: text,
            folder: 'Digests',
            tags: ['digest', 'weekly'],
            pinned: false,
            links: [],
            activity: { [snapshot.day]: 1 },
          },
        }),
      ]);
      say('Weekly digest saved to Notes', 'positive');
    } catch {
      say('Could not save digest to Notes.');
    }
  }
  return (
    <div className="filters">
      <Action
        onClick={() =>
          void navigator.clipboard.writeText(text).then(
            () => say('Digest copied'),
            () => say('This browser did not allow copying.'),
          )
        }
      >
        Copy as text
      </Action>
      {notesEnabled && space.role === 'owner' && (
        <Action tone="tonal" onClick={() => void saveToNotes()}>
          Save to Notes
        </Action>
      )}
    </div>
  );
}
export function Digest() {
  const session = useSpace();
  const today = getTodayLocalDate(session.profile.timezone);
  const { start, final } = digestWeek(today);
  const { snapshot, busy, refresh } = useDigest(start, final);
  return (
    <div className="widget stack">
      <span className="eyebrow">
        {format(start, undefined, { month: 'short', day: 'numeric' })} to{' '}
        {format(addDays(start, 6), undefined, { month: 'short', day: 'numeric' })}
      </span>
      <h2>{final ? 'Last week' : 'Your week'}</h2>
      {snapshot ? (
        <>
          <DigestLines snapshot={snapshot} count={busy ? undefined : () => void refresh()} />
          <CopyDigest snapshot={snapshot} />
        </>
      ) : (
        <Action disabled={busy} onClick={() => void refresh()}>
          {busy || snapshot === undefined ? 'Writing your digest…' : 'Write this week’s digest'}
        </Action>
      )}
    </div>
  );
}
