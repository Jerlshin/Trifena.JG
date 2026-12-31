import { useEffect, useSyncExternalStore } from 'react';
import { elapsed, type Session } from './engine';

/**
 * The session that is running on this device. It holds an identifier and times, never a title, and
 * survives a reload or a phone that ended the app: the time comes from when it was started.
 */
const keyOf = (uid: string) => `trifena.focus.${uid}`;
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
function write(uid: string, session: Session | undefined) {
  of = uid;
  raw = session ? JSON.stringify(session) : null;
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
function parsed(text: string | null | undefined): Session | undefined {
  try {
    const s = JSON.parse(text ?? 'null') as Session | null;
    return s && typeof s.id === 'string' && Number.isFinite(s.before) ? s : undefined;
  } catch {
    return undefined;
  }
}
export function useSession(uid: string) {
  const session = parsed(useSyncExternalStore(listen, () => read(uid)));
  return {
    session,
    begin: (root: string, id: string, plan: number) =>
      write(uid, { root, id, plan, at: Date.now(), before: 0 }),
    pause: () =>
      session && write(uid, { ...session, at: undefined, before: elapsed(session, Date.now()) }),
    resume: () => session && write(uid, { ...session, at: Date.now() }),
    extend: (minutes: number) =>
      session && write(uid, { ...session, plan: session.plan + minutes }),
    end: () => write(uid, undefined),
  };
}

/** A soft tone, for those who chose one. Two notes, made here, so nothing is downloaded. */
export function tone() {
  try {
    const audio = new AudioContext();
    for (const [i, pitch] of [523.25, 659.25].entries()) {
      const [note, volume] = [audio.createOscillator(), audio.createGain()];
      const at = audio.currentTime + i * 0.35;
      note.frequency.value = pitch;
      volume.gain.setValueAtTime(0.0001, at);
      volume.gain.exponentialRampToValueAtTime(0.12, at + 0.05);
      volume.gain.exponentialRampToValueAtTime(0.0001, at + 1.2);
      note.connect(volume).connect(audio.destination);
      note.start(at);
      note.stop(at + 1.3);
    }
    window.setTimeout(() => void audio.close(), 2500);
  } catch {
    // A page that was never touched may not play anything.
  }
}
/** Draws again every second while it runs, and at once when the screen is unlocked. */
export function useTick(running: boolean, draw: () => void) {
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(draw, 1000);
    document.addEventListener('visibilitychange', draw);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', draw);
    };
  }, [running, draw]);
}
