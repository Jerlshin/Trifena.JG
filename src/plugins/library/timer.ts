import { useEffect, useState, useSyncExternalStore } from 'react';

/**
 * The reading that is being timed on this device. It holds an address and a moment, never a title,
 * and survives a reload, because the time comes from when it began.
 */
export interface Timed {
  root: string;
  id: string;
  at: number;
}
const keyOf = (uid: string) => `trifena.reading.${uid}`;
const listeners = new Set<() => void>();
let raw: string | null | undefined;
let of = '';

function read(uid: string) {
  if (of !== uid || raw === undefined) {
    of = uid;
    try {
      raw = localStorage.getItem(keyOf(uid));
    } catch {
      raw = null;
    }
  }
  return raw;
}
function write(uid: string, next: Timed | undefined) {
  of = uid;
  raw = next ? JSON.stringify(next) : null;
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
function parsed(text: string | null | undefined): Timed | undefined {
  try {
    const t = JSON.parse(text ?? 'null') as Timed | null;
    return t && typeof t.id === 'string' && Number.isFinite(t.at) ? t : undefined;
  } catch {
    return undefined;
  }
}
const longest = 12 * 60;
/** Whole minutes. A timer left on overnight says nothing about reading, so it counts no time. */
export function minutesOf(at: number, now: number) {
  const mins = Math.round((now - at) / 60_000);
  return mins > 0 && mins <= longest ? mins : 0;
}
export function useTimer(uid: string) {
  const timed = parsed(useSyncExternalStore(listen, () => read(uid)));
  const [now, draw] = useState(() => Date.now());
  const at = timed?.at;
  useEffect(() => {
    if (!at) return;
    draw(Date.now());
    const tick = () => draw(Date.now());
    const timer = window.setInterval(tick, 15_000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [at]);
  return {
    timed,
    mins: at ? minutesOf(at, Math.max(at, now)) : 0,
    /** Exact to the moment of the tap, not to the last drawing. */
    read: () => (at ? minutesOf(at, Date.now()) : 0),
    begin: (root: string, id: string) => write(uid, { root, id, at: Date.now() }),
    end: () => write(uid, undefined),
  };
}
export type Timer = ReturnType<typeof useTimer>;
