import type { Documents, Filter } from '@core/data/documents';
import type { Reference } from '@core/links/graph';
import type { PluginRegistry } from '@core/plugins/registry';
import type { NormalizedTimeSeriesPoint, SearchableItem, SpaceContext } from '@core/plugins/types';
import { useShellStore } from '@core/state/shellStore';
import { Sheet } from '@core/ui/Surface';
import { getTodayLocalDate } from '@shared/dates/localDate';
import type { BaseDocument, ModuleConfig, UserProfile } from '@shared/schemas/base';
import { createContext, type ReactNode, useContext, useEffect, useRef, useState } from 'react';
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
  return path && result?.key === key ? result.docs : [];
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
  jump: (item: SearchableItem) => void;
  repo: Documents;
  profile: UserProfile;
  weekStart: 'monday' | 'sunday';
  configs: ModuleConfig[];
  members: Member[];
  people: Member[];
  spaces: Space[];
  space: Space;
  mine: boolean;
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
  weekStart,
  configs,
  route,
  registry,
  navigate,
  children,
}: {
  repo: Documents;
  profile: UserProfile;
  weekStart: Session['weekStart'];
  configs: ModuleConfig[];
  route: string;
  registry: PluginRegistry;
  navigate: Session['navigate'];
  children: (session: Session) => ReactNode;
}) {
  const { uid } = profile;
  const online = useShellStore((s) => s.isOnline);
  const [root, set] = useState('');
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
  if (online) {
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
  }
  const space = spaces.find((s) => s.root === root) ?? home;
  const mine = space === home;
  const people = useList<Member>(
    repo,
    space.circle ? 'memberships' : '',
    space.circle ? { circle: space.circle } : {},
  ).filter((m) => m.active);
  const activeIdentity = space.root + space.join + JSON.stringify(space.scopes) + space.role;
  const [focus, focusOn] = useState<SearchableItem>();
  const [cache, load] = useState<Record<string, Indexed[]>>({});
  const [whole, mark] = useState<Record<string, boolean>>({});
  const previous = useRef(activeIdentity);
  useEffect(() => {
    if (previous.current !== activeIdentity) {
      load({});
      mark({});
      focusOn(undefined);
      previous.current = activeIdentity;
    }
  }, [activeIdentity]);
  const day = getTodayLocalDate(profile.timezone);
  const command = useShellStore((s) => s.quickCaptureOpen);
  const reach = (id: string): SpaceContext['effectiveScope'] => {
    const plugin = registry.getById(id);
    if (plugin?.derived) return space.role === 'owner' ? 'full_edit' : 'view_only';
    const scope = effective(space.role, space.scopes[id]);
    if (space.circle || space.role === 'owner' || grantable.includes(id))
      return scope === 'summary_only' && !summarized.includes(id) ? 'private' : scope;
    return 'private';
  };
  const current = route.startsWith('/p/') ? route.slice(3).split('/')[0] : '';
  const alone = !!current && !command && !!registry.getById(current)?.standalone;
  const mode = command || current ? 'full' : route === '/' ? 'small' : 'hidden';
  const enabled = configs
    .filter((c) => {
      const plugin = registry.getById(c.pluginId);
      return (
        c.enabled &&
        !!plugin?.dashboardQuery &&
        permits(reach(c.pluginId), 'view_only') &&
        !(alone && c.pluginId !== current)
      );
    })
    .map((c) => c.pluginId);
  useEffect(() => {
    if (!mine && mode === 'hidden') load({});
  }, [mine, mode]);
  const identity = JSON.stringify([uid, space.root, space.join, space.role, space.scopes, enabled]);
  const records: Record<string, Indexed[]> = {};
  const index: SearchableItem[] = [];
  const metrics: Record<string, NormalizedTimeSeriesPoint[]> = {};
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
  const context = (p: string): SpaceContext => {
    const scope = reach(p);
    return {
      repo,
      index,
      metrics,
      records,
      complete,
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
    return mode === 'small' ? plugin?.dashboardQuery?.(day) : plugin?.fullQuery?.(day);
  };
  const feeds = mode === 'hidden' ? [] : enabled.filter((p) => queryOf(p)?.size !== 0);
  const session: Session = {
    registry,
    ready: feeds.every((p) => !!cache[identity + p]),
    publish: (plugin, row) => {
      const key = identity + plugin;
      load((old) => ({
        ...old,
        [key]: [row as Indexed, ...(old[key] ?? []).filter((i) => i.id !== row.id)],
      }));
    },
    records,
    index,
    focus: index.find((i) => i.id === focus?.id && i.pluginId === focus.pluginId),
    jump: (item) => {
      focusOn(item);
      navigate(item.routePath);
    },
    repo,
    profile,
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
    select: (path) => {
      focusOn(undefined);
      set(path);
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
            plugin={registry.getById(p)?.displayName ?? p}
            receive={(rows, all) => {
              const schema = registry.getById(p)?.payloadSchema;
              const valid = rows.filter((row) => schema?.safeParse(row.payload).success);
              load((old) => ({ ...old, [identity + p]: valid }));
              mark((old) => ({ ...old, [identity + p]: all && !queryOf(p) }));
            }}
          />
        ))}
        {children(session)}
      </div>
    </Sessions.Provider>
  );
}
export function Switcher() {
  const { space, spaces, select, mine, navigate } = useSpace();
  const [open, set] = useState(false);
  return (
    <>
      <button
        type="button"
        className={`action truncate max-w-40 ${!mine ? 'scope' : ''}`}
        aria-label={`Switch space, ${space.title}`}
        onClick={() => set(true)}
      >
        <span className="truncate">{space.title}</span>⌄
      </button>
      {open && (
        <Sheet title="Switch space" close={() => set(false)}>
          {spaces.map((s) => (
            <button
              type="button"
              className="action"
              key={s.root}
              aria-pressed={s === space}
              onClick={() => {
                set(false);
                select(s.root);
              }}
            >
              {s.title}
            </button>
          ))}
          <button
            type="button"
            className="action"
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
  const p = path.split('/')[2];
  return (
    <div className="line scope">
      <span className="grow">
        {space.title} ·{' '}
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
  plugin,
  receive,
}: {
  repo: Documents;
  path: string;
  restricted: boolean;
  options?: { filter: Filter; size: number };
  plugin: string;
  receive: (rows: Indexed[], all: boolean) => void;
}) {
  const listener = useRef(receive);
  listener.current = receive;
  const serialized = JSON.stringify({
    ...options?.filter,
    ...(restricted ? { shared: true } : {}),
  });
  const size = options?.size ?? 50;
  const paged = !options;
  const [pages, more] = useState(1);
  const [overflow, expand] = useState(false);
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
          else expand(paged && rows.length === size);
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
  return overflow ? (
    <button type="button" className="action" onClick={() => more((p) => p + 1)}>
      Load more {plugin}
    </button>
  ) : null;
}
