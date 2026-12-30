import type { Documents, Filter } from '@core/data/documents';
import type { SpaceContext } from '@core/plugins/types';
import { useShellStore } from '@core/state/shellStore';
import { Sheet } from '@core/ui/Surface';
import type { BaseDocument, ModuleConfig, UserProfile } from '@shared/schemas/base';
import { createContext, type ReactNode, useContext, useEffect, useState } from 'react';
import { effective, fullScopes, type Grant, type Member, permits, type Scopes } from './model';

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
export interface Session {
  repo: Documents;
  profile: UserProfile;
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
  configs,
  navigate,
  children,
}: {
  repo: Documents;
  profile: UserProfile;
  configs: ModuleConfig[];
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
  const context = (p: string): SpaceContext => {
    const scope = effective(space.role, space.scopes[p]);
    return {
      spaceId: space.root.slice(space.root.indexOf('/') + 1),
      spaceType: space.circle ? 'circle' : 'personal',
      viewerUid: uid,
      effectiveScope: scope,
      readOnly: !permits(scope, 'contribute'),
    };
  };
  const session: Session = {
    repo,
    profile,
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
      set(path);
      navigate('/');
    },
    navigate,
    context,
  };
  return (
    <Sessions.Provider value={session}>
      <div key={space.root + space.join + JSON.stringify(space.scopes) + space.role}>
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
