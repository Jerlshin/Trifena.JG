import type { Documents, Filter } from '@core/data/documents';
import { localIndex } from '@core/index/localIndex';
import { entityUri, type Reference } from '@core/links/graph';
import type { PluginRegistry } from '@core/plugins/registry';
import type { NormalizedTimeSeriesPoint, SearchableItem, SpaceContext } from '@core/plugins/types';
import { resolveActiveLayouts } from '@core/scenes/scenes';
import { useShellStore } from '@core/state/shellStore';
import { resolveLifeAreas } from '@core/taxonomy/areas';
import { getTodayLocalDate } from '@shared/dates/localDate';
import type {
  BaseDocument,
  ModuleConfig,
  UserPreferences,
  UserProfile,
} from '@shared/schemas/base';
import { ChevronDown, Lock, UserRound, Users } from 'lucide-react';
import { createContext, type ReactNode, useContext, useEffect, useRef, useState } from 'react';
import { Sheet } from '../../design-system/Surface';
import {
  effective,
  fullScopes,
  type Grant,
  grantable,
  type Member,
  permits,
  type Scopes,
  summarized,
} from './model';

const none: never[] = [];
export function useList<T extends BaseDocument>(
  repo: Documents,
  path: string,
  filter: Filter = {},
  size = 50,
) {
  const serialized = JSON.stringify(filter);
  const key = path + serialized + size;
  const [result, set] = useState<{ key: string; docs: T[] }>();
  useEffect(() => {
    if (!path) return;
    return repo.watch<T>(
      path,
      JSON.parse(serialized),
      (docs) => set({ key: path + serialized + size, docs }),
      size,
    );
  }, [repo, path, serialized, size]);
  return path && result?.key === key ? result.docs : none;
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
  /** Every module needed by the current view has delivered its first records. */
  ready: boolean;
  publish: (plugin: string, row: BaseDocument) => void;
  records: Record<string, BaseDocument[]>;
  index: SearchableItem[];
  focus?: SearchableItem;
  /** Counts jumps, so asking for the same record twice opens it twice. */
  visit: number;
  jump: (item: SearchableItem) => void;
  repo: Documents;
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

const Sessions = createContext<Session | null>(null);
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
  repo: Documents;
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
  const [cache, load] = useState<Record<string, Indexed[]>>({});
  const [whole, mark] = useState<Record<string, boolean>>({});
  const [overflow, setOverflow] = useState<Record<string, boolean>>({});
  const [pageCounts, setPageCounts] = useState<Record<string, number>>({});
  const previous = useRef(activeIdentity);

  useEffect(() => {
    if (previous.current !== activeIdentity) {
      load({});
      mark({});
      setOverflow({});
      setPageCounts({});
      focusOn(undefined);
      previous.current = activeIdentity;
    }
  }, [activeIdentity]);

  // Sync deep-link URL `/p/$pluginId/item/$itemId` into focus automatically.
  const deepMatch = /^\/p\/([^/]+)\/item\/([^/]+)/.exec(route);
  const deepPlugin = deepMatch?.[1];
  const deepId = deepMatch?.[2];

  const day = getTodayLocalDate(profile.timezone);
  const reach = (id: string): SpaceContext['effectiveScope'] => {
    const plugin = registry.getById(id);
    if (plugin?.derived) return space.role === 'owner' ? 'full_edit' : 'view_only';
    const scope = effective(space.role, space.scopes[id]);
    if (space.circle || space.role === 'owner' || grantable.includes(id))
      return scope === 'summary_only' && !summarized.includes(id) ? 'private' : scope;
    return 'private';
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

  useEffect(() => {
    if (!mine && mode === 'hidden') load({});
  }, [mine, mode]);

  const identity = JSON.stringify([uid, space.root, space.join, space.role, space.scopes, enabled]);
  const records: Record<string, Indexed[]> = {};
  const index: SearchableItem[] = [];
  const metrics: Record<string, NormalizedTimeSeriesPoint[]> = {};
  const areas = resolveLifeAreas(preferences.lifeAreas);

  for (const p of enabled) {
    const docs = cache[identity + p] ?? [];
    records[p] = docs;
    const totals = new Map<string, number>();
    for (const d of docs) {
      if (d.deletedAt || typeof d.payload?.title !== 'string') continue;
      index.push({
        id: d.id,
        pluginId: p,
        title: d.payload.title,
        subtitle: d.payload.body,
        links: d.payload.links,
        tags: d.payload.tags ?? [],
        areaId: d.payload.areaId,
        routePath: `/p/${p}`,
        entityType: 'items',
        updatedAt: d.updatedAt,
      });
      for (const [date, value] of Object.entries(d.payload.activity ?? {}))
        totals.set(date, (totals.get(date) ?? 0) + value);
    }
    metrics[p] = Array.from(totals, ([date, value]) => ({ date, value })).sort((a, b) =>
      a.date.localeCompare(b.date),
    );
  }

  const complete = Object.fromEntries(enabled.map((p) => [p, !!whole[identity + p]]));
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

  const queryOf = (p: string) => {
    const plugin = registry.getById(p);
    if (quickCaptureOpen && quickCaptureTarget === p && !current) {
      return plugin?.fullQuery?.(day);
    }
    return mode === 'small' ? plugin?.dashboardQuery?.(day) : plugin?.fullQuery?.(day);
  };

  const feeds = mode === 'hidden' ? [] : enabled.filter((p) => queryOf(p)?.size !== 0);

  const resolvedFocus =
    (deepPlugin && deepId
      ? index.find((i) => i.pluginId === deepPlugin && i.id === deepId)
      : undefined) ?? index.find((i) => i.id === focus?.id && i.pluginId === focus.pluginId);

  const session: Session = {
    registry,
    ready: feeds.every((p) => !!cache[identity + p]),
    publish: (plugin, row) => {
      const key = identity + plugin;
      const indexedRow = row as Indexed;
      load((old) => ({
        ...old,
        [key]: [indexedRow, ...(old[key] ?? []).filter((i) => i.id !== row.id)],
      }));
      if (!indexedRow.deletedAt && typeof indexedRow.payload?.title === 'string') {
        localIndex.upsertMany(uid, [
          {
            uri: entityUri(space.root, plugin, 'items', indexedRow.id),
            spaceRoot: space.root,
            pluginId: plugin,
            entityType: 'items',
            id: indexedRow.id,
            title: indexedRow.payload.title,
            subtitle: indexedRow.payload.body?.slice(0, 240),
            snippet: indexedRow.payload.body?.slice(0, 140),
            tags: indexedRow.payload.tags ?? [],
            areaId: indexedRow.payload.areaId,
            links: indexedRow.payload.links,
            routePath: `/p/${plugin}`,
            updatedAt: indexedRow.updatedAt,
          },
        ]);
      }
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
      setPageCounts((old) => ({ ...old, [pluginId]: (old[pluginId] ?? 1) + 1 })),
    updateModuleSettings,
    savePreferences,
    select: (nextRoot) => {
      focusOn(undefined);
      set(nextRoot);
      // Preserve active module context when switching spaces if the target space allows it!
      const dest = spaces.find((s) => s.root === nextRoot) ?? home;
      if (current) {
        const plugin = registry.getById(current);
        const destScope = plugin?.derived
          ? dest.role === 'owner'
            ? 'full_edit'
            : 'view_only'
          : effective(dest.role, dest.scopes[current]);
        const allowed =
          dest.circle || dest.role === 'owner' || grantable.includes(current)
            ? destScope !== 'private'
            : false;
        if (allowed) return;
      }
      navigate('/');
    },
    navigate,
    context,
  };

  return (
    <Sessions.Provider value={session}>
      <div key={activeIdentity}>
        {feeds.map((p) => (
          <Feed
            key={identity + p}
            repo={repo}
            path={`${space.root}/modules/${p}/items`}
            restricted={!mine && !space.circle}
            options={queryOf(p)}
            pages={pageCounts[p] ?? 1}
            onOverflow={(hasMore) =>
              setOverflow((old) => (old[p] === hasMore ? old : { ...old, [p]: hasMore }))
            }
            receive={(rows, all) => {
              const schema = registry.getById(p)?.payloadSchema;
              const valid = rows.filter((row) =>
                schema ? schema.safeParse(row.payload).success : true,
              );
              load((old) => ({ ...old, [identity + p]: valid }));
              const q = queryOf(p);
              const fKeys = Object.keys(q?.filter ?? {});
              const isAllLive =
                fKeys.length === 0 ||
                (fKeys.length === 1 && fKeys[0] === 'deletedAt' && q?.filter.deletedAt === null);
              mark((old) => ({ ...old, [identity + p]: all && isAllLive }));
              // Keep local IndexedDB secondary index hydrated with 0 extra reads!
              const entities = valid
                .filter((d) => !d.deletedAt && typeof d.payload?.title === 'string')
                .map((d) => ({
                  uri: entityUri(space.root, p, 'items', d.id),
                  spaceRoot: space.root,
                  pluginId: p,
                  entityType: 'items',
                  id: d.id,
                  title: d.payload.title,
                  subtitle: d.payload.body?.slice(0, 240),
                  snippet: d.payload.body?.slice(0, 140),
                  tags: d.payload.tags ?? [],
                  areaId: d.payload.areaId,
                  links: d.payload.links,
                  routePath: `/p/${p}`,
                  updatedAt: d.updatedAt,
                }));
              if (entities.length) localIndex.upsertMany(uid, entities);
              if (all && !queryOf(p)) {
                localIndex.removeSpacePluginMissing(
                  uid,
                  space.root,
                  p,
                  new Set(entities.map((e) => e.uri)),
                );
              }
            }}
          />
        ))}
        {children(session)}
      </div>
    </Sessions.Provider>
  );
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

function Feed({
  repo,
  path,
  restricted,
  options,
  pages,
  onOverflow,
  receive,
}: {
  repo: Documents;
  path: string;
  restricted: boolean;
  options?: { filter: Filter; size: number };
  pages: number;
  onOverflow: (hasMore: boolean) => void;
  receive: (rows: Indexed[], all: boolean) => void;
}) {
  const listener = useRef(receive);
  listener.current = receive;
  const overflowCb = useRef(onOverflow);
  overflowCb.current = onOverflow;
  const serialized = JSON.stringify({
    ...options?.filter,
    ...(restricted ? { shared: true } : {}),
  });
  const size = options?.size ?? 50;
  const paged = !options;

  useEffect(() => {
    const stops: (() => void)[] = [];
    const parts: Indexed[][] = [];
    function subscribe(n: number, after?: string) {
      stops[n] = repo.watch<Indexed>(
        path,
        JSON.parse(serialized),
        (rows) => {
          for (const stop of stops.splice(n + 1)) stop();
          parts.splice(n, parts.length, rows);
          listener.current(parts.flat(), rows.length < size);
          const last = rows.at(-1);
          if (paged && last && rows.length === size && n + 1 < pages) subscribe(n + 1, last.id);
          else overflowCb.current(paged && rows.length === size);
        },
        size,
        after,
      );
    }
    subscribe(0);
    return () => {
      for (const stop of stops) stop();
    };
  }, [repo, path, serialized, size, paged, pages]);

  // Never render DOM elements above AppShell! Pagination is exposed via `LoadMoreBar`.
  return null;
}
