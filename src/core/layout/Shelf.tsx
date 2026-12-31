import { type Session, Sessions } from '@core/connections/Spaces';
import { Activity, memo, type ReactNode, useLayoutEffect, useState } from 'react';
import { Stow } from '../../design-system/Surface';

export type Place = { path: string; field?: HTMLElement; y: number; modules: string };
export function useShelf(path: string, session: Session) {
  const [places, set] = useState<Place[]>([]);
  const enabled = session.configs.filter((c) => c.enabled).map((c) => c.pluginId);
  const modules = enabled.join(',');
  // Never retain a disabled widget or a stale custom definition in a hidden room.
  const allowed = (p: Place) =>
    p.path === '/'
      ? p.modules === modules
      : !p.path.startsWith('/p/') || enabled.includes(p.path.split('/')[2] ?? '');
  const shelf = places.filter(allowed);
  useLayoutEffect(() => {
    if (shelf.length !== places.length) set(shelf);
  }, [modules, places]);
  function finish(room: string) {
    set((old) => (old.some((p) => p.path === room) ? old.filter((p) => p.path !== room) : old));
  }
  function mark(field?: HTMLElement) {
    const y = window.scrollY;
    set((old) =>
      old.some((p) => p.path === path && p.field === field && p.y === y && p.modules === modules)
        ? old
        : [...old.filter((p) => p.path !== path), { path, field, y, modules }],
    );
  }
  function stow() {
    mark(
      document.querySelector<HTMLElement>('.sheet :is(input,textarea,select):focus') ?? undefined,
    );
    session.navigate(path === '/' ? '/river' : '/');
  }
  const current = shelf.find((p) => p.path === path);
  useLayoutEffect(() => {
    if (!current?.field) return;
    const field = current.field;
    // Once a long-form save has settled, an idle, visible editor needs no shortcut.
    // A parked room stays available until its author returns.
    const idle = window.setInterval(() => {
      if (field.closest('[data-settled=true]') && field !== document.activeElement) finish(path);
    }, 30000);
    const observer = new MutationObserver(() => {
      if (!field.isConnected) finish(path);
    });
    const main = document.getElementById('workspace');
    if (main) observer.observe(main, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      clearInterval(idle);
    };
  }, [path, current]);
  function restore() {
    if (!current) return;
    window.scrollTo(0, current.y);
    current.field?.focus({ preventScroll: true });
    if (!current.field || current.field.closest('[role=dialog]')) finish(path);
  }
  return { shelf, finish, restore, stow, mark, current };
}

// A hidden editor must see its own settled records while the foreground route changes
// query shape. Activity detaches its effects, including overlays, timers and listeners.
const Room = memo(
  function Room({
    children,
    session,
    stow,
  }: {
    children: ReactNode;
    session: Session;
    asleep: boolean;
    stow?: () => void;
  }) {
    return (
      <Sessions.Provider value={session}>
        <Stow.Provider value={stow}>{children}</Stow.Provider>
      </Sessions.Provider>
    );
  },
  (_, next) => next.asleep,
);

export function Pages({
  path,
  shelf,
  session,
  children,
  mark,
  finish,
  stow,
}: {
  path: string;
  session: Session;
  children: (path: string) => ReactNode;
} & Pick<ReturnType<typeof useShelf>, 'shelf' | 'mark' | 'finish' | 'stow'>) {
  const keys = [path, ...shelf.map((p) => p.path).filter((p) => p !== path)];
  const canKeep = path.startsWith('/p/') || ['/', '/rituals', '/forge'].includes(path);
  return (
    <div
      className="room-pages"
      onChange={(e) => {
        const el = e.target;
        if (
          !canKeep ||
          !(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) ||
          el.closest('[role=dialog]') ||
          el.matches(
            '[type=search],[type=password],[type=range],[type=checkbox],[type=date],[type=file]',
          )
        )
          return;
        if (el.value) mark(el);
        else finish(path);
      }}
      onSubmit={(e) => {
        if (!e.defaultPrevented || !e.target.closest('[role=dialog]')) finish(path);
      }}
      onClickCapture={(e) => {
        if (!(e.target instanceof HTMLElement)) return;
        const step = e.target.closest<HTMLElement>('.routine-steps button');
        if (step)
          requestAnimationFrame(() => {
            const steps = step.closest('.routine-steps');
            if (
              steps?.querySelector('[aria-pressed=true]') &&
              steps.querySelector('[aria-pressed=false]')
            )
              mark(step);
            else finish(path);
          });
      }}
    >
      {keys.map((k) => (
        <Activity key={k} mode={k === path ? 'visible' : 'hidden'}>
          <Room session={session} asleep={k !== path} stow={canKeep ? stow : undefined}>
            {k === path ? children(path) : null}
          </Room>
        </Activity>
      ))}
    </div>
  );
}
