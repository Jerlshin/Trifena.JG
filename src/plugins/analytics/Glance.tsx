import { useSpace } from '@core/connections/Spaces';
import { base, change } from '@core/data/documents';
import type { Item } from '@core/data/item';
import { useShellStore } from '@core/state/shellStore';
import {
  addDaysLocalDate as addDays,
  type LocalDateString as Day,
  getTodayLocalDate,
} from '@shared/dates/localDate';
import type { WidgetSize } from '@shared/schemas/base';
import { Crest } from '../../design-system/Crest';
import { Stat } from '../../design-system/Figures';
import { Action, Skeleton } from '../../design-system/Primitives';
import { digestText, digestWeek, type Link, type Snapshot } from './engine';
import { flat, numbersIn, past, providers, seriesIn, useNames, useRooms } from './rooms';
import { type Found, useBudget, useOwn, usePrefs, useWeek } from './store';
import { sentence, shortDay, stretch } from './words';

/** One size, one question: what was found, how the last days were, or the week in words. */
export function Glance({ size = '2x2' }: { size?: WidgetSize }) {
  const { has } = usePrefs();
  if (size === '2x1' || size === '1x1') return <OneFinding wide={size === '2x1'} />;
  return size[0] === '4' && has('digest') ? <Digest /> : <Numbers />;
}

/** A number that is missing without a word would look like nothing had happened. */
export function Uncounted({ missing, count }: { missing: readonly string[]; count?: () => void }) {
  const names = useNames(missing);
  if (!names) return null;
  return (
    <>
      <p className="quiet">Not counted yet: {names}.</p>
      {count && <Action onClick={count}>Count {missing.length === 1 ? 'it' : 'them'} too</Action>}
    </>
  );
}
/** Says how old the answers are, once a day has begun that they know nothing about. */
export function AsOf({ at, today }: { at: number; today: Day }) {
  const { profile } = useSpace();
  if (!at) return null;
  const day = getTodayLocalDate(profile.timezone, new Date(at));
  return day < today ? <p className="quiet">As of {shortDay(day)}.</p> : null;
}

export function Numbers({ most = 8 }: { most?: number }) {
  const session = useSpace();
  const { prefs } = usePrefs();
  const budget = useBudget();
  const today = getTodayLocalDate(session.profile.timezone);
  const { report, busy, count, renew } = useRooms(
    `numbers ${today}`,
    async (hand) => {
      const told = await numbersIn(hand, past(today, 7));
      return { ...told, value: flat(told) };
    },
    budget,
  );
  const rank = (id: string) => (prefs.pins.includes(id) ? prefs.pins.indexOf(id) : 99);
  // Pinned ones first, then whatever has something to tell. A row of zeros tells nothing.
  const shown = [...(report?.value ?? [])]
    .filter((n) => n.value || prefs.pins.includes(n.id))
    .sort((a, b) => rank(a.id) - rank(b.id))
    .slice(0, most);
  return (
    <div className="widget stack">
      <Crest
        kicker="Insights"
        title="Last seven days"
        door="Open insights"
        go={() => session.navigate('/p/analytics')}
      />
      {shown.length ? (
        <div className="stats">
          {shown.map((n) => (
            <Stat key={n.id} label={n.label} value={n.formattedValue} />
          ))}
        </div>
      ) : (
        <p className="quiet">
          {providers(session).length
            ? 'Numbers from the modules you use will settle here.'
            : 'Turn on a module and its numbers will settle here.'}
        </p>
      )}
      <details className="tally-details">
        <summary>{report?.missing.length ? 'Partial totals' : 'About these totals'}</summary>
        <div className="line almanac-foot">
          {report?.missing.length === 1 && <Uncounted missing={report.missing} />}
          {report && report.missing.length > 1 && (
            <p className="quiet">{report.missing.length} rooms are not counted yet.</p>
          )}
          {report && <AsOf at={report.asOf} today={today} />}
          <Action tone="ghost" disabled={busy} onClick={report?.missing.length ? count : renew}>
            {busy ? 'Adding up…' : report?.missing.length ? 'Count now' : 'Refresh'}
          </Action>
        </div>
      </details>
    </div>
  );
}

/** Turns kept ids back into measures. Undefined when a measure is not on this device or is gone. */
export function linkOf(
  kept: Found['links'][number],
  series: readonly Link['a'][],
): Link | undefined {
  const [a, b] = [kept.a, kept.b].map((id) => series.find((s) => s.seriesId === id));
  return a && b ? { ...kept, a, b, r: 0, low: 0, high: 0, strength: 'slight' } : undefined;
}
function OneFinding({ wide }: { wide: boolean }) {
  const session = useSpace();
  const budget = useBudget();
  const today = getTodayLocalDate(session.profile.timezone);
  const { item, settled } = useOwn<Found>('findings');
  const found = item?.payload.kind === 'findings' ? item.payload : undefined;
  const { report } = useRooms(
    found?.links.length ? `finding ${today}` : '',
    async (hand) => {
      const told = await seriesIn(hand, past(today, 84));
      return { ...told, value: flat(told) };
    },
    budget,
  );
  const links = (found?.links ?? []).flatMap((l) => linkOf(l, report?.value ?? []) ?? []);
  // Another one each day, so the same sentence does not stay for weeks.
  const link = links[new Date(`${today}T12:00:00Z`).getUTCDate() % Math.max(1, links.length)];
  const words = link && sentence(link);
  // Until two things were seen to go together, the numbers of the week have more to say.
  if (wide && settled && !found) return <Numbers most={5} />;
  return (
    <div className="widget stack">
      <Crest
        kicker={session.mine ? 'Mine only' : session.space.title}
        title="What goes together"
        door={found ? 'Open insights' : 'Look now'}
        go={() => session.navigate('/p/analytics')}
      />
      {!settled && !found ? (
        <Skeleton shape="widget" label="Looking for the last finding…" />
      ) : words ? (
        <>
          <p className="lead">{words.title}</p>
          <p className="quiet">{words.detail}</p>
        </>
      ) : (
        <p className="quiet">
          {found?.links.length
            ? 'Something in your days goes together.'
            : found
              ? `Nothing new since ${shortDay(found.since)}.`
              : 'What goes together in your days appears here once you have looked in Insights.'}
        </p>
      )}
    </div>
  );
}

export function DigestLines({
  snapshot,
  count,
  names = false,
}: {
  snapshot: Snapshot;
  count?: () => void;
  /** Puts the name of its room over each story, on a page that has space for it. */
  names?: boolean;
}) {
  const { configs, registry } = useSpace();
  const lines = snapshot.lines.filter((l) =>
    configs.some((c) => c.enabled && c.pluginId === l.pluginId),
  );
  const missing = snapshot.missing ?? [];
  return (
    <>
      {snapshot.line && <p className="lead own-line">{snapshot.line}</p>}
      {lines.length > 0 && (
        <div className="digest-lines">
          {lines.map((l) => (
            <div key={l.pluginId} className="digest-line">
              {names && (
                <span className="eyebrow">{registry.getById(l.pluginId)?.displayName}</span>
              )}
              <strong className="digest-headline">{l.headline}</strong>
              {l.highlights.map((h) => (
                <p key={h}>{h}</p>
              ))}
            </div>
          ))}
        </div>
      )}
      {!lines.length && !missing.length && (
        <p className="quiet">A quiet week. Nothing to report is a fine report.</p>
      )}
      {names ? (
        <Uncounted missing={missing} count={count} />
      ) : missing.length > 0 ? (
        <details className="tally-details">
          <summary>Partial totals</summary>
          <Uncounted missing={missing} count={count} />
        </details>
      ) : null}
    </>
  );
}
export function CopyDigest({ snapshot }: { snapshot: Snapshot }) {
  const { repo, space, profile, configs } = useSpace();
  const text = digestText(snapshot);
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
  const { start } = digestWeek(today, session.weekStart);
  const { snapshot, busy, over, count, asOf } = useWeek(start, useBudget());
  return (
    <div className="widget stack">
      <Crest
        kicker={stretch(start, addDays(start, 6))}
        title={over ? 'Last week' : 'Your week'}
        door="Open insights"
        go={() => session.navigate('/p/analytics')}
      />
      {snapshot ? (
        <>
          <DigestLines snapshot={snapshot} count={busy ? undefined : count} />
          <AsOf at={asOf} today={today} />
          <CopyDigest snapshot={snapshot} />
        </>
      ) : (
        <Skeleton shape="widget" label="Writing your digest…" />
      )}
    </div>
  );
}
