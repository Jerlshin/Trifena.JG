import type { Documents, Filter } from '@core/data/documents';
import type { Item } from '@core/data/item';
import type { LocalDocuments, Query } from '@core/data/local';
import { dateRecords, fillWhileIdle, keepShort } from '@core/data/upkeep';
import { useListening, useRows } from '@core/data/useRows';
import { type IndexedEntity, localIndex } from '@core/index/localIndex';
import { entityUri, type Reference } from '@core/links/graph';
import { measureOf } from '@core/plugins/live';
import type { PluginRegistry } from '@core/plugins/registry';
import type {
  FeedQuery,
  NormalizedTimeSeriesPoint,
  SearchableItem,
  SpaceContext,
} from '@core/plugins/types';
import { resolveActiveLayouts } from '@core/scenes/scenes';
import { useShellStore } from '@core/state/shellStore';
import { resolveLifeAreas } from '@core/taxonomy/areas';
import { whenIdle } from '@core/ui/idle';
import { getTodayLocalDate } from '@shared/dates/localDate';
import type {
  BaseDocument,
  ModuleConfig,
  UserPreferences,
  UserProfile,
} from '@shared/schemas/base';
import { ChevronDown, Lock, UserRound, Users } from 'lucide-react';
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type { ZodTypeAny } from 'zod';
import { Sheet } from '../../design-system/Surface';
import {
  effective,
  fullScopes,
  type Grant,
  grantable,
  type Member,
  modules,
  permits,
  type Scopes,
  summarized,
} from './model';

const none: never[] = [];
/** Live rows of one list. Empty until something is known, and there at once when it already is. */
export function useList<T extends BaseDocument>(
  repo: Documents,
  path: string,
  filter: Filter = {},
  size = 50,
) {
  return useRows<T>(repo, path, filter, size).rows ?? none;
}

interface Space {
  root: string;
  title: string;
  scopes: Scopes;
  circle?: string;
  role: Member['role'];
  join: string;
}

interface Indexed extends BaseDocument {
  payload: {
    title: string;
    body?: string;
    /** Who wrote or made it. Search finds a work by this name as well. */
    creator?: string;
    tags?: string[];
    areaId?: string;
    links?: Reference[];
    activity?: Record<string, number>;
  };
}

export interface Session {
  registry: PluginRegistry;
  /** Every module needed by the current view has something to show, even if from an earlier visit. */
  ready: boolean;
  /** The server has confirmed all of it. */
  settled: boolean;
  /** The same as `ready`, for each module by itself. */
  loaded: Record<string, boolean>;
  /** Every record of the module is here, not only those a dashboard asked for. */
  whole: Record<string, boolean>;
  /** Records this version cannot read. They are listed plainly and never dropped. */
  broken: Record<string, BaseDocument[]>;
  /** Loads a module's records a moment before someone opens it. */
  warm: (plugin: string) => void;
  records: Record<string, BaseDocument[]>;
  /** Titles of every record in this space that this device knows. */
  index: SearchableItem[];
  /** Fetches the titles of modules nobody has opened yet, for links and search. */
  survey: () => void;
  /** Modules whose records are not all known here yet, so a link from them may be missing. */
  unseen: string[];
  /** The record an address or a search asked for. It may not exist any more. */
  focus?: Pick<SearchableItem, 'id' | 'pluginId'>;
  /** Counts jumps, so asking for the same record twice opens it twice. */
  visit: number;
  jump: (item: Pick<SearchableItem, 'id' | 'pluginId'>) => void;
  repo: LocalDocuments;
  profile: UserProfile;
  preferences: UserPreferences;
  weekStart: 'monday' | 'sunday';
  configs: ModuleConfig[];
  members: Member[];
  people: Member[];
  spaces: Space[];
  space: Space;
  mine: boolean;
  updateModuleSettings?: (pluginId: string, settings: Record<string, unknown>) => Promise<unknown>;
  savePreferences?: (patch: Partial<UserPreferences>) => Promise<unknown>;
  select: (root: string) => void;
  navigate: (path: string) => void;
  context: (plugin: string) => SpaceContext;
}

/** What a module's rows amount to. Worked out once for each new set of rows. */
interface Digest {
  plugin: string;
  schema?: ZodTypeAny;
  docs: Indexed[];
  broken: Indexed[];
  index: SearchableItem[];
  points: NormalizedTimeSeriesPoint[];
}
const checked = new WeakMap<BaseDocument, { schema: ZodTypeAny; ok: boolean }>();
function valid(row: Indexed, schema?: ZodTypeAny) {
  if (!schema) return true;
  const known = checked.get(row);
  if (known?.schema === schema) return known.ok;
  const { success: ok } = schema.safeParse(row.payload);
  checked.set(row, { schema, ok });
  return ok;
}
const textOf = ({ payload: { creator, body } }: Indexed) =>
  creator ? [creator, body].filter(Boolean).join('\n\n') : body;
const digests = new WeakMap<Indexed[], Digest>();
function digest(plugin: string, rows: Indexed[], schema?: ZodTypeAny): Digest {
  const known = digests.get(rows);
  if (known?.plugin === plugin && known.schema === schema) return known;
  const docs: Indexed[] = [];
  const broken: Indexed[] = [];
  for (const row of rows) (valid(row, schema) ? docs : broken).push(row);
  const index: SearchableItem[] = [];
  const totals = new Map<string, number>();
  for (const d of docs) {
    if (d.deletedAt || typeof d.payload?.title !== 'string') continue;
    index.push({
      id: d.id,
      pluginId: plugin,
      title: d.payload.title,
      subtitle: textOf(d),
      links: d.payload.links,
      tags: d.payload.tags ?? [],
      areaId: d.payload.areaId,
      routePath: `/p/${plugin}`,
      entityType: 'items',
      updatedAt: d.updatedAt,
    });
    for (const [date, value] of Object.entries(d.payload.activity ?? {}))
      totals.set(date, (totals.get(date) ?? 0) + value);
  }
  const points = Array.from(totals, ([date, value]) => ({ date, value })).sort((a, b) =>
    a.date.localeCompare(b.date),
  );
  const made = { plugin, schema, docs, broken, index, points };
  digests.set(rows, made);
  return made;
}

interface Feed {
  plugin: string;
  queries: Query[];
  /** Undefined while nothing at all is known. */
  rows?: Indexed[];
  settled: boolean;
  /** Every live record is in there. */
  whole: boolean;
}
const joined = new WeakMap<BaseDocument[], { second: BaseDocument[]; rows: Indexed[] }>();
/** Two short lists as one that stays the same object while both do. */
function join(first: Indexed[], second: Indexed[]) {
  const known = joined.get(first);
  if (known?.second === second) return known.rows;
  const seen = new Set(first.map((r) => r.id));
  const rows = [...first, ...second.filter((r) => !seen.has(r.id))];
  joined.set(first, { second, rows });
  return rows;
}
/** All records of a module. After the first time this costs one read. */
function everything(repo: LocalDocuments, plugin: string, path: string, filter: Filter): Feed {
  const query = { path, filter, whole: true };
  const { rows, settled, whole } = repo.rows<Indexed>(query);
  return { plugin, queries: [query], rows, settled, whole };
}
/** Only what a dashboard needs. Reads what is known now and works out what to listen to. */
function few(
  repo: LocalDocuments,
  plugin: string,
  path: string,
  { size, order, rest = Math.ceil(size / 2), ...options }: FeedQuery,
  shared: Filter,
): Feed {
  const filter = { ...options.filter, ...shared };
  const first = { path, filter, size, order };
  const { rows, settled } = repo.rows<Indexed>(first);
  // A list that is not full has shown everything there is, unless it asked for some kinds only.
  const plain = Object.keys(filter).every((name) => name === 'deletedAt' || name === 'shared');
  // Records from before they carried a day are missing in that order. A few more fill the gap.
  if (!order || !rest || !rows || (rows.length >= size && settled))
    return {
      plugin,
      queries: [first],
      rows,
      settled,
      whole: plain && !order && settled && !!rows && rows.length < size,
    };
  const second = { path, filter, size: rest };
  const more = repo.rows<Indexed>(second);
  return {
    plugin,
    queries: [first, second],
    rows: more.rows ? join(rows, more.rows) : rows.length ? rows : undefined,
    settled: settled && more.settled,
    whole: plain && more.settled && !!more.rows && more.rows.length < rest,
  };
}
/** Keeps the same array while its members are the same, so memoised work below is not repeated. */
function useSame<T>(list: T[]) {
  const kept = useRef(list);
  if (kept.current.length !== list.length || list.some((x, i) => x !== kept.current[i]))
    kept.current = list;
  return kept.current;
}
export const Sessions = createContext<Session | null>(null);
export function useSpace() {
  const s = useContext(Sessions);
  if (!s) throw Error('Missing workspace');
  return s;
}

export function Spaces({
  repo,
  profile,
  preferences,
  weekStart,
  configs,
  route,
  registry,
  navigate,
  updateModuleSettings,
  savePreferences,
  children,
}: {
  repo: LocalDocuments;
  profile: UserProfile;
  preferences: UserPreferences;
  weekStart: Session['weekStart'];
  configs: ModuleConfig[];
  route: string;
  registry: PluginRegistry;
  navigate: Session['navigate'];
  updateModuleSettings?: (pluginId: string, settings: Record<string, unknown>) => Promise<unknown>;
  savePreferences?: (patch: Partial<UserPreferences>) => Promise<unknown>;
  children: (session: Session) => ReactNode;
}) {
  const { uid } = profile;
  const lowBattery = useShellStore((s) => s.lowBattery);
  const quickCaptureOpen = useShellStore((s) => s.quickCaptureOpen);
  const quickCaptureTarget = useShellStore((s) => s.quickCaptureTarget);
  const [root, set] = useState('');
  // Keep known circles & grants available even offline via Firestore's persistentLocalCache!
  const members = useList<Member>(repo, 'memberships', { uid }).filter((m) => m.active);
  const grants = useList<Grant>(repo, 'grants', { viewer: uid });

  const home: Space = {
    root: `users/${uid}`,
    title: 'Mine · Private',
    scopes: fullScopes,
    role: 'owner',
    join: uid,
  };
  const spaces: Space[] = [home];
  for (const m of members)
    spaces.push({
      root: `circles/${m.circle}`,
      title: `${m.name} · Circle`,
      circle: m.circle,
      scopes: m.scopes,
      role: m.role,
      join: m.requestId,
    });
  for (const g of grants)
    if (
      members.some((m) => m.circle === g.circle && m.requestId === g.viewerJoin) &&
      Object.values(g.scopes).some((s) => s !== 'private')
    )
      spaces.push({
        root: `users/${g.owner}`,
        title: `Viewing ${g.label}’s shared space`,
        scopes: g.scopes,
        role: 'editor',
        join: g.ownerJoin,
      });

  const space = spaces.find((s) => s.root === root) ?? home;
  const mine = space === home;
  const people = useList<Member>(
    repo,
    space.circle ? 'memberships' : '',
    space.circle ? { circle: space.circle } : {},
  ).filter((m) => m.active);

  const activeIdentity = space.root + space.join + JSON.stringify(space.scopes) + space.role;
  const [focus, focusOn] = useState<Session['focus']>();
  const [visit, arrive] = useState(0);
  /** The space whose titles were asked for beyond the modules on screen. */
  const [surveyed, survey] = useState('');
  const previous = useRef(activeIdentity);

  useEffect(() => {
    if (previous.current !== activeIdentity) {
      focusOn(undefined);
      previous.current = activeIdentity;
    }
  }, [activeIdentity]);

  // An address names a record and the space it lives in. It grants nothing: the rules still decide.
  const [, deepPlugin, deepId] = /^\/p\/([^/]+)\/item\/([^/]+)/.exec(route) ?? [];
  const deepCircle = deepId ? new URLSearchParams(location.search).get('in') : null;
  const deepRoot =
    deepCircle && members.some((m) => m.circle === deepCircle) ? `circles/${deepCircle}` : '';
  useEffect(() => {
    if (deepId) set(deepRoot);
  }, [deepId, deepRoot]);

  const day = getTodayLocalDate(profile.timezone);
  // An owner can edit every *eligible* room. A circle never gains a private room
  // through its owner's role. Journal and Money expose questions and splits there.
  const reach = (id: string, audience: Space = space): SpaceContext['effectiveScope'] => {
    const plugin = registry.getById(id);
    if (!plugin) return 'private';
    if (plugin.derived) return audience.role === 'owner' ? 'full_edit' : 'view_only';
    const custom = /^custom_[a-z0-9_]{2,24}$/.test(id);
    if (audience !== home) {
      const eligible: readonly string[] = audience.circle ? modules : grantable;
      if (!custom && !eligible.includes(id)) return 'private';
    }
    const scope = effective(audience.role, audience.scopes[custom ? 'custom' : id]);
    return scope === 'summary_only' && !summarized.includes(id) ? 'private' : scope;
  };

  const current = route.startsWith('/p/') ? (route.slice(3).split('/')[0] ?? '') : '';
  const alone = !!current && !!registry.getById(current)?.standalone;
  const onDashboard = route === '/' || route.startsWith('/scene/');
  const mode = current ? 'full' : onDashboard ? 'small' : 'hidden';

  // On dashboard, only subscribe to modules actually placed on the active Scene's Bento canvas!
  const { layouts: activeLayouts } = resolveActiveLayouts(
    preferences,
    preferences.activeSceneId ?? 'default',
  );
  const scenePluginIds = new Set(
    [...activeLayouts.desktop, ...activeLayouts.tablet, ...activeLayouts.mobile].map(
      (p) => p.pluginId,
    ),
  );

  const pathOf = (p: string) => `${space.root}/modules/${p}/items`;
  const shared: Filter = !mine && !space.circle ? { shared: true } : {};
  const open = configs.flatMap(({ pluginId: p, enabled }) => {
    const plugin = registry.getById(p);
    return enabled && plugin?.dashboardQuery && permits(reach(p), 'view_only') ? [p] : [];
  });
  // Pages without records of their own, such as Settings, look at what is here but ask for nothing.
  const wanted = open.filter((p) => {
    const capturing = quickCaptureOpen && quickCaptureTarget === p;
    if (mode === 'full')
      return p === current || capturing || (surveyed === activeIdentity && !alone);
    if (mode === 'small') return scenePluginIds.size === 0 || scenePluginIds.has(p) || capturing;
    return mine || surveyed === activeIdentity;
  });
  // A dashboard keeps the short lists it opened with. Changing over midway would read them again.
  const brief = useRef({ of: '', plugins: new Set<string>() });
  const visitOf = `${activeIdentity} ${mode}`;
  if (brief.current.of !== visitOf) brief.current = { of: visitOf, plugins: new Set() };
  const isBrief = (p: string) => {
    if (repo.holds(pathOf(p)) && !brief.current.plugins.has(p)) return false;
    brief.current.plugins.add(p);
    return true;
  };
  const feeds = wanted.flatMap((p) => {
    const plugin = registry.getById(p);
    const short = plugin?.dashboardQuery?.(day);
    const path = pathOf(p);
    // A module that only looks at others keeps its own records in one's own space and nowhere else.
    const none = plugin?.fullQuery?.(day)?.size === 0 || (!!plugin?.derived && !mine);
    const capturing = quickCaptureOpen && quickCaptureTarget === p;
    if (none) return [];
    if (mode !== 'small' || capturing || surveyed === activeIdentity || !isBrief(p))
      return [everything(repo, p, path, shared)];
    return short?.size ? [few(repo, p, path, short, shared)] : [];
  });
  useListening(
    repo,
    mode === 'hidden' && surveyed !== activeIdentity ? none : feeds.flatMap((f) => f.queries),
  );

  const digestOf = (plugin: string, rows: Indexed[]) =>
    digest(plugin, rows, registry.getById(plugin)?.payloadSchema);
  const shown = useSame(feeds.flatMap((f) => (f.rows ? [digestOf(f.plugin, f.rows)] : [])));
  // Rooms visited earlier are still in memory. Their titles serve links without asking again.
  const visited = useSame(
    open.flatMap((p) => {
      if (feeds.some((f) => f.plugin === p && f.whole)) return [];
      // A module that loads nothing ahead, such as the Journal, keeps its words to itself. Its list
      // may be here for its own search, and stays out of titles, links and the command palette.
      if (registry.getById(p)?.fullQuery?.(day)?.size === 0) return [];
      const rows = repo.peek<Indexed>({ path: pathOf(p), filter: shared, whole: true });
      return rows ? [digestOf(p, rows)] : [];
    }),
  );
  const titles = useSyncExternalStore(localIndex.subscribe, localIndex.version);
  const { records, broken, index, metrics } = useMemo(() => {
    const digests = new Map(shown.map((d) => [d.plugin, d]));
    for (const d of visited) digests.set(d.plugin, d);
    const here = [...digests.values()].flatMap((d) => d.index);
    // Everything else this device has seen of someone's own records. Never those of another space.
    const known = new Set(here.map((i) => `${i.pluginId}/${i.id}`));
    const rest = mine
      ? localIndex
          .listSpace(home.root, new Set(open))
          .filter((i) => !known.has(`${i.pluginId}/${i.id}`))
      : [];
    return {
      records: Object.fromEntries(shown.map((d) => [d.plugin, d.docs])) as Record<
        string,
        Indexed[]
      >,
      broken: Object.fromEntries(
        shown.map((d) => [d.plugin, d.broken.filter((r) => !r.deletedAt)]),
      ) as Record<string, BaseDocument[]>,
      index: [...here, ...rest],
      metrics: Object.fromEntries(shown.map((d) => [d.plugin, d.points])),
    };
  }, [shown, visited, titles, mine, open.join()]);
  const areas = useMemo(() => resolveLifeAreas(preferences.lifeAreas), [preferences.lifeAreas]);
  const loaded = Object.fromEntries(feeds.map((f) => [f.plugin, !!f.rows]));
  const whole = Object.fromEntries(feeds.map((f) => [f.plugin, !!f.rows && f.whole]));
  // The search index on this device follows along whenever nothing else is happening. No reads. It
  // stays on disk, so it holds a person's own records and never those of a shared space.
  const complete = feeds
    .filter((f) => f.whole)
    .map((f) => f.plugin)
    .join();
  const { root: ownRoot } = home;
  useEffect(() => {
    if (!mine) return;
    return whenIdle(() => {
      for (const { plugin, docs } of shown) {
        const entities = docs.flatMap((d) => entityOf(ownRoot, plugin, d));
        localIndex.upsertMany(uid, entities);
        if (complete.split(',').includes(plugin))
          localIndex.removeSpacePluginMissing(
            uid,
            ownRoot,
            plugin,
            new Set(entities.map((e) => e.uri)),
          );
      }
    });
  }, [uid, mine, ownRoot, shown, complete]);
  // Records from before they carried a day get one, a few at a time, by whoever may change them.
  const undated = feeds.filter((f) => f.whole && f.settled).map((f) => f.plugin);
  const settledIn = undated.join();
  useEffect(() => {
    if (!settledIn || (!mine && space.role === 'viewer')) return;
    return whenIdle(() => {
      for (const { plugin, docs } of shown)
        if (settledIn.split(',').includes(plugin) && permits(reach(plugin), 'contribute'))
          void dateRecords(repo, pathOf(plugin), docs as unknown as Item<unknown>[], {
            manifest: registry.getById(plugin),
            uid,
            today: day,
            every: permits(reach(plugin), 'full_edit'),
          });
    }, 20_000);
  }, [repo, settledIn, shown, day]);
  // The other rooms of one's own space fill up while nothing happens, so search knows everything.
  const rooms = mine
    ? open.filter((p) => registry.getById(p)?.fullQuery?.(day)?.size !== 0).join()
    : '';
  useEffect(
    () => (rooms ? fillWhileIdle(repo, rooms.split(',').map(pathOf)) : undefined),
    [repo, rooms],
  );
  // A list that turned out to be short is kept right away. From then on it costs one read a visit.
  const short = mine
    ? feeds.filter((f) => f.whole && f.queries.length > 1).map((f) => f.plugin)
    : [];
  const shortest = short.join();
  useEffect(
    () => (shortest ? keepShort(repo, shortest.split(',').map(pathOf)) : undefined),
    [repo, shortest],
  );

  const configMap = new Map(configs.map((c) => [c.pluginId, c]));

  const context = (p: string): SpaceContext => {
    const scope = reach(p);
    return {
      repo,
      index,
      metrics,
      records,
      complete: whole,
      thrifty: mode === 'small',
      settings: configMap.get(p)?.settings ?? {},
      lowBattery,
      lifeAreas: areas,
      timezone: profile.timezone,
      currency: profile.displayCurrency,
      weekStart,
      spaceId: space.root.slice(space.root.indexOf('/') + 1),
      spaceType: space.circle ? 'circle' : 'personal',
      viewerUid: uid,
      effectiveScope: scope,
      readOnly: !permits(scope, 'contribute'),
      manifest: registry.getById(p),
      measure: async (other, id) =>
        configMap.get(other)?.enabled
          ? measureOf(registry.getById(other), context(other), id)
          : null,
    };
  };

  const session: Session = {
    registry,
    ready: feeds.every((f) => !!f.rows),
    settled: feeds.every((f) => f.settled),
    loaded,
    whole,
    broken,
    warm: (p) => {
      const plugin = registry.getById(p);
      if (!open.includes(p) || plugin?.fullQuery?.(day)?.size === 0) return;
      if (plugin?.derived && !mine) return;
      repo.follow({ path: pathOf(p), filter: shared, whole: true }, () => {})();
    },
    records,
    index,
    survey: () => survey(activeIdentity),
    unseen: open.filter((p) => {
      const plugin = registry.getById(p);
      // Nothing links from the notes a module makes about others, so none can be missing.
      if (alone || plugin?.derived || plugin?.fullQuery?.(day)?.size === 0) return false;
      return mine || space.circle ? !repo.holds(pathOf(p)) : !whole[p];
    }),
    focus: deepPlugin && deepId ? { pluginId: deepPlugin, id: deepId } : focus,
    visit,
    jump: ({ id, pluginId }) => {
      arrive((n) => n + 1);
      focusOn({ id, pluginId });
      navigate(`/p/${pluginId}`);
    },
    repo,
    profile,
    preferences,
    weekStart,
    configs: configs.map((c) => ({
      ...c,
      enabled: c.enabled && context(c.pluginId).effectiveScope !== 'private',
    })),
    members,
    people,
    spaces,
    space,
    mine,
    updateModuleSettings,
    savePreferences,
    select: (nextRoot) => {
      focusOn(undefined);
      set(nextRoot);
      // Preserve active module context when switching spaces if the target space allows it!
      const dest = spaces.find((s) => s.root === nextRoot) ?? home;
      if (current && reach(current, dest) !== 'private') return;
      navigate('/');
    },
    navigate,
    context,
  };

  return (
    <Sessions.Provider value={session}>
      <div key={activeIdentity}>{children(session)}</div>
    </Sessions.Provider>
  );
}
function entityOf(root: string, plugin: string, d: Indexed): IndexedEntity[] {
  if (d.deletedAt || typeof d.payload?.title !== 'string') return [];
  return [
    {
      uri: entityUri(root, plugin, 'items', d.id),
      spaceRoot: root,
      pluginId: plugin,
      entityType: 'items',
      id: d.id,
      title: d.payload.title,
      subtitle: textOf(d)?.slice(0, 240),
      snippet: d.payload.body?.slice(0, 140),
      tags: d.payload.tags ?? [],
      areaId: d.payload.areaId,
      links: d.payload.links,
      routePath: `/p/${plugin}`,
      updatedAt: d.updatedAt,
    },
  ];
}

export function Switcher() {
  const { space, spaces, select, mine, navigate } = useSpace();
  const [open, set] = useState(false);
  const Scope = mine ? Lock : space.circle ? Users : UserRound;
  return (
    <>
      <button
        type="button"
        className="switch-space"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Switch space, ${space.title}`}
        onClick={() => set(true)}
      >
        <Scope size={16} />
        <span>{space.title}</span>
        <ChevronDown size={15} />
      </button>
      {open && (
        <Sheet title="Switch space" close={() => set(false)}>
          <p className="quiet">Choose where to work. Your private records stay in Mine.</p>
          {spaces.map((s) => (
            <button
              type="button"
              className="destination space-row"
              data-space={s.circle ? 'circle' : s === spaces[0] ? 'private' : 'partner'}
              key={s.root}
              aria-pressed={s === space}
              onClick={() => {
                set(false);
                select(s.root);
              }}
            >
              {s.circle ? <Users /> : s === spaces[0] ? <Lock /> : <UserRound />}
              <span>
                {s.title}
                <small>
                  {s.circle
                    ? `Us · ${s.role}`
                    : s === spaces[0]
                      ? 'Only you'
                      : 'Shared profile · by permission'}
                </small>
              </span>
            </button>
          ))}
          <button
            type="button"
            className="action tonal"
            onClick={() => {
              set(false);
              navigate('/connections');
            }}
          >
            Manage connections
          </button>
        </Sheet>
      )}
    </>
  );
}

export function ScopeBanner({ path }: { path: string }) {
  const { space, mine, select, context } = useSpace();
  if (mine) return null;
  const p = path.startsWith('/p/') ? path.split('/')[2] : undefined;
  return (
    <div className="line scope">
      <span className="grow">
        {space.circle ? 'Us' : 'Shared profile'} · {space.title} ·{' '}
        {p
          ? context(p).effectiveScope.replaceAll('_', ' ')
          : space.role === 'viewer'
            ? 'View only'
            : 'Access by module'}
      </span>
      <button type="button" className="action" onClick={() => select('')}>
        Return to Mine
      </button>
    </div>
  );
}
