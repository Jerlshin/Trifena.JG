import { useEffect, useReducer, useSyncExternalStore } from 'react';

/**
 * The timer that is running on this device. It holds an identifier and times, never a title. The
 * time comes from when it was started, so a locked phone or a reload changes nothing.
 */
export interface Timing {
  root: string;
  id: string;
  /** The day it was started on, which the minutes belong to. */
  day: string;
  /** When it was last started. Missing while it is paused. */
  at?: number;
  /** Milliseconds from before that. */
  before: number;
}
export const elapsed = ({ at, before }: Pick<Timing, 'at' | 'before'>, now: number) =>
  before + (at === undefined ? 0 : Math.max(0, now - at));
/** 4:05, or 1:04:05 from an hour on. */
export function clock(ms: number) {
  const s = Math.floor(ms / 1000);
  const two = (n: number) => String(n).padStart(2, '0');
  const [h, min] = [Math.floor(s / 3600), Math.floor(s / 60) % 60];
  return h ? `${h}:${two(min)}:${two(s % 60)}` : `${min}:${two(s % 60)}`;
}

const keyOf = (uid: string) => `trifena.timer.${uid}`;
const listeners = new Set<() => void>();
let raw: string | null = null;
let of = '';
function read(uid: string) {
  if (of !== uid) {
    of = uid;
    try {
      raw = localStorage.getItem(keyOf(uid));
    } catch {
      raw = null;
    }
  }
  return raw;
}
function write(uid: string, timing?: Timing) {
  of = uid;
  raw = timing ? JSON.stringify(timing) : null;
  try {
    if (raw) localStorage.setItem(keyOf(uid), raw);
    else localStorage.removeItem(keyOf(uid));
  } catch {
    // Without storage it lasts as long as the page does.
  }
  for (const tell of listeners) tell();
}
const listen = (tell: () => void) => {
  listeners.add(tell);
  // Another tab may start or stop it.
  const other = (e: StorageEvent) => {
    if (e.key !== keyOf(of)) return;
    raw = e.newValue;
    tell();
  };
  window.addEventListener('storage', other);
  return () => {
    listeners.delete(tell);
    window.removeEventListener('storage', other);
  };
};
function parsed(text: string | null): Timing | undefined {
  try {
    const t = JSON.parse(text ?? 'null') as Timing | null;
    return t && typeof t.id === 'string' && Number.isFinite(t.before) ? t : undefined;
  } catch {
    return undefined;
  }
}
/** Draws again every second while it runs, and at once when the screen is unlocked. */
export function useTimer(uid: string, watch = false) {
  const timing = parsed(useSyncExternalStore(listen, () => read(uid)));
  const [, draw] = useReducer((n: number) => n + 1, 0);
  const running = watch && timing?.at !== undefined;
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(draw, 1000);
    document.addEventListener('visibilitychange', draw);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', draw);
    };
  }, [running]);
  return {
    timing,
    begin: (root: string, id: string, day: string) =>
      write(uid, { root, id, day, at: Date.now(), before: 0 }),
    pause: () =>
      timing && write(uid, { ...timing, at: undefined, before: elapsed(timing, Date.now()) }),
    resume: () => timing && write(uid, { ...timing, at: Date.now() }),
    end: () => write(uid),
  };
}
