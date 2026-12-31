import type { Documents, Filter } from '@core/data/documents';
import type { LocalDocuments, Query } from '@core/data/local';
import { useListening, useRows } from '@core/data/useRows';
import { type IndexedEntity, localIndex } from '@core/index/localIndex';
import { entityUri, type Reference } from '@core/links/graph';
import type { PluginRegistry } from '@core/plugins/registry';
import type { NormalizedTimeSeriesPoint, SearchableItem, SpaceContext } from '@core/plugins/types';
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
  /** Loads a module's records a moment before someone opens it. */
  warm: (plugin: string) => void;
  records: Record<string, BaseDocument[]>;
  index: SearchableItem[];
  focus?: SearchableItem;
  /** Counts jumps, so asking for the same record twice opens it twice. */
  visit: number;
  jump: (item: SearchableItem) => void;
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
  overflow: Record<string, boolean>;
  loadMore: (pluginId: string) => void;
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
const digests = new WeakMap<Indexed[], Digest>();
function digest(plugin: string, rows: Indexed[], schema?: ZodTypeAny): Digest {
  const known = digests.get(rows);
  if (known?.plugin === plugin && known.schema === schema) return known;
  const docs = rows.filter((row) => valid(row, schema));
  const index: SearchableItem[] = [];
  const totals = new Map<string, number>();
  for (const d of docs) {
    if (d.deletedAt || typeof d.payload?.title !== 'string') continue;
    index.push({
      id: d.id,
      pluginId: plugin,
      title: d.payload.title,
      subtitle: d.payload.body,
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
  const made = { plugin, schema, docs, index, points };
  digests.set(rows, made);
  return made;
}

interface Feed {
  plugin: string;
  queries: Query[];
  /** Undefined while nothing at all is known. */
  rows?: Indexed[];
  settled: boolean;
  /** Nothing follows the last page that was loaded. */
  all: boolean;
  /** Every live record belongs to this list, not only those a dashboard asked for. */
  unfiltered: boolean;
  more: boolean;
}
const joined = new WeakMap<BaseDocument[], { parts: BaseDocument[][]; rows: Indexed[] }>();
/** Several pages as one list that stays the same object while its pages do. */
function join(parts: Indexed[][]) {
  const [only] = parts;
  if (parts.length === 1 && only) return only;
  const last = parts.at(-1);
  if (!last) return [];
  const known = joined.get(last);
  if (known?.parts.length === parts.length && parts.every((p, i) => p === known.parts[i]))
    return known.rows;
  const rows = parts.flat();
  joined.set(last, { parts, rows });
  return rows;
}
/** Reads what is known now and works out which pages to listen to. Nothing here waits. */
function gather(
  repo: LocalDocuments,
  plugin: string,
  path: string,
  options: { filter: Filter; size: number } | undefined,
  restricted: boolean,
  pages: number,
): Feed {
  const filter = { ...options?.filter, ...(restricted ? { shared: true } : {}) };
  const size = options?.size ?? 50;
  const queries: Query[] = [];
  const parts: Indexed[][] = [];
  let settled = true;
  let all = false;
  let after: string | undefined;
  for (let n = 0; n < (options ? 1 : pages); n++) {
    const query = { path, filter, size, after };
    queries.push(query);
    const known = repo.rows<Indexed>(query);
    settled &&= known.settled;
    if (!known.rows) break;
    parts.push(known.rows);
    all = known.rows.length < size;
    if (all) break;
    after = known.rows.at(-1)?.id;
  }
  const names = Object.keys(options?.filter ?? {});
  return {
    plugin,
    queries,
    rows: parts.length ? join(parts) : undefined,
    settled,
    all,
    unfiltered: names.every((n) => n === 'deletedAt' && options?.filter.deletedAt === null),
    more: !options && parts.length > 0 && !all,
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
  const [focus, focusOn] = useState<SearchableItem>();
  const [visit, arrive] = useState(0);
  const [paged, setPages] = useState<{ of: string; counts: Record<string, number> }>({
    of: '',
    counts: {},
  });
  const pageCounts = paged.of === activeIdentity ? paged.counts : {};
  const previous = useRef(activeIdentity);

  useEffect(() => {
    if (previous.current !== activeIdentity) {
      focusOn(undefined);
      previous.current = activeIdentity;
    }
  }, [activeIdentity]);

  // Sync deep-link URL `/p/$pluginId/item/$itemId` into focus automatically.
  const deepMatch = /^\/p\/([^/]+)\/item\/([^/]+)/.exec(route);
  const deepPlugin = deepMatch?.[1];
  const deepId = deepMatch?.[2];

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

  const enabled = configs
    .filter((c) => {
      const plugin = registry.getById(c.pluginId);
      if (!c.enabled || !plugin?.dashboardQuery || !permits(reach(c.pluginId), 'view_only')) {
        return false;
      }
      if (alone && c.pluginId !== current) return false;
      if (onDashboard && scenePluginIds.size > 0 && !scenePluginIds.has(c.pluginId)) {
        // Still allow quick-capture target if open
        if (!(quickCaptureOpen && quickCaptureTarget === c.pluginId)) return false;
      }
      return true;
    })
    .map((c) => c.pluginId);

  const pathOf = (p: string) => `${space.root}/modules/${p}/items`;
  const restricted = !mine && !space.circle;
  const queryOf = (p: string) => {
    const plugin = registry.getById(p);
    if (quickCaptureOpen && quickCaptureTarget === p && !current) return plugin?.fullQuery?.(day);
    return mode === 'small' ? plugin?.dashboardQuery?.(day) : plugin?.fullQuery?.(day);
  };
  const open = (p: string, options: ReturnType<typeof queryOf>) =>
    gather(repo, p, pathOf(p), options, restricted, pageCounts[p] ?? 1);

  // Pages without records of their own, such as Settings, look at what is here but ask for nothing.
  const feeds =
    mode === 'hidden'
      ? mine
        ? enabled.map((p) => {
            const plugin = registry.getById(p);
            const full = open(p, plugin?.fullQuery?.(day));
            return full.rows ? full : open(p, plugin?.dashboardQuery?.(day));
          })
        : []
      : enabled.filter((p) => queryOf(p)?.size !== 0).map((p) => open(p, queryOf(p)));
  useListening(repo, mode === 'hidden' ? none : feeds.flatMap((f) => f.queries));

  const shown = useSame(
    feeds.flatMap((f) =>
      f.rows ? [digest(f.plugin, f.rows, registry.getById(f.plugin)?.payloadSchema)] : [],
    ),
  );
  const { records, index, metrics } = useMemo(
    () => ({
      records: Object.fromEntries(shown.map((d) => [d.plugin, d.docs])) as Record<
        string,
        Indexed[]
      >,
      index: shown.flatMap((d) => d.index),
      metrics: Object.fromEntries(shown.map((d) => [d.plugin, d.points])),
    }),
    [shown],
  );
  const areas = useMemo(() => resolveLifeAreas(preferences.lifeAreas), [preferences.lifeAreas]);
  const loaded = Object.fromEntries(feeds.map((f) => [f.plugin, !!f.rows]));
  const complete = Object.fromEntries(
    feeds.map((f) => [f.plugin, !!f.rows && f.all && f.unfiltered]),
  );
  const overflow = Object.fromEntries(feeds.map((f) => [f.plugin, f.more]));

  // The search index on this device follows along whenever nothing else is happening. No reads.
  const whole = feeds
    .filter((f) => f.all && f.settled && !registry.getById(f.plugin)?.fullQuery && mode === 'full')
    .map((f) => f.plugin)
    .join();
  const { root: spaceRoot } = space;
  useEffect(
    () =>
      whenIdle(() => {
        for (const { plugin, docs } of shown) {
          const entities = docs.flatMap((d) => entityOf(spaceRoot, plugin, d));
          localIndex.upsertMany(uid, entities);
          if (whole.split(',').includes(plugin))
            localIndex.removeSpacePluginMissing(
              uid,
              spaceRoot,
              plugin,
              new Set(entities.map((e) => e.uri)),
            );
        }
      }),
    [uid, spaceRoot, shown, whole],
  );

  const configMap = new Map(configs.map((c) => [c.pluginId, c]));

  const context = (p: string): SpaceContext => {
    const scope = reach(p);
    return {
      repo,
      index,
      metrics,
      records,
      complete,
      settings: configMap.get(p)?.settings ?? {},
      lowBattery,
      lifeAreas: areas,
      timezone: profile.timezone,
      currency: profile.displayCurrency,
      spaceId: space.root.slice(space.root.indexOf('/') + 1),
      spaceType: space.circle ? 'circle' : 'personal',
      viewerUid: uid,
      effectiveScope: scope,
      readOnly: !permits(scope, 'contribute'),
    };
  };

  const resolvedFocus =
    (deepPlugin && deepId
      ? index.find((i) => i.pluginId === deepPlugin && i.id === deepId)
      : undefined) ?? index.find((i) => i.id === focus?.id && i.pluginId === focus.pluginId);

  const session: Session = {
    registry,
    ready: feeds.every((f) => !!f.rows),
    settled: feeds.every((f) => f.settled),
    loaded,
    warm: (p) => {
      const plugin = registry.getById(p);
      const options = plugin?.fullQuery?.(day);
      if (!plugin?.dashboardQuery || options?.size === 0) return;
      if (!permits(reach(p), 'view_only') || !configMap.get(p)?.enabled) return;
      for (const query of open(p, options).queries) repo.follow(query, () => {})();
    },
    records,
    index,
    focus: resolvedFocus,
    visit,
    jump: (item) => {
      arrive((n) => n + 1);
      focusOn(item);
      navigate(item.routePath);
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
    overflow,
    loadMore: (pluginId) =>
      setPages((old) => {
        const counts = old.of === activeIdentity ? old.counts : {};
        return {
          of: activeIdentity,
          counts: { ...counts, [pluginId]: (counts[pluginId] ?? 1) + 1 },
        };
      }),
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
      subtitle: d.payload.body?.slice(0, 240),
      snippet: d.payload.body?.slice(0, 140),
      tags: d.payload.tags ?? [],
      areaId: d.payload.areaId,
      links: d.payload.links,
      routePath: `/p/${plugin}`,
      updatedAt: d.updatedAt,
    },
  ];
}

export function LoadMoreBar({ pluginId }: { pluginId: string }) {
  const { overflow, loadMore, registry } = useSpace();
  if (!overflow[pluginId]) return null;
  const label = registry.getById(pluginId)?.displayName ?? pluginId;
  return (
    <button type="button" className="action tonal" onClick={() => loadMore(pluginId)}>
      Load more {label}
    </button>
  );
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
