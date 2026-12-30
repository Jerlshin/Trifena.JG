import { useSpace } from '@core/connections/Spaces';
import { base, change } from '@core/data/documents';
import type { Item } from '@core/data/items';
import { weeklyDigest } from '@core/insights/digest';
import { useShellStore } from '@core/state/shellStore';
import { Stat } from '@core/ui/Figures';
import {
  addDaysLocalDate as addDays,
  formatLocalDate as format,
  getTodayLocalDate,
  type LocalDateString,
} from '@shared/dates/localDate';
import { useEffect, useRef, useState } from 'react';
import { digestText, digestWeek, rangeFor, type Snapshot } from './engine';
import { gather, providers } from './useSeries';

const sixHours = 6 * 3_600_000;
/** Keeps a result as a small private record. It is worked out again only when it has gone stale. */
function useSnapshot(id: string, fresh: (s: Snapshot) => boolean, build: () => Promise<Snapshot>) {
  const { repo, profile, mine, space, ready } = useSpace();
  const uid = profile.uid;
  const path = `users/${uid}/modules/analytics/items`;
  const [snapshot, set] = useState<Snapshot | null>();
  const [busy, wait] = useState(false);
  const maker = useRef(build);
  maker.current = build;
  const check = useRef(fresh);
  check.current = fresh;
  async function refresh(prior?: Item<Snapshot> | null) {
    wait(true);
    try {
      const payload = await maker.current();
      set(payload);
      if (!mine) return;
      const old = prior === undefined ? await repo.read<Item<Snapshot>>(`${path}/${id}`) : prior;
      const item: Item<Snapshot> = {
        ...(old ?? base(id)),
        updatedAt: new Date().toISOString(),
        revision: (old?.revision ?? 0) + 1,
        author: uid,
        shared: false,
        cap: 'full_edit',
        payload,
      };
      await repo.write([change(path, item)]);
    } catch {
      useShellStore.getState().pushToast({ message: 'Insights will refresh when you reconnect.' });
    } finally {
      wait(false);
    }
  }
  const run = useRef(refresh);
  run.current = refresh;
  useEffect(() => {
    set(undefined);
    // Reading someone else's modules costs reads for both, so it waits to be asked.
    if (!mine) {
      set(null);
      return;
    }
    if (!ready) return;
    let live = true;
    void repo
      .read<Item<Snapshot>>(`${path}/${id}`)
      .then((item) => {
        if (!live) return;
        if (item) set(item.payload);
        if (!item || !check.current(item.payload)) void run.current(item);
      })
      .catch(() => {
        if (live) set(null);
      });
    return () => {
      live = false;
    };
  }, [repo, path, id, mine, ready, space.root]);
  return { snapshot, busy, refresh: () => refresh() };
}
export function Numbers() {
  const session = useSpace();
  const today = getTodayLocalDate(session.profile.timezone);
  const enabled = providers(session).map((p) => p.id);
  const { snapshot, busy, refresh } = useSnapshot(
    'numbers',
    (s) => s.day === today && Date.now() - Date.parse(s.asOf) < sixHours,
    async () => {
      const { numbers } = await gather(session, rangeFor('7 days', today), false);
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
      };
    },
  );
  const shown = snapshot?.numbers.filter((n) => enabled.includes(n.pluginId)) ?? [];
  return (
    <div className="widget stack">
      <div className="line">
        <h2 className="grow">Last seven days</h2>
        <button type="button" className="action" disabled={busy} onClick={() => void refresh()}>
          {busy ? 'Adding up…' : snapshot ? 'Refresh' : 'Show numbers'}
        </button>
        <button type="button" className="action" onClick={() => session.navigate('/p/analytics')}>
          Open insights
        </button>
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
    </div>
  );
}
export function useDigest(start: LocalDateString, final: boolean) {
  const session = useSpace();
  return useSnapshot(
    `digest_${start}`,
    (s) => s.final || (!final && Date.now() - Date.parse(s.asOf) < sixHours),
    async () => ({
      kind: 'digest',
      title: `Week of ${format(start)}`,
      day: start,
      asOf: new Date().toISOString(),
      final,
      numbers: [],
      lines: (await weeklyDigest(session, start)).filter((l) => l.pluginId !== 'analytics'),
    }),
  );
}
export function DigestLines({ snapshot }: { snapshot: Snapshot }) {
  const { configs } = useSpace();
  const lines = snapshot.lines.filter((l) =>
    configs.some((c) => c.enabled && c.pluginId === l.pluginId),
  );
  if (!lines.length)
    return <p className="quiet">A quiet week. Nothing to report is a fine report.</p>;
  return lines.map((l) => (
    <div key={l.pluginId} className="rule">
      <strong>{l.headline}</strong>
      {l.highlights.map((h) => (
        <span className="block quiet" key={h}>
          {h}
        </span>
      ))}
    </div>
  ));
}
export function CopyDigest({ snapshot }: { snapshot: Snapshot }) {
  const { repo, space, profile, configs } = useSpace();
  const text = digestText(snapshot.lines, snapshot.day, snapshot.title);
  const notesEnabled = configs.some((c) => c.enabled && c.pluginId === 'notes');
  const saveToNotes = async () => {
    const id = `digest-${snapshot.day}`;
    const noteItem = {
      ...base(id),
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
    };
    try {
      await repo.write([change(`${space.root}/modules/notes/items`, noteItem)]);
      useShellStore
        .getState()
        .pushToast({ message: 'Weekly digest saved to Notes', tone: 'positive' });
    } catch {
      useShellStore.getState().pushToast({ message: 'Could not save digest to Notes.' });
    }
  };
  return (
    <div className="line">
      <button
        type="button"
        className="action"
        onClick={() =>
          void navigator.clipboard.writeText(text).then(
            () => useShellStore.getState().pushToast({ message: 'Digest copied' }),
            () =>
              useShellStore
                .getState()
                .pushToast({ message: 'This browser did not allow copying.' }),
          )
        }
      >
        Copy as text
      </button>
      {notesEnabled && space.role === 'owner' && (
        <button type="button" className="action tonal" onClick={() => void saveToNotes()}>
          Save to Notes
        </button>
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
          <DigestLines snapshot={snapshot} />
          <CopyDigest snapshot={snapshot} />
        </>
      ) : (
        <button type="button" className="action" disabled={busy} onClick={() => void refresh()}>
          {busy || snapshot === undefined ? 'Writing your digest…' : 'Write this week’s digest'}
        </button>
      )}
    </div>
  );
}
